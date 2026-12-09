package com.fieldwork.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.google.auth.oauth2.GoogleCredentials;
import org.springframework.core.env.Environment;
import org.springframework.http.*;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.util.UriComponentsBuilder;

import java.io.FileInputStream;
import java.time.Instant;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;

/** Google is the source of truth. No local receipt flag or client expiry grants access. */
@Service
public class PlayBillingService {
    static final String PACKAGE = "kr.co.pinwork.app", PRODUCT = "pinwork_premium", PLAN = "monthly";
    private final Environment environment;
    private final RestTemplate http;
    private GoogleCredentials credentials;
    private final Supplier<String> testAccessToken;

    @org.springframework.beans.factory.annotation.Autowired
    public PlayBillingService(Environment environment) {
        this.environment = environment;
        var factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(8000); factory.setReadTimeout(8000);
        this.http = new RestTemplate(factory); this.testAccessToken = null;
    }
    PlayBillingService(Environment environment, RestTemplate http, Supplier<String> accessToken) {
        this.environment = environment; this.http = http; this.testAccessToken = accessToken;
    }
    public String accountId(Long userId) {
        return AuthSessionService.hash("pinwork:play:account:" + userId);
    }
    public synchronized boolean ready() {
        if (!environment.getProperty("PLAY_BILLING_ENABLED", Boolean.class, false)) return false;
        if (testAccessToken != null || credentials != null) return true;
        String file = environment.getProperty("PLAY_BILLING_CREDENTIALS_FILE", "");
        if (file.isBlank()) return false;
        try (var input = new FileInputStream(file)) {
            credentials = GoogleCredentials.fromStream(input).createScoped("https://www.googleapis.com/auth/androidpublisher");
            return true;
        } catch (Exception ignored) { return false; }
    }
    public Map<String, Object> config(Long userId) {
        return Map.of("ready", ready(), "productId", PRODUCT, "basePlanId", PLAN, "accountId", accountId(userId));
    }
    private synchronized String accessToken() throws Exception {
        if (testAccessToken != null) return testAccessToken.get();
        credentials.refreshIfExpired();
        return credentials.getAccessToken().getTokenValue();
    }
    public Map<String, Object> verify(Long userId, String token) {
        if (!ready()) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Google Play 구매 확인 서비스를 준비 중입니다.");
        if (token == null || token.isBlank() || token.length() > 4096 || !token.matches("[A-Za-z0-9._~+/:=\\-]+"))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "구매 확인 정보가 올바르지 않습니다.");
        try {
            var headers = new HttpHeaders(); headers.setBearerAuth(accessToken());
            var uri = UriComponentsBuilder.fromUriString("https://androidpublisher.googleapis.com/androidpublisher/v3/applications")
                    .pathSegment(PACKAGE, "purchases", "subscriptionsv2", "tokens", token).build().encode().toUri();
            JsonNode receipt = http.exchange(uri, HttpMethod.GET, new HttpEntity<>(headers), JsonNode.class).getBody();
            var result = inspect(userId, receipt, Instant.now());
            boolean active = (boolean) result.get("active");
            boolean acknowledged = receipt.path("acknowledgementState").asText().equals("ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED");
            // Never acknowledge pending, suspended, expired, unrecognized or another account's purchase.
            if (active && !acknowledged) {
                var ack = UriComponentsBuilder.fromUriString("https://androidpublisher.googleapis.com/androidpublisher/v3/applications")
                        .pathSegment(PACKAGE, "purchases", "subscriptions", PRODUCT, "tokens", token + ":acknowledge").build().encode().toUri();
                headers.setContentType(MediaType.APPLICATION_JSON);
                http.exchange(ack, HttpMethod.POST, new HttpEntity<>(Map.of(), headers), Void.class);
                acknowledged = true;
            }
            return Map.of("active", active, "acknowledged", acknowledged, "expiresAt", result.get("expiresAt"),
                    "state", result.get("state"), "productId", PRODUCT);
        } catch (ResponseStatusException ex) { throw ex; }
        catch (Exception ignored) {
            // Upstream exceptions include request URLs containing purchase tokens. Never log/return them.
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Google Play에서 구매를 확인하지 못했습니다. 다시 결제하지 말고 구매 복원을 시도해 주세요.");
        }
    }
    Map<String, Object> inspect(Long userId, JsonNode receipt, Instant now) {
        if (receipt == null || !accountId(userId).equals(receipt.path("externalAccountIdentifiers").path("obfuscatedExternalAccountId").asText()))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "구매한 핀워크 계정으로 로그인해 주세요.");
        Instant expiry = Instant.EPOCH;
        boolean matching = false;
        for (var line : receipt.path("lineItems")) {
            if (!PRODUCT.equals(line.path("productId").asText()) || !PLAN.equals(line.path("offerDetails").path("basePlanId").asText())) continue;
            matching = true;
            try { var end = Instant.parse(line.path("expiryTime").asText()); if (end.isAfter(expiry)) expiry = end; }
            catch (RuntimeException ignored) { /* A malformed or pending line never grants access. */ }
        }
        if (!matching) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "핀워크 월 구독 상품을 확인하지 못했습니다.");
        String state = receipt.path("subscriptionState").asText();
        boolean active = Set.of("SUBSCRIPTION_STATE_ACTIVE", "SUBSCRIPTION_STATE_IN_GRACE_PERIOD", "SUBSCRIPTION_STATE_CANCELED").contains(state)
                && expiry.isAfter(now);
        return Map.of("active", active, "expiresAt", expiry.toString(), "state", state);
    }
}
