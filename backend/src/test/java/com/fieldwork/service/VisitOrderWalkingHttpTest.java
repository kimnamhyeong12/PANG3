package com.fieldwork.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fieldwork.controller.VisitOrderController;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.client.*;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class VisitOrderWalkingHttpTest {
    private final ObjectMapper json = new ObjectMapper();
    private VisitOrderService service;
    private MockRestServiceServer provider;
    private MockMvc mvc;

    @BeforeEach void setUp() {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(7L, null, List.of()));
        service = new VisitOrderService();
        ReflectionTestUtils.setField(service, "key", "server-test-key");
        Object walking = ReflectionTestUtils.getField(service, "walkingClient");
        RestTemplate http = (RestTemplate) ReflectionTestUtils.getField(walking, "http");
        // Synthetic requests must not consume the process-wide quota shared with other test classes.
        http.setInterceptors(List.of());
        provider = MockRestServiceServer.bindTo(http).build();
        mvc = http();
    }
    @AfterEach void tearDown() {
        service.stop();
        SecurityContextHolder.clearContext();
    }
    private MockMvc http() {
        return MockMvcBuilders.standaloneSetup(new VisitOrderController(service, new RouteRequestGuard()))
                .setControllerAdvice(new com.fieldwork.controller.SecurityExceptionHandler()).build();
    }
    private Map<String, Object> body(int count) {
        List<Map<String, Object>> visits = new ArrayList<>();
        for (int i = 1; i <= count; i++) visits.add(Map.of("id", String.valueOf(i), "lat", 35.0, "lng", 129.0 + i * .001));
        return new HashMap<>(Map.of("currentLocation", Map.of("lat", 35.0, "lng", 129.0),
                "locations", visits, "transportMode", "walk", "cacheScope", "workspace", "guidanceStart", true));
    }

    @Test void appRequestUsesServerKeyPacksSixThenFourAndReusesResponse() throws Exception {
        AtomicInteger requests = new AtomicInteger(), maximumLegs = new AtomicInteger();
        Set<String> directedLegs = java.util.concurrent.ConcurrentHashMap.newKeySet();
        List<Integer> batchSizes = Collections.synchronizedList(new ArrayList<>());
        provider.expect(ExpectedCount.manyTimes(), requestTo(org.hamcrest.Matchers.startsWith("https://dapi.kakao.com/v2/routing/walk?")))
                .andExpect(header("Authorization", "KakaoAK server-test-key"))
                .andRespond(request -> {
                    requests.incrementAndGet();
                    Map<String, String> query = new HashMap<>();
                    for (String pair : request.getURI().getQuery().split("&")) {
                        String[] parts = pair.split("=", 2); query.put(parts[0], parts[1]);
                    }
                    List<String> xs = new ArrayList<>(); xs.add(query.get("start_x"));
                    if (query.containsKey("via_x")) xs.addAll(List.of(query.get("via_x").split(",")));
                    xs.add(query.get("end_x"));
                    assertTrue(xs.size() >= 2 && xs.size() <= 7);
                    maximumLegs.accumulateAndGet(xs.size() - 1, Math::max);
                    batchSizes.add(xs.size() - 1);
                    for (int i = 1; i < xs.size(); i++) directedLegs.add(xs.get(i - 1) + ">" + xs.get(i));
                    return VisitOrderServiceTest.walkingBatchResponse(request, (from, to) -> 100 + from + to);
                });
        Map<String, Object> body = body(10);
        String payload = json.writeValueAsString(body);
        mvc.perform(post("/api/routes/order").contentType(MediaType.APPLICATION_JSON).content(payload))
                .andExpect(status().isOk()).andExpect(jsonPath("$.basis").value("roadDuration"))
                .andExpect(jsonPath("$.optimizedLocations.length()").value(10))
                .andExpect(jsonPath("$.candidateCount").value(5))
                .andExpect(jsonPath("$.walkingPlan.legs.length()").value(10));
        int calls = requests.get();
        assertTrue(calls > 0 && calls <= 10); assertEquals(6, maximumLegs.get());
        assertEquals(List.of(6, 4), batchSizes.subList(0, 2));
        assertTrue(directedLegs.size() < 100, "the full directed matrix is not collected");
        mvc.perform(post("/api/routes/order").contentType(MediaType.APPLICATION_JSON).content(payload))
                .andExpect(status().isOk()).andExpect(jsonPath("$.basis").value("roadDuration"))
                .andExpect(jsonPath("$.walkingPlan.legs.length()").value(10));
        assertEquals(calls, requests.get());
        provider.verify();
    }

    @ParameterizedTest @NullAndEmptySource @ValueSource(strings = " ")
    void missingServerKeyReturns503InsteadOfDistanceRecommendation(String key) throws Exception {
        ReflectionTestUtils.setField(service, "key", key);
        var result = mvc.perform(post("/api/routes/order").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(body(2))))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.message").value("도보 경로최적화의 서버 인증 설정이 누락되었습니다. 관리자에게 문의해 주세요."))
                .andReturn();
        var error = assertInstanceOf(ResponseStatusException.class, result.getResolvedException());
        assertTrue(error.getReason().contains("서버 인증 설정이 누락"));
        provider.verify();
    }
}
