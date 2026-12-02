package com.fieldwork.security;

import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.Properties;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.core.io.ClassPathResource;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,classes=ReleaseAuthIntegrationTest.TestConfig.class,properties={
    "spring.config.location=classpath:/auth-test.properties","spring.datasource.url=jdbc:h2:mem:trustedproxy;MODE=PostgreSQL;DB_CLOSE_DELAY=-1"})
class TrustedProxyIntegrationTest {
    @LocalServerPort int port;
    @DynamicPropertySource static void proxySettings(DynamicPropertyRegistry registry) throws Exception {
        Properties actual=new Properties();try(var input=new ClassPathResource("application.properties").getInputStream()){actual.load(input);}
        actual.forEach((key,value)->registry.add(key.toString(),()->value));
    }
    @Test void differentClientsBehindTheTrustedLocalProxyDoNotShareTheLoginBudget() throws Exception {
        var client=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();
        for(int i=0;i<32;i++) {
            String address=i<31?"198.51.100.21":"198.51.100.22";
            var request=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+"/api/auth/login"))
                .timeout(Duration.ofSeconds(5)).header("X-Forwarded-For",address).header("X-Forwarded-Proto","https")
                .header("Content-Type","application/json").header("X-Auth-Client","native")
                .POST(HttpRequest.BodyPublishers.ofString("{\"loginId\":\"missing"+i+"\",\"password\":\"invalid\"}")).build();
            var response=client.send(request,HttpResponse.BodyHandlers.discarding());
            assertEquals(i==30?429:401,response.statusCode(),"The second client must retain its independent login budget");
            assertTrue(response.headers().firstValue("Strict-Transport-Security").isPresent(),"Trusted HTTPS forwarding must reach Spring Security");
        }
    }
}
