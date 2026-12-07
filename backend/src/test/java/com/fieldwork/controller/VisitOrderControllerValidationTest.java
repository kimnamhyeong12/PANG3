package com.fieldwork.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fieldwork.service.RouteRequestGuard;
import com.fieldwork.service.VisitOrderService;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class VisitOrderControllerValidationTest {
    private final ObjectMapper json = new ObjectMapper();

    @Test void oversizedAndMissingLocationsAreBadRequestsBeforeCallingProviders() throws Exception {
        var service = mock(VisitOrderService.class);
        var guard = mock(RouteRequestGuard.class);
        var mvc = MockMvcBuilders.standaloneSetup(new VisitOrderController(service, guard))
                .setControllerAdvice(new UnexpectedExceptionHandler()).build();
        List<Map<String, Double>> locations = new ArrayList<>();
        for (int i = 0; i < 11; i++) locations.add(Map.of("lat", 35.1 + i * .001, "lng", 128.9));
        mvc.perform(post("/api/routes/order").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsBytes(Map.of("locations", locations))))
                .andExpect(status().isBadRequest());
        mvc.perform(post("/api/routes/order").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest());
        verifyNoInteractions(service, guard);
    }

    @Test void exactlyTenLocationsStillReachTheRouteGuard() throws Exception {
        var service = mock(VisitOrderService.class);
        var guard = mock(RouteRequestGuard.class);
        List<Map<String, Double>> locations = new ArrayList<>();
        for (int i = 0; i < 10; i++) locations.add(Map.of("lat", 35.1 + i * .001, "lng", 128.9));
        when(guard.call(eq("order"), any(), isNull(), any()))
                .thenReturn(Map.of("optimizedLocations", locations));
        var mvc = MockMvcBuilders.standaloneSetup(new VisitOrderController(service, guard))
                .setControllerAdvice(new UnexpectedExceptionHandler()).build();
        mvc.perform(post("/api/routes/order").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsBytes(Map.of("locations", locations))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.optimizedLocations.length()").value(10));
        verify(guard).call(eq("order"), any(), isNull(), any());
    }
}
