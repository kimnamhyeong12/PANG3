package com.fieldwork.controller;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.util.Map;

@RestControllerAdvice
@Order(Ordered.HIGHEST_PRECEDENCE)
public class SecurityExceptionHandler {
    @ExceptionHandler(com.fieldwork.service.ExternalApiQuotaException.class)
    public ResponseEntity<Map<String,Object>> quota(com.fieldwork.service.ExternalApiQuotaException ex) {
        return ResponseEntity.status(429).cacheControl(org.springframework.http.CacheControl.noStore())
            .header("Retry-After",Long.toString(Math.max(1,ex.resetAt().getEpochSecond()-java.time.Instant.now().getEpochSecond())))
            .body(Map.of("code","GLOBAL_FREE_QUOTA_EXHAUSTED","message",ex.getReason(),
                "product",ex.product(),"resetAt",ex.resetAt().toString()));
    }
    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, Object>> status(ResponseStatusException ex) {
        return ResponseEntity.status(ex.getStatusCode()).body(Map.of("message", ex.getReason() == null ? "요청을 처리하지 못했습니다." : ex.getReason()));
    }
}
