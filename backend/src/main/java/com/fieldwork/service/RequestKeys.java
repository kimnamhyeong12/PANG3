package com.fieldwork.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.multipart.MultipartHttpServletRequest;

/** Operation identity is supplied by the client; content is never used to invent an operation. */
public final class RequestKeys {
    private static final ObjectMapper JSON = new ObjectMapper().enable(SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS);
    private RequestKeys() {}
    public static String optional(Object value) {
        if (value == null || value.toString().isBlank()) return null;
        String key = value.toString();
        if (!key.matches("[A-Za-z0-9_.:-]{1,80}")) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "요청 번호를 확인해 주세요.");
        return key;
    }
    public static String require(Object value) {
        String key = optional(value);
        if (key == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "저장 요청 번호가 필요합니다. 앱을 업데이트한 뒤 다시 시도해 주세요.");
        return key;
    }
    public static String header() {
        var attributes = org.springframework.web.context.request.RequestContextHolder.getRequestAttributes();
        return attributes instanceof org.springframework.web.context.request.ServletRequestAttributes servlet
                ? servlet.getRequest().getHeader("Idempotency-Key") : null;
    }
    public static void attachRequired(Map<String, Object> body) {
        body.put("requestKey", require(body.get("requestKey") != null ? body.get("requestKey") : header()));
    }
    public static String hash(Object value) {
        try { return digest(JSON.writeValueAsBytes(value)); }
        catch (Exception e) { throw new IllegalArgumentException("요청 내용을 확인해 주세요.", e); }
    }
    public static String digest(byte[] bytes) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)); }
        catch (Exception e) { throw new IllegalStateException(e); }
    }
    public static String bodyHash(Map<String, Object> body) {
        Map<String, Object> copy = new TreeMap<>(body); copy.remove("requestKey");
        return hash(copy);
    }
    public static String rowKey(String batch, int row) {
        return batch == null ? null : digest((batch + ":" + row).getBytes(StandardCharsets.UTF_8));
    }
    public static void same(String expected, String actual) {
        if (!Objects.equals(expected, actual)) throw new ResponseStatusException(HttpStatus.CONFLICT,
                "같은 요청 번호로 다른 내용을 저장할 수 없습니다. 기존 저장 결과를 확인해 주세요.");
    }
    public static String multipartHash(MultipartHttpServletRequest request) {
        Map<String, Object> data = new TreeMap<>();
        request.getParameterMap().forEach((key, values) -> { if (!key.equals("requestKey")) data.put(key, List.of(values)); });
        request.getMultiFileMap().forEach((name, files) -> {
            // The map screenshot is derived from the submitted coordinates and can be recaptured on retry.
            if (!name.equals("mapImage")) data.put("files:" + name, files.stream().map(file -> {
                try { return digest(file.getBytes()); } catch (Exception e) { throw new IllegalArgumentException("사진을 읽지 못했습니다."); }
            }).toList());
        });
        return hash(data);
    }
}
