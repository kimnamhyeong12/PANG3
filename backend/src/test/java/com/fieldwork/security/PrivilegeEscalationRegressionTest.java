package com.fieldwork.security;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fieldwork.entity.User;
import com.fieldwork.repository.UserRepository;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.MockMvcPrint;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(classes=ReleaseAuthIntegrationTest.TestConfig.class,properties={
    "spring.config.location=classpath:/auth-test.properties",
    "spring.datasource.url=jdbc:h2:mem:privilegecheck;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
    "fieldwork.upload.base-dir=target/privilege-test-uploads"})
@AutoConfigureMockMvc(print=MockMvcPrint.NONE)
class PrivilegeEscalationRegressionTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder encoder;

    private User account(String role) {
        User user=new User();user.setLoginId("priv"+UUID.randomUUID().toString().replace("-",""));
        user.setName("security fixture");user.setRole(role);user.setPassword(encoder.encode("test-password"));
        return users.saveAndFlush(user);
    }
    private String token(User user) throws Exception {
        var response=mvc.perform(post("/api/auth/login").header("X-Auth-Client","native")
            .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(Map.of("loginId",user.getLoginId(),"password","test-password"))))
            .andExpect(status().isOk()).andReturn();
        return "Bearer "+json.readTree(response.getResponse().getContentAsByteArray()).get("accessToken").asText();
    }
    @Test void registrationCannotChooseAnyPrivilegedRole() throws Exception {
        for(String claimed:java.util.List.of("ADMIN","SUPPORT_AGENT","FACILITY_REVIEWER")) {
            String loginId="spoof"+UUID.randomUUID().toString().replace("-","");
            var response=mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsBytes(Map.of("loginId",loginId,"password","test-password","name","role probe","role",claimed,"isAdmin","true"))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.role").value("USER")).andReturn();
            User created=users.findByLoginId(loginId).orElseThrow();assertEquals("USER",created.getRole());
            String authorization=token(created);
            mvc.perform(get("/api/admin/support/inquiries").header("Authorization",authorization)).andExpect(status().isForbidden());
            mvc.perform(get("/api/admin/facility-applications").header("Authorization",authorization)).andExpect(status().isForbidden());
        }
    }
    @Test void profileBodyCannotPromoteTheCurrentUser() throws Exception {
        User user=account("USER");String authorization=token(user);
        mvc.perform(patch("/api/users/"+user.getUserId()+"/account").header("Authorization",authorization)
            .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(Map.of("currentPassword","test-password","name","profile probe","role","ADMIN","isAdmin",true))))
            .andExpect(status().isOk()).andExpect(jsonPath("$.role").value("USER"));
        assertEquals("USER",users.findById(user.getUserId()).orElseThrow().getRole());
        mvc.perform(get("/api/admin/support/inquiries").header("Authorization",authorization)).andExpect(status().isForbidden());
    }
    @Test void claimedAdministratorIdsAndRolesDoNotReplaceTheAuthenticatedIdentity() throws Exception {
        User user=account("USER"),admin=account("ADMIN");String authorization=token(user);
        mvc.perform(get("/api/admin/support/inquiries").header("Authorization",authorization)
            .header("X-User-Id",admin.getUserId()).header("X-Role","ADMIN").param("userId",admin.getUserId().toString()).param("role","ADMIN"))
            .andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/facility-applications").header("Authorization",authorization).param("userId",admin.getUserId().toString()))
            .andExpect(status().isForbidden());
        mvc.perform(patch("/api/users/"+admin.getUserId()+"/account").header("Authorization",authorization)
            .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(Map.of("currentPassword","test-password","name","changed","role","ADMIN"))))
            .andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/support/inquiries")).andExpect(status().isUnauthorized());
    }
}
