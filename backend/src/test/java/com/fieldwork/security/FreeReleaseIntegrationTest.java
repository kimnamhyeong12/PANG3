package com.fieldwork.security;

import com.fieldwork.entity.User;
import com.fieldwork.repository.UserRepository;
import com.fieldwork.service.*;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(classes=ReleaseAuthIntegrationTest.TestConfig.class, properties={
    "spring.config.location=classpath:/auth-test.properties",
    "spring.datasource.url=jdbc:h2:mem:free-release;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
    "fieldwork.release.free=true", "SUBSCRIPTION_ACCESS_ENFORCED=true",
    "fieldwork.api-quota.enabled=true", "fieldwork.api-quota.daily.map-web=0"})
@AutoConfigureMockMvc(print=org.springframework.boot.test.autoconfigure.web.servlet.MockMvcPrint.NONE)
class FreeReleaseIntegrationTest {
    @Autowired SubscriptionAccessService access;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate sql;
    @Autowired AuthSessionService sessions;
    @Autowired MockMvc mvc;
    @MockBean PlayBillingService play;

    User expiredUser() {
        var user=new User(); user.setLoginId("free"+UUID.randomUUID().toString().replace("-",""));
        user.setName("free fixture"); user.setRole("USER");
        user=users.saveAndFlush(user);
        sql.update("update users set registered_at=? where user_id=?",Timestamp.from(Instant.parse("2020-01-01T00:00:00Z")),user.getUserId());
        return user;
    }
    @Test void expiredAccountAndExhaustedTrialCanUseBusinessAndGroupsWithoutPurchase() {
        long id=expiredUser().getUserId();
        sql.update("insert into trial_usage(user_id,visits_used,reports_used) values(?,7,7)",id);
        var status=access.status(id);
        assertEquals("FREE",status.state()); assertFalse(status.enforced());
        assertTrue(status.canUseBusiness()); assertTrue(status.groupAccess());
        assertFalse(access.enforced()); assertTrue(access.cachedGroupAccess(id));
        assertDoesNotThrow(()->access.requireBusiness(id)); assertDoesNotThrow(()->access.requireGroup(id));
        for(int n=0;n<20;n++){access.consume(id,false);access.consume(id,true);}
        assertEquals(7,sql.queryForObject("select visits_used from trial_usage where user_id=?",Integer.class,id));
        verifyNoInteractions(play);
    }
    @Test void freeReleaseKeepsAuthenticationAndGlobalQuotaAndRefusesPurchases() throws Exception {
        long id=expiredUser().getUserId(); String bearer="Bearer "+sessions.issue(id).get("accessToken");
        sql.execute("create table if not exists external_api_usage(bucket varchar(200) primary key,used bigint not null)");
        sql.update("insert into external_api_usage(bucket,used) values('kakao:1416343:gate',0)");
        mvc.perform(get("/api/billing/play/status")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/billing/play/status").header("Authorization",bearer))
            .andExpect(status().isOk()).andExpect(jsonPath("$.state").value("FREE"));
        mvc.perform(get("/api/billing/play/config").header("Authorization",bearer))
            .andExpect(status().isOk()).andExpect(jsonPath("$.ready").value(false));
        mvc.perform(post("/api/billing/play/verify").header("Authorization",bearer).contentType("application/json").content("{\"purchaseToken\":\"synthetic\"}"))
            .andExpect(status().isGone());
        mvc.perform(post("/api/maps/usage/permit").header("Authorization",bearer).contentType("application/json").content("{\"product\":\"map-web\",\"units\":1}"))
            .andExpect(status().isTooManyRequests()).andExpect(jsonPath("$.code").value("GLOBAL_FREE_QUOTA_EXHAUSTED"));
        verifyNoInteractions(play);
    }
}
