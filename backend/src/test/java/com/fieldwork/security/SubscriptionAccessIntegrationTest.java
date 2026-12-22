package com.fieldwork.security;

import com.fieldwork.entity.*;
import com.fieldwork.repository.*;
import com.fieldwork.service.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.test.web.servlet.MockMvc;
import java.util.*;
import java.time.*;
import java.sql.Timestamp;
import java.util.concurrent.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(classes=ReleaseAuthIntegrationTest.TestConfig.class,properties={
    "spring.config.location=classpath:/auth-test.properties",
    "spring.datasource.url=jdbc:h2:mem:subscription;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
    "SUBSCRIPTION_ACCESS_ENFORCED=true"})
@AutoConfigureMockMvc(print=org.springframework.boot.test.autoconfigure.web.servlet.MockMvcPrint.NONE)
class SubscriptionAccessIntegrationTest {
    @Autowired SubscriptionAccessService access;
    @Autowired UserRepository users;
    @Autowired TaskRepository tasks;
    @Autowired TaskService taskService;
    @Autowired GroupService groups;
    @Autowired JdbcTemplate sql;
    @Autowired PlatformTransactionManager manager;
    @Autowired AuthSessionService sessions;
    @Autowired MockMvc mvc;
    @MockBean PlayBillingService play;
    User user() {
        User user=new User(); user.setLoginId("trial"+UUID.randomUUID().toString().replace("-","")); user.setName("fixture");
        user.setRole("USER"); user.setWorkSido("부산광역시"); user.setWorkSigungu("사하구");
        return users.saveAndFlush(user);
    }
    void consume(Long id,boolean report) { new TransactionTemplate(manager).executeWithoutResult(t -> access.consume(id,report)); }
    Map<String,Object> receipt(boolean active, Instant expires) {
        return Map.of("active",active,"acknowledged",true,"state",active?"SUBSCRIPTION_STATE_ACTIVE":"SUBSCRIPTION_STATE_EXPIRED",
            "expiresAt",expires.toString(),"productId","pinwork_premium");
    }
    @Test void trialHasIndependentLifetimeQuotasAndRollbackDoesNotConsume() {
        long id=user().getUserId();
        for(int n=0;n<7;n++) consume(id,false);
        assertEquals(402,assertThrows(org.springframework.web.server.ResponseStatusException.class,()->consume(id,false)).getStatusCode().value());
        assertEquals(7,access.status(id).visitsUsed());
        assertThrows(IllegalArgumentException.class,()->new TransactionTemplate(manager).executeWithoutResult(t->{access.consume(id,true);throw new IllegalArgumentException();}));
        assertEquals(0,access.status(id).reportsUsed());
        for(int n=0;n<7;n++) consume(id,true);
        assertThrows(org.springframework.web.server.ResponseStatusException.class,()->consume(id,true));
        assertEquals(7,access.status(id).reportsUsed());
    }
    @Test void concurrentAdmissionAllowsExactlySeven() throws Exception {
        long id=user().getUserId(); var pool=Executors.newFixedThreadPool(8);
        try {
            var work=new ArrayList<Callable<Boolean>>();
            for(int n=0;n<12;n++) work.add(()->{try{consume(id,false);return true;}catch(org.springframework.web.server.ResponseStatusException denied){assertEquals(402,denied.getStatusCode().value());return false;}});
            int admitted=0; for(var result:pool.invokeAll(work)) if(result.get()) admitted++;
            assertEquals(7,admitted); assertEquals(7,access.status(id).visitsUsed());
        } finally { pool.shutdownNow(); }
    }
    @Test void visitReplayAndDeletionNeverRefillTrial() {
        long id=user().getUserId();
        var body=new HashMap<String,Object>(Map.of("userId",id,"detailAddress","fixture","lat",35.1,"lng",129.0,"requestKey",UUID.randomUUID().toString()));
        var first=taskService.createFromFrontendBody(body);
        assertEquals(first.get("id"),taskService.createFromFrontendBody(body).get("id"));
        assertEquals(1,access.status(id).visitsUsed());
        for(int n=1;n<7;n++){body.put("requestKey",UUID.randomUUID().toString());taskService.createFromFrontendBody(body);}
        // Removing an underlying record is not a fresh trial allowance.
        sql.update("delete from task_assignments where task_id in(select task_id from task where created_by_user_id=?)",id);
        sql.update("delete from task where created_by_user_id=?",id);
        body.put("requestKey",UUID.randomUUID().toString());
        assertThrows(org.springframework.web.server.ResponseStatusException.class,()->taskService.createFromFrontendBody(body));
        assertEquals(7,access.status(id).visitsUsed());
    }
    @Test void sharedGroupsRequireSubscriptionAndExpiredTrialCannotReadBusiness() throws Exception {
        User user=user(); long id=user.getUserId();
        assertThrows(org.springframework.web.server.ResponseStatusException.class,()->groups.createGroup("team",id,"부산광역시","사하구","26380"));
        sql.update("update users set registered_at=? where user_id=?",Timestamp.from(Instant.now().minus(Duration.ofDays(7)).minusSeconds(1)),id);
        assertEquals("EXPIRED",access.status(id).state());
        // Authentication/account controls and billing status still work for an expired account.
        var issued=sessions.issue(id);
        String bearer="Bearer "+issued.get("accessToken");
        mvc.perform(get("/api/locations").param("userId",Long.toString(id)).header("Authorization",bearer)).andExpect(status().isPaymentRequired());
        mvc.perform(get("/api/auth/me").header("Authorization",bearer)).andExpect(status().isOk());
        mvc.perform(get("/api/billing/play/status").header("Authorization",bearer)).andExpect(status().isOk()).andExpect(jsonPath("$.state").value("EXPIRED"));
    }
    @Test void purchaseIsDurableBoundAndRefreshedAgainstGoogle() {
        long id=user().getUserId(),other=user().getUserId();
        Instant end=Instant.now().plus(Duration.ofDays(30));
        when(play.verify(id,"fixture-receipt")).thenReturn(receipt(true,end));
        access.verifyAndStore(id,"fixture-receipt");
        assertTrue(access.status(id).groupAccess()); assertFalse(access.status(other).groupAccess());
        verify(play,times(1)).verify(id,"fixture-receipt");
        sql.update("update play_receipts set verified_at=? where user_id=?",Timestamp.from(Instant.now().minusSeconds(301)),id);
        when(play.verify(id,"fixture-receipt")).thenReturn(receipt(false,Instant.now().minusSeconds(1)));
        assertFalse(access.status(id).groupAccess());
        verify(play,times(2)).verify(id,"fixture-receipt");
    }
    @Test void appPurchaseUnlocksSeparateWebSessionAndRevocationLocksItAgain() throws Exception {
        long id=user().getUserId();
        sql.update("update users set registered_at=? where user_id=?",Timestamp.from(Instant.now().minus(Duration.ofDays(8))),id);
        String appBearer="Bearer "+sessions.issue(id).get("accessToken");
        String webBearer="Bearer "+sessions.issue(id).get("accessToken");
        mvc.perform(get("/api/locations").param("userId",Long.toString(id)).header("Authorization",webBearer)).andExpect(status().isPaymentRequired());
        when(play.verify(id,"app-web-receipt")).thenReturn(receipt(true,Instant.now().plus(Duration.ofDays(30))));
        mvc.perform(post("/api/billing/play/verify").header("Authorization",appBearer)
                .contentType("application/json").content("{\"purchaseToken\":\"app-web-receipt\"}")).andExpect(status().isOk());
        mvc.perform(get("/api/billing/play/status").header("Authorization",webBearer)).andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("SUBSCRIBED")).andExpect(jsonPath("$.canUseBusiness").value(true));
        mvc.perform(get("/api/locations").param("userId",Long.toString(id)).header("Authorization",webBearer)).andExpect(status().isOk());
        sql.update("update play_receipts set verified_at=? where user_id=?",Timestamp.from(Instant.now().minusSeconds(301)),id);
        when(play.verify(id,"app-web-receipt")).thenReturn(receipt(false,Instant.now().minusSeconds(1)));
        mvc.perform(get("/api/locations").param("userId",Long.toString(id)).header("Authorization",webBearer)).andExpect(status().isPaymentRequired());
    }
    @Test void cachedActiveReceiptRefreshesAtExpiryBeforeFiveMinuteCacheEnds() {
        long id=user().getUserId();
        sql.update("update users set registered_at=? where user_id=?",Timestamp.from(Instant.now().minus(Duration.ofDays(8))),id);
        when(play.verify(id,"renewal-receipt")).thenReturn(receipt(true,Instant.now().plusSeconds(60)));
        access.verifyAndStore(id,"renewal-receipt");
        sql.update("update play_receipts set verified_at=?,expires_at=? where user_id=?",
                Timestamp.from(Instant.now().minusSeconds(60)),Timestamp.from(Instant.now().minusSeconds(1)),id);
        when(play.verify(id,"renewal-receipt")).thenReturn(receipt(true,Instant.now().plusSeconds(300)));
        assertEquals("SUBSCRIBED",access.status(id).state(),"A renewed subscription must not be denied while the old cache TTL remains");
        verify(play,times(2)).verify(id,"renewal-receipt");
    }
    @Test void cachedExpiryStillDeniesAccessWhenGoogleConfirmsExpiration() {
        long id=user().getUserId();
        sql.update("update users set registered_at=? where user_id=?",Timestamp.from(Instant.now().minus(Duration.ofDays(8))),id);
        when(play.verify(id,"expired-period-receipt")).thenReturn(receipt(true,Instant.now().plusSeconds(60)));
        access.verifyAndStore(id,"expired-period-receipt");
        sql.update("update play_receipts set verified_at=?,expires_at=? where user_id=?",
                Timestamp.from(Instant.now().minusSeconds(60)),Timestamp.from(Instant.now().minusSeconds(1)),id);
        when(play.verify(id,"expired-period-receipt")).thenReturn(receipt(false,Instant.now().minusSeconds(1)));
        assertEquals("EXPIRED",access.status(id).state());
        assertFalse(access.status(id).canUseBusiness());
        verify(play,times(2)).verify(id,"expired-period-receipt");
    }
    @Test void grantsExpireAndDoNotChangeAccountRole() {
        User user=user(); long id=user.getUserId();
        sql.update("insert into subscription_access_grants(user_id,expires_at,reason) values(?,?,?)",id,Timestamp.from(Instant.now().plusSeconds(60)),"review fixture");
        assertTrue(access.status(id).groupAccess()); assertEquals("USER",users.findById(id).orElseThrow().getRole());
        sql.update("update subscription_access_grants set expires_at=? where user_id=?",Timestamp.from(Instant.now().minusSeconds(1)),id);
        assertFalse(access.status(id).groupAccess());
    }
}
