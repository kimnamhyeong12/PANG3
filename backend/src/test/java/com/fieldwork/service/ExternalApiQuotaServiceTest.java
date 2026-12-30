package com.fieldwork.service;

import java.net.URI;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.http.*;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.transaction.support.TransactionTemplate;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.*;

class ExternalApiQuotaServiceTest {
    JdbcTemplate sql; DataSourceTransactionManager manager; MockEnvironment env;
    JdbcTemplate fixtureAdmin;String fixtureSchema;
    Clock clock=Clock.fixed(Instant.parse("2026-12-30T12:00:00Z"),ZoneOffset.UTC);
    @BeforeEach void database() {
        javax.sql.DataSource ds;
        String port=System.getenv("PINWORK_QUOTA_PG_PORT");
        if(port!=null) {
            assertTrue(port.matches("[0-9]{1,5}"));
            String url="jdbc:postgresql://127.0.0.1:"+port+"/pinwork_quota_fixture";
            fixtureAdmin=new JdbcTemplate(new org.springframework.jdbc.datasource.DriverManagerDataSource(url,"postgres","pinwork-quota-fixture-only"));
            String marker=System.getenv("PINWORK_QUOTA_PG_MARKER");assertNotNull(marker);
            assertEquals(marker,fixtureAdmin.queryForObject("select marker from quota_fixture_identity",String.class));
            fixtureSchema="quota_"+UUID.randomUUID().toString().replace("-","");
            fixtureAdmin.execute("create schema "+fixtureSchema);
            ds=new org.springframework.jdbc.datasource.DriverManagerDataSource(url+"?currentSchema="+fixtureSchema,"postgres","pinwork-quota-fixture-only");
        } else {
            var h2=new JdbcDataSource();h2.setURL("jdbc:h2:mem:quota"+UUID.randomUUID()+";DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=5000");ds=h2;
        }
        sql=new JdbcTemplate(ds);manager=new DataSourceTransactionManager(ds);env=new MockEnvironment();
        sql.execute("create table external_api_usage(bucket varchar(200) primary key,used bigint not null)");
        sql.update("insert into external_api_usage values('kakao:1416343:gate',0)");
    }
    @AfterEach void removeOwnedSchema() {if(fixtureSchema!=null)fixtureAdmin.execute("drop schema "+fixtureSchema+" cascade");}
    ExternalApiQuotaService service(){return new ExternalApiQuotaService(sql,env,manager,clock);}
    long used(String key){return sql.queryForObject("select used from external_api_usage where bucket=?",Long.class,"kakao:1416343:"+key);}
    @Test void twoInstancesAndConcurrentAccountsCannotOvershoot() throws Exception {
        env.setProperty("fieldwork.api-quota.daily.walk","8");
        var a=service();var b=service();var pool=Executors.newFixedThreadPool(8);
        try {
            var work=new ArrayList<Callable<Boolean>>();
            for(int i=0;i<100;i++){var chosen=i%2==0?a:b;work.add(()->{try{chosen.reserve("walk",1);return true;}catch(ExternalApiQuotaException denied){return false;}});}
            int admitted=0;for(var r:pool.invokeAll(work))if(r.get())admitted++;
            assertEquals(8,admitted);assertEquals(8,used("day:2026-12-30:walk"));assertEquals(8,used("month:2026-12"));
            assertThrows(ExternalApiQuotaException.class,()->service().reserve("walk",1));
        } finally {pool.shutdownNow();}
    }
    @Test void monthIsSharedAcrossProductsAndAtomicDenialDoesNotChargeEitherBucket() {
        env.setProperty("fieldwork.api-quota.monthly","2");var q=service();
        q.reserve("walk",1);q.reserve("keyword",1);
        var denied=assertThrows(ExternalApiQuotaException.class,()->q.reserve("address",1));
        assertEquals(Instant.parse("2026-12-31T15:00:00Z"),denied.resetAt());
        assertEquals(2,used("month:2026-12"));
        assertEquals(0,sql.queryForObject("select count(*) from external_api_usage where bucket like '%:address'",Integer.class));
    }
    @Test void failureAndOuterTransactionRollbackNeverRefundSentCalls() {
        var q=service();var transaction=new TransactionTemplate(manager);
        transaction.executeWithoutResult(status->{q.reserve("reverse",1);status.setRollbackOnly();});
        assertEquals(1,used("day:2026-12-30:reverse"));
        assertEquals(1,used("month:2026-12"));
    }
    @Test void missingDurableStoreFailsClosed() {
        sql.update("delete from external_api_usage");
        assertEquals(503,assertThrows(ResponseStatusException.class,()->service().reserve("walk",1)).getStatusCode().value());
    }
    @Test void midnightAndNewMonthUseSeparateDurablePeriods() {
        env.setProperty("fieldwork.api-quota.daily.walk","1");service().reserve("walk",1);
        assertThrows(ExternalApiQuotaException.class,()->service().reserve("walk",1));
        clock=Clock.fixed(Instant.parse("2026-12-30T15:00:00Z"),ZoneOffset.UTC);service().reserve("walk",1);
        assertEquals(1,used("day:2026-12-31:walk"));assertEquals(2,used("month:2026-12"));
        clock=Clock.fixed(Instant.parse("2026-12-31T15:00:00Z"),ZoneOffset.UTC);service().reserve("walk",1);
        assertEquals(1,used("month:2027-01"));
    }
    @Test void admissionRunsBeforeHttpAndEveryFailureConsumesAUnit() {
        env.setProperty("fieldwork.api-quota.daily.walk","1");
        var rest=new RestTemplate();rest.setInterceptors(List.of(new ProviderQuotaInterceptor(service())));
        var upstream=MockRestServiceServer.bindTo(rest).build();
        upstream.expect(requestTo("https://dapi.kakao.com/v2/routing/walk")).andRespond(withServerError());
        assertThrows(RuntimeException.class,()->rest.getForObject("https://dapi.kakao.com/v2/routing/walk",String.class));
        assertThrows(ExternalApiQuotaException.class,()->rest.getForObject("https://dapi.kakao.com/v2/routing/walk",String.class));
        upstream.verify();assertEquals(1,used("month:2026-12"));
    }
    @Test void endpointClassificationIsStrictAndLimitsCannotExceedSafeDefaults() {
        assertEquals("car-origins",ExternalApiQuotaService.classify(URI.create("https://apis-navi.kakaomobility.com/v1/origins/directions")));
        assertThrows(IllegalArgumentException.class,()->ExternalApiQuotaService.classify(URI.create("https://dapi.kakao.com.attacker.test/v2/routing/walk")));
        assertThrows(IllegalArgumentException.class,()->service().reserve("unknown",1));
        assertThrows(IllegalArgumentException.class,()->service().reserve("walk",0));
        env.setProperty("fieldwork.api-quota.daily.walk","999999");
        for(int i=0;i<8;i++)service().reserve("walk",100);
        assertThrows(ExternalApiQuotaException.class,()->service().reserve("walk",1));
    }
    @Test void clientPermitAndErrorBodyDoNotBecomeASubscriptionPrompt() throws Exception {
        env.setProperty("fieldwork.api-quota.daily.map-web","1");
        var mvc=org.springframework.test.web.servlet.setup.MockMvcBuilders.standaloneSetup(new com.fieldwork.controller.ExternalApiQuotaController(service()))
            .setControllerAdvice(new com.fieldwork.controller.SecurityExceptionHandler()).build();
        var request=org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/maps/usage/permit").contentType(MediaType.APPLICATION_JSON).content("{\"product\":\"map-web\",\"units\":1}");
        mvc.perform(request).andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk());
        mvc.perform(request).andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isTooManyRequests())
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.code").value("GLOBAL_FREE_QUOTA_EXHAUSTED"))
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.product").value("map-web"));
        for(String body:List.of("{\"product\":\"map-web\",\"units\":-1}","{\"product\":\"map-web\",\"units\":101}","{\"product\":\"walk\",\"units\":1}"))
            mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/maps/usage/permit").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isBadRequest());
    }
}
