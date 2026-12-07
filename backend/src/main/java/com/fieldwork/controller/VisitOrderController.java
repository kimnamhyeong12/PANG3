package com.fieldwork.controller;

import com.fieldwork.service.VisitOrderService;
import java.util.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/routes")
public class VisitOrderController {
    private final VisitOrderService service;
    private final com.fieldwork.service.RouteRequestGuard guard;
    public VisitOrderController(VisitOrderService service, com.fieldwork.service.RouteRequestGuard guard) { this.service = service; this.guard = guard; }
    public record OrderRequest(Map<String, Object> currentLocation, List<Map<String, Object>> locations,
            Map<String, Object> returnLocation, String pinnedKey, String transportMode,
            String cacheScope, Boolean guidanceStart) {}
    @PostMapping("/order")
    public Map<String, Object> recommend(@RequestBody OrderRequest body) {
        if (body.locations() == null || body.locations().size() > com.fieldwork.service.TaskService.DAILY_VISIT_LIMIT)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "경로최적화는 방문지 최대 10개까지 가능합니다.");
        return guard.call("order", body, null, () -> service.recommend(body.currentLocation(), body.locations(), body.returnLocation(), body.pinnedKey(),
                body.transportMode() == null ? "car" : body.transportMode(),
                com.fieldwork.security.CurrentUser.id(), body.cacheScope(), body.guidanceStart()==null || body.guidanceStart()));
    }
}
