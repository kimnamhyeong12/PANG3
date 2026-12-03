package com.fieldwork.controller;

import com.fieldwork.service.*;
import com.fieldwork.repository.UserRepository;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class SocialWebSessionTest {
    SocialLoginService social=mock(SocialLoginService.class);
    AuthController auth=new AuthController(mock(AuthService.class),mock(AuthSessionService.class),mock(UserRepository.class),mock(AccountEmailService.class),true,7776000);
    SocialLoginController controller=new SocialLoginController(social,mock(SocialAccountService.class),auth);
    Map<String,Object> tokens(){return new LinkedHashMap<>(Map.of("userId",7L,"accessToken","test-access","refreshToken","test-refresh","refreshExpiresAt",Instant.now().plusSeconds(3600).toString()));}
    @Test void browserPollStoresRefreshInHttpOnlyCookieAndKeepsRetryResultIntact(){
        var source=tokens();when(social.poll("flow","secret")).thenReturn(source);
        var request=new MockHttpServletRequest();request.addHeader("X-Auth-Client","web");
        for(int i=0;i<2;i++){
            var response=controller.poll(new SocialLoginController.PollRequest("flow","secret"),request);
            var cookie=response.getHeaders().getFirst("Set-Cookie");
            assertNotNull(cookie);assertTrue(cookie.contains("HttpOnly"));assertTrue(cookie.contains("Secure"));assertTrue(cookie.contains("SameSite=Lax"));assertTrue(cookie.contains("Path=/api/auth"));
            assertFalse(response.getBody().containsKey("refreshToken"));assertEquals("test-access",response.getBody().get("accessToken"));
        }
        assertEquals("test-refresh",source.get("refreshToken"));
    }
    @Test void nativePollRetainsRefreshAndPendingDoesNotSetCookie(){
        var request=new MockHttpServletRequest();request.addHeader("X-Auth-Client","native");
        when(social.poll("flow","secret")).thenReturn(tokens());
        var nativeResult=controller.poll(new SocialLoginController.PollRequest("flow","secret"),request);
        assertEquals("test-refresh",nativeResult.getBody().get("refreshToken"));assertNull(nativeResult.getHeaders().getFirst("Set-Cookie"));
        when(social.poll("flow","secret")).thenReturn(Map.of("pending",true));
        request=new MockHttpServletRequest();request.addHeader("X-Auth-Client","web");
        assertNull(controller.poll(new SocialLoginController.PollRequest("flow","secret"),request).getHeaders().getFirst("Set-Cookie"));
    }
}
