package com.fieldwork.service;

import java.time.Instant;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** A quota denial must not become a network retry, subscription upsell or fallback. */
public final class ExternalApiQuotaException extends ResponseStatusException {
    private final String product;
    private final Instant resetAt;
    public ExternalApiQuotaException(String product, Instant resetAt) {
        super(HttpStatus.TOO_MANY_REQUESTS, "제공되는 지도·경로 사용량을 모두 사용했어요. "
            +resetAt.atZone(java.time.ZoneId.of("Asia/Seoul")).format(java.time.format.DateTimeFormatter.ofPattern("M월 d일 HH:mm"))+"부터 다시 이용할 수 있어요.");
        this.product=product; this.resetAt=resetAt;
    }
    public String product() { return product; }
    public Instant resetAt() { return resetAt; }
    public static void rethrow(Throwable error) {
        for (int n=0; error!=null && n<12; n++,error=error.getCause())
            if(error instanceof ExternalApiQuotaException quota)throw quota;
    }
}
