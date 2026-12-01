package com.fieldwork.controller;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import java.util.Map;
import java.util.UUID;

@RestControllerAdvice
@Order(Ordered.LOWEST_PRECEDENCE)
public class UnexpectedExceptionHandler {
    private static final org.slf4j.Logger log=org.slf4j.LoggerFactory.getLogger(UnexpectedExceptionHandler.class);
    @ExceptionHandler(Exception.class)
    public ResponseEntity<Map<String,String>> unexpected(Exception failure){
        int status=failure instanceof org.springframework.web.ErrorResponse error ? error.getStatusCode().value() : 500;
        if(status<500)return ResponseEntity.status(status).body(Map.of("message","요청 내용을 확인해 주세요."));
        String id=UUID.randomUUID().toString();
        log.error("Request failed: id={}, type={}",id,failure.getClass().getSimpleName());
        return ResponseEntity.status(status).body(Map.of("message","요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.","requestId",id));
    }
}
