package com.fieldwork.security;
import org.junit.jupiter.api.*;
import org.springframework.mock.web.*;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;

class ApiRateLimitFilterTest {
    final ApiRateLimitFilter filter=new ApiRateLimitFilter();
    @AfterEach void clear(){SecurityContextHolder.clearContext();}
    int call(long account,String method,String path)throws Exception{
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(account,null,List.of()));
        var request=new MockHttpServletRequest(method,path);request.addHeader("X-Forwarded-For",Long.toString(System.nanoTime()));
        var response=new MockHttpServletResponse();filter.doFilter(request,response,(r,s)->{});return response.getStatus();
    }
    @Test void writesShareAnAccountBudgetAcrossPathsButNotOtherUsersOrReads()throws Exception{
        for(int n=0;n<240;n++)assertEquals(200,call(7,"POST",n%2==0?"/api/locations":"/api/task-progress"));
        assertEquals(429,call(7,"POST","/api/locations/bulk"));
        assertEquals(200,call(8,"POST","/api/locations"));
        assertEquals(200,call(7,"GET","/api/locations"));
    }
    @Test void authenticationAndPreflightKeepTheirOwnPolicies()throws Exception{
        for(int n=0;n<245;n++){assertEquals(200,call(7,"POST","/api/auth/login"));assertEquals(200,call(7,"OPTIONS","/api/locations"));}
        assertEquals(200,call(7,"POST","/api/locations"));
    }
}
