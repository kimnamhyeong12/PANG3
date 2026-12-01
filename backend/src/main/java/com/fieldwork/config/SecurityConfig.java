package com.fieldwork.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.web.SecurityFilterChain;

@Configuration
public class SecurityConfig {

    /** This public, data-free engine is embedded by the web client and the mobile WebView. */
    @Bean
    @org.springframework.core.annotation.Order(1)
    public SecurityFilterChain reportRuntimeChain(HttpSecurity http) throws Exception {
        http.securityMatcher("/report-runtime/**")
            .csrf(csrf -> csrf.disable())
            .sessionManagement(session -> session.sessionCreationPolicy(org.springframework.security.config.http.SessionCreationPolicy.STATELESS))
            .headers(headers -> headers.frameOptions(frame -> frame.disable()))
            .authorizeHttpRequests(auth -> auth.requestMatchers(org.springframework.http.HttpMethod.GET, "/report-runtime/**").permitAll().anyRequest().denyAll());
        return http.build();
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http, com.fieldwork.service.AuthSessionService sessions) throws Exception {
        http
            .csrf(csrf -> csrf.disable())
            .cors(cors -> {})
            .sessionManagement(session -> session.sessionCreationPolicy(org.springframework.security.config.http.SessionCreationPolicy.STATELESS))
            .addFilterBefore(new com.fieldwork.security.BearerAuthenticationFilter(sessions), org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter.class)
            .addFilterBefore(new com.fieldwork.security.AuthRateLimitFilter(), com.fieldwork.security.BearerAuthenticationFilter.class)
            .addFilterAfter(new com.fieldwork.security.AccountRateLimitFilter(), com.fieldwork.security.BearerAuthenticationFilter.class)
            .addFilterAfter(new com.fieldwork.security.ApiRateLimitFilter(), com.fieldwork.security.AccountRateLimitFilter.class)
            .exceptionHandling(errors -> errors
                .authenticationEntryPoint((request, response, error) -> {
                    response.setStatus(401); response.setContentType("application/json;charset=UTF-8");
                    response.getWriter().write("{\"message\":\"로그인이 필요합니다.\"}");
                })
                .accessDeniedHandler((request, response, error) -> {
                    response.setStatus(403); response.setContentType("application/json;charset=UTF-8");
                    response.getWriter().write("{\"message\":\"접근 권한이 없습니다.\"}");
                }))
            .authorizeHttpRequests(auth -> auth
                // Completion of an already-authenticated stream runs on an async
                // dispatcher after its original security context has been cleared.
                .requestMatchers(request -> request.getDispatcherType() == jakarta.servlet.DispatcherType.ASYNC
                    && request.getRequestURI().equals(request.getContextPath() + "/api/sync/events")).permitAll()
                .requestMatchers(org.springframework.http.HttpMethod.OPTIONS, "/**").permitAll()
                .requestMatchers(org.springframework.http.HttpMethod.GET, "/join/*").permitAll()
                // Public runtime/code only. Photos and report data stay behind authenticated /api routes.
                .requestMatchers(org.springframework.http.HttpMethod.GET, "/report-runtime/**").permitAll()
                // Global reference-data maintenance is performed offline, never by an app account.
                .requestMatchers(org.springframework.http.HttpMethod.POST, "/api/aeds/import", "/api/aeds/update-administrative-areas",
                        "/api/bus-stops/import", "/api/bus-stops/update-administrative-areas").denyAll()
                .requestMatchers("/api/auth/login-id/availability", "/api/auth/login", "/api/auth/register", "/api/auth/refresh", "/api/auth/logout", "/error").permitAll()
                .requestMatchers(org.springframework.http.HttpMethod.GET, "/api/auth/social/providers", "/api/auth/social/*/callback").permitAll()
                .requestMatchers(org.springframework.http.HttpMethod.POST, "/api/auth/social/*/start", "/api/auth/social/poll", "/api/auth/social/cancel").permitAll()
                .requestMatchers(org.springframework.http.HttpMethod.POST, "/api/auth/email/verify", "/api/auth/password/forgot", "/api/auth/password/reset").permitAll()
                .requestMatchers("/api/**").authenticated()
                .anyRequest().denyAll()
            );

        return http.build();
    }
}
