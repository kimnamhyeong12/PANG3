package com.fieldwork.controller;

import com.fieldwork.security.CurrentUser;
import com.fieldwork.service.PlayBillingService;
import org.springframework.web.bind.annotation.*;
import java.util.Map;

@RestController
@RequestMapping("/api/billing/play")
public class PlayBillingController {
    private final PlayBillingService billing;
    private final com.fieldwork.service.SubscriptionAccessService access;
    public PlayBillingController(PlayBillingService billing, com.fieldwork.service.SubscriptionAccessService access) {
        this.billing = billing; this.access=access;
    }
    @GetMapping("/config") public Map<String, Object> config() {
        if (access.freeRelease()) return Map.of("ready",false,"mode","FREE");
        return billing.config(CurrentUser.id());
    }
    @GetMapping("/status") public com.fieldwork.service.SubscriptionAccessService.Status status() { return access.status(CurrentUser.id()); }
    public record VerifyRequest(String purchaseToken) {}
    @PostMapping("/verify") public Map<String, Object> verify(@RequestBody VerifyRequest request) {
        return access.verifyAndStore(CurrentUser.id(), request.purchaseToken());
    }
}
