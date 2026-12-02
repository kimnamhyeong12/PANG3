package com.fieldwork.controller;

import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice(assignableTypes = {LocationController.class, TaskController.class})
public class LocationExceptionHandler {
    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<Map<String, String>> invalid(IllegalArgumentException error) {
        return ResponseEntity.badRequest().body(Map.of("message", "방문지 입력값을 확인해 주세요. "
                + (error instanceof NumberFormatException ? "숫자 형식을 확인해 주세요." : error.getMessage() == null ? "" : error.getMessage())));
    }
}
