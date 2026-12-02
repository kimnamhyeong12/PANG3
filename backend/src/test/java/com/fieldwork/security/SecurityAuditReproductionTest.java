package com.fieldwork.security;

import com.fieldwork.entity.User;
import com.fieldwork.repository.UserRepository;
import com.fieldwork.service.AuthSessionService;
import com.fieldwork.sync.ChangeBatch;
import com.fieldwork.sync.ChangeHub;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.MockMvcPrint;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Read-only audit: checks session closure and characterizes the shared proxy budget. */
@SpringBootTest(classes={ReleaseAuthIntegrationTest.TestConfig.class,ChangeSyncIntegrationTest.Config.class}, properties={
    "spring.config.location=classpath:/auth-test.properties",
    "spring.datasource.url=jdbc:h2:mem:securityaudit;MODE=PostgreSQL;DB_CLOSE_DELAY=-1"})
@AutoConfigureMockMvc(print=MockMvcPrint.NONE)
class SecurityAuditReproductionTest {
    @Autowired MockMvc mvc;
    @Autowired UserRepository users;
    @Autowired AuthSessionService sessions;
    @Autowired ChangeHub hub;
    @Autowired PlatformTransactionManager transactions;

    @Test void logoutAndIndividualRevocationCloseExistingStreamsAndBlockMetadata() throws Exception {
        for (boolean individual : List.of(false,true)) {
            User user=new User(); user.setLoginId("audit"+UUID.randomUUID()); user.setName("audit fixture");
            user.setRole("USER"); user.setPassword("unused-test-fixture"); users.saveAndFlush(user);
            var auth=sessions.issue(user.getUserId()); String access=(String)auth.get("accessToken");
            var stream=mvc.perform(get("/api/sync/events").header("Authorization","Bearer "+access))
                .andExpect(status().isOk()).andExpect(request().asyncStarted()).andReturn();
            int before=stream.getResponse().getContentAsString().length();
            if(individual) {
                Long id=(Long)sessions.listActive(user.getUserId()).get(0).get("sessionId");
                sessions.revokeSession(user.getUserId(),id);
            } else sessions.logout((String)auth.get("refreshToken"));
            mvc.perform(get("/api/auth/me").header("Authorization","Bearer "+access)).andExpect(status().isUnauthorized());
            ChangeBatch event=new ChangeBatch();event.topics.add("audit-probe");event.users.add(user.getUserId());event.tasks.add(777L);
            new TransactionTemplate(transactions).executeWithoutResult(tx -> hub.record(event));
            assertEquals(before,stream.getResponse().getContentAsString().length(),
                "Revoked streams must not receive subsequent identifiers");
            assertDoesNotThrow(()->stream.getAsyncResult(1000));
            sessions.revokeAll(user.getUserId());
            assertDoesNotThrow(()->stream.getAsyncResult(1000));
        }
    }

    @Test void untrustedForwardedHeadersDoNotBypassTheSocketAddressBudget() throws Exception {
        var filter=new AuthRateLimitFilter();
        for(int i=0;i<31;i++) {
            var request=new org.springframework.mock.web.MockHttpServletRequest("POST","/api/auth/login");
            request.setRemoteAddr("172.19.0.1");request.addHeader("X-Forwarded-For","198.51.100."+(i+1));
            request.setContentType("application/json");request.setContent(("{\"loginId\":\"different"+i+"\",\"password\":\"invalid\"}").getBytes(java.nio.charset.StandardCharsets.UTF_8));
            var response=new org.springframework.mock.web.MockHttpServletResponse();
            filter.doFilter(request,response,(req,res)->{});
            assertEquals(i<30?200:429,response.getStatus());
        }
    }
}
