package com.fieldwork.controller;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Map;

@RestControllerAdvice(assignableTypes = {GroupController.class, AuthController.class, TaskTransferController.class, UserController.class})
public class ApiExceptionHandler {

    @ExceptionHandler(RuntimeException.class)
    public ResponseEntity<Map<String, Object>> handleGroupRuntimeException(RuntimeException exception) {
        if (!(exception instanceof IllegalArgumentException || exception.getClass() == RuntimeException.class)
                || exception.getCause() != null) {
            return ResponseEntity.internalServerError().body(Map.of("message", "요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요."));
        }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("timestamp", LocalDateTime.now());
        body.put("status", HttpStatus.BAD_REQUEST.value());
        body.put("error", "Bad Request");
        String message = exception.getMessage();
        body.put("message", message == null || message.matches("(?is).*(jdbc:|sql|[/\\\\]).*")
                ? "요청 내용을 확인해 주세요." : message);
        return ResponseEntity.badRequest().body(body);
    }
}
