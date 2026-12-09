package com.fieldwork.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.http.*;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.server.ResponseStatusException;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.*;
import static org.hamcrest.Matchers.containsString;

class PlayBillingServiceTest {
    final RestTemplate http = new RestTemplate();
    final MockRestServiceServer google = MockRestServiceServer.bindTo(http).build();
    final MockEnvironment env = new MockEnvironment().withProperty("PLAY_BILLING_ENABLED", "true");
    final PlayBillingService service = new PlayBillingService(env, http, () -> "fixture-access-token");
    final ObjectMapper json = new ObjectMapper();
    final Instant now = Instant.parse("2026-12-04T00:00:00Z");
    String receipt(Long user, String state, String expiry, String product, String plan, boolean acknowledged) throws Exception {
        return json.writeValueAsString(Map.of(
                "externalAccountIdentifiers", Map.of("obfuscatedExternalAccountId", service.accountId(user)),
                "subscriptionState", state,
                "acknowledgementState", acknowledged ? "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED" : "ACKNOWLEDGEMENT_STATE_PENDING",
                "lineItems", List.of(Map.of("productId", product, "offerDetails", Map.of("basePlanId", plan), "expiryTime", expiry))));
    }
    String receipt(String state, boolean acknowledged) throws Exception {
        return receipt(1L, state, "2099-01-01T00:00:00Z", "pinwork_premium", "monthly", acknowledged);
    }
    @Test void disabledOrMissingCredentialsNeverAcceptPurchases() {
        var disabled = new PlayBillingService(new MockEnvironment());
        assertEquals(false, disabled.config(1L).get("ready"));
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, assertThrows(ResponseStatusException.class, () -> disabled.verify(1L, "fixture")).getStatusCode());
        var missing = new PlayBillingService(new MockEnvironment().withProperty("PLAY_BILLING_ENABLED", "true"));
        assertFalse(missing.ready());
    }
    @Test void accountBindingIsDeterministicAndDifferentForEachUser() {
        assertEquals(64, service.accountId(1L).length());
        assertEquals(service.accountId(1L), service.config(1L).get("accountId"));
        assertNotEquals(service.accountId(1L), service.accountId(2L));
    }
    @Test void verifiesWithGoogleAndAcknowledgesOnlyVerifiedActivePurchase() throws Exception {
        google.expect(requestTo(containsString("/applications/kr.co.pinwork.app/purchases/subscriptionsv2/tokens/fixture-token")))
                .andExpect(method(HttpMethod.GET)).andExpect(header("Authorization", "Bearer fixture-access-token"))
                .andRespond(withSuccess(receipt("SUBSCRIPTION_STATE_ACTIVE", false), MediaType.APPLICATION_JSON));
        google.expect(requestTo(containsString("/purchases/subscriptions/pinwork_premium/tokens/fixture-token:acknowledge")))
                .andExpect(method(HttpMethod.POST)).andRespond(withSuccess());
        var result = service.verify(1L, "fixture-token");
        assertEquals(true, result.get("active")); assertEquals(true, result.get("acknowledged"));
        assertFalse(result.containsKey("purchaseToken")); google.verify();
    }
    @Test void acknowledgedPurchaseIsIdempotentAndIsNotAcknowledgedAgain() throws Exception {
        google.expect(requestTo(containsString("/subscriptionsv2/"))).andRespond(withSuccess(receipt("SUBSCRIPTION_STATE_ACTIVE", true), MediaType.APPLICATION_JSON));
        assertEquals(true, service.verify(1L, "fixture-token").get("active")); google.verify();
    }
    @Test void anotherUsersTokenIsRejectedBeforeAcknowledgement() throws Exception {
        google.expect(requestTo(containsString("/subscriptionsv2/"))).andRespond(withSuccess(receipt("SUBSCRIPTION_STATE_ACTIVE", false), MediaType.APPLICATION_JSON));
        assertEquals(HttpStatus.FORBIDDEN, assertThrows(ResponseStatusException.class, () -> service.verify(2L, "fixture-token")).getStatusCode()); google.verify();
    }
    @Test void expiredPendingOnHoldPausedAndUnknownStatesNeverGrantAccess() throws Exception {
        for (String state : List.of("SUBSCRIPTION_STATE_EXPIRED", "SUBSCRIPTION_STATE_PENDING", "SUBSCRIPTION_STATE_ON_HOLD", "SUBSCRIPTION_STATE_PAUSED", "UNKNOWN"))
            assertEquals(false, service.inspect(1L, json.readTree(receipt(state, false)), now).get("active"));
        for (String state : List.of("SUBSCRIPTION_STATE_ACTIVE", "SUBSCRIPTION_STATE_IN_GRACE_PERIOD", "SUBSCRIPTION_STATE_CANCELED")) {
            assertEquals(true, service.inspect(1L, json.readTree(receipt(state, false)), now).get("active"));
            assertEquals(false, service.inspect(1L, json.readTree(receipt(1L, state, now.toString(), "pinwork_premium", "monthly", false)), now).get("active"));
        }
    }
    @Test void unexpectedProductPlanAndMissingAccountBindingAreRejected() throws Exception {
        for (String[] pair : new String[][] {{"other_product", "monthly"}, {"pinwork_premium", "annual"}})
            assertThrows(ResponseStatusException.class, () -> service.inspect(1L, json.readTree(receipt(1L, "SUBSCRIPTION_STATE_ACTIVE", "2099-01-01T00:00:00Z", pair[0], pair[1], false)), now));
        assertThrows(ResponseStatusException.class, () -> service.inspect(1L, json.readTree("{}"), now));
    }
    @Test void inactivePurchaseDoesNotTriggerAcknowledgement() throws Exception {
        google.expect(requestTo(containsString("/subscriptionsv2/"))).andRespond(withSuccess(receipt("SUBSCRIPTION_STATE_ON_HOLD", false), MediaType.APPLICATION_JSON));
        var result = service.verify(1L, "fixture-token");
        assertEquals(false, result.get("active")); assertEquals(false, result.get("acknowledged")); google.verify();
    }
    @Test void upstreamFailureDoesNotDiscloseTokenAndDoesNotGrantAccess() {
        google.expect(requestTo(containsString("/subscriptionsv2/"))).andRespond(withStatus(HttpStatus.FORBIDDEN));
        var error = assertThrows(ResponseStatusException.class, () -> service.verify(1L, "sensitive-token"));
        assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode()); assertFalse(error.getMessage().contains("sensitive-token")); google.verify();
    }
    @Test void malformedTokensNeverReachGoogle() {
        for (String token : List.of("", "bad\r\ntoken", "x".repeat(4097)))
            assertEquals(HttpStatus.BAD_REQUEST, assertThrows(ResponseStatusException.class, () -> service.verify(1L, token)).getStatusCode());
        google.verify();
    }
}
