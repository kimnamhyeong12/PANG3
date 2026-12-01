package com.fieldwork.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

/** Single-server budgets shared across API paths; authentication has its own stricter limits. */
public final class ApiRateLimitFilter extends OncePerRequestFilter {
    private final RequestBudget budget = new RequestBudget();
    @Override protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String path = request.getRequestURI().substring(request.getContextPath().length());
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (!path.startsWith("/api/") || path.startsWith("/api/auth/") || request.getMethod().equals("OPTIONS")
                || auth == null || !auth.isAuthenticated() || auth.getPrincipal().equals("anonymousUser")) {
            chain.doFilter(request,response); return;
        }
        String account = auth.getName();
        boolean read = request.getMethod().equals("GET") || request.getMethod().equals("HEAD");
        long now = System.currentTimeMillis();
        if (!budget.allow(account + (read ? ":read" : ":write"), read ? 600 : 240, 60_000, now)) {
            response.setStatus(429); response.setHeader("Retry-After","60");
            response.setContentType("application/json;charset=UTF-8");
            response.getWriter().write("{\"message\":\"요청이 많습니다. 잠시 후 다시 시도해 주세요.\"}");
            return;
        }
        chain.doFilter(request,response);
    }
}
