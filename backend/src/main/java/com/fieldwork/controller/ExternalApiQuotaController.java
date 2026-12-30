package com.fieldwork.controller;

import com.fieldwork.service.ExternalApiQuotaService;
import java.util.*;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

/** SDK admissions use the same pool as server requests. Never accepts arbitrary products/URLs. */
@RestController
@RequestMapping("/api/maps/usage")
public class ExternalApiQuotaController {
    private final ExternalApiQuotaService quota;
    public ExternalApiQuotaController(ExternalApiQuotaService quota) {this.quota=quota;}
    public record Permit(String product,Integer units) {}
    @PostMapping("/permit")
    public ResponseEntity<Map<String,Object>> permit(@RequestBody Permit request) {
        if(!Set.of("map-web","map-native","navigation").contains(Objects.toString(request.product(),"")))
            throw new org.springframework.web.server.ResponseStatusException(HttpStatus.BAD_REQUEST,"지원하지 않는 지도 기능입니다.");
        int units=request.units()==null?1:request.units();
        if(units<1 || units>100)throw new org.springframework.web.server.ResponseStatusException(HttpStatus.BAD_REQUEST,"사용량 요청을 확인해 주세요.");
        var validUntil=quota.reserve(request.product(),units);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(Map.of("allowed",true,"units",units,"validUntil",validUntil.toString()));
    }
}
