package com.fieldwork.controller;

import com.fieldwork.dto.BulkLocationRequest;
import com.fieldwork.service.BulkLocationService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/locations/bulk")
public class BulkLocationController {
    private final BulkLocationService bulkLocationService;

    public BulkLocationController(BulkLocationService bulkLocationService) {
        this.bulkLocationService = bulkLocationService;
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> upload(@RequestBody BulkLocationRequest request) {
        try {
            com.fieldwork.security.CurrentUser.require(request.createdByUserId());
            var keyed = new BulkLocationRequest(request.createdByUserId(), request.groupId(), request.locations(),
                    com.fieldwork.service.RequestKeys.require(request.requestKey() != null ? request.requestKey() : com.fieldwork.service.RequestKeys.header()));
            return ResponseEntity.ok(bulkLocationService.importLocations(keyed));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("message", ex.getMessage()));
        }
    }
}
