package com.fieldwork.service;

import java.util.*;
import java.util.concurrent.*;
import java.util.function.IntBinaryOperator;
import org.junit.jupiter.api.*;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;

class WalkingCandidatePlannerTest {
    private final ExecutorService workers = Executors.newFixedThreadPool(2);
    @AfterEach void stop() { workers.shutdownNow(); }
    static Map<String, Object> point(int i) { return Map.of("id", String.valueOf(i), "lat", 35.0, "lng", 129.0 + i * .001); }
    static int index(Map<String, Object> p) { return (int) Math.round((Double.parseDouble(p.get("lng").toString()) - 129) * 1000); }
    static List<Map<String, Object>> visits(int n) { List<Map<String, Object>> rows = new ArrayList<>(); for (int i = 1; i <= n; i++) rows.add(point(i)); return rows; }
    static class Provider extends KakaoWalkingClient {
        final List<List<Integer>> calls = new ArrayList<>();
        final List<Double> totals = new ArrayList<>();
        final IntBinaryOperator time;
        int failAt = -1;
        Provider(IntBinaryOperator time) { this.time = time; }
        @Override public List<Map<String, Object>> legs(List<Map<String, Object>> points, String key) {
            assertEquals("server-key", key); assertTrue(points.size() >= 2 && points.size() <= 7);
            calls.add(points.stream().map(WalkingCandidatePlannerTest::index).toList());
            if (calls.size() == failAt) throw new IllegalStateException("private-provider-body");
            List<Map<String, Object>> result = new ArrayList<>(); double total = 0;
            for (int i = 1; i < points.size(); i++) {
                int from = index(points.get(i - 1)), to = index(points.get(i));
                double seconds = time.applyAsInt(from, to); total += seconds;
                var a = points.get(i - 1); var b = points.get(i);
                result.add(Map.of("totalDuration", seconds, "totalDistance", (double) Math.abs(to - from) * 100,
                        "path", List.of(Map.of("latitude", a.get("lat"), "longitude", a.get("lng")),
                                Map.of("latitude", b.get("lat"), "longitude", b.get("lng")))));
            }
            totals.add(total); return result;
        }
    }
    private Map<String, Object> run(Provider provider, int n, Map<String, Object> home, int pinned) {
        return new WalkingCandidatePlanner(provider, workers).recommend(point(0), visits(n), home, pinned, "server-key");
    }
    @Test void tenVisitsUseSixPlusFourAndAtMostFiveCandidates() {
        Provider p = new Provider((a, b) -> 100 + Math.abs(a - b));
        var result = run(p, 10, null, -1);
        assertEquals(5, result.get("candidateCount")); assertTrue(p.calls.size() <= 10);
        assertEquals(7, p.calls.get(0).size()); assertEquals(5, p.calls.get(1).size());
        assertEquals(p.calls.get(0).get(6), p.calls.get(1).get(0));
        assertEquals(10, ((List<?>) result.get("optimizedLocations")).size());
        var plan = (Map<?, ?>) result.get("walkingPlan"); var legs = (List<?>) plan.get("legs");
        assertEquals(10, legs.size());
        assertTrue(legs.stream().allMatch(v -> ((List<?>) ((Map<?, ?>) v).get("path")).size() >= 2));
    }
    @Test void observedDetourChangesTheNextCandidateAndBestPathIsReturned() {
        Provider p = new Provider((a, b) -> a == 2 && b == 3 ? 10000 : Math.abs(a - b) * 100);
        var result = run(p, 4, null, -1);
        assertTrue(((Number) result.get("candidateCount")).intValue() <= 5);
        assertEquals(List.of(0, 1, 2, 3, 4), p.calls.get(0));
        assertNotEquals(p.calls.get(0), p.calls.get(1));
        assertTrue(((Number) result.get("totalCost")).doubleValue() < p.totals.get(0));
        assertEquals(p.totals.stream().mapToDouble(Double::doubleValue).min().orElseThrow(), result.get("totalCost"));
        var legs = (List<?>) ((Map<?, ?>) result.get("walkingPlan")).get("legs");
        double sum = legs.stream().mapToDouble(v -> ((Number) ((Map<?, ?>) v).get("totalDuration")).doubleValue()).sum();
        assertEquals(result.get("totalCost"), sum);
    }
    @Test void pinnedFirstVisitAndReturnEndpointRemainFixed() {
        Provider p = new Provider((a, b) -> Math.abs(a - b) * 100);
        var result = run(p, 10, point(11), 4);
        var ordered = (List<?>) result.get("optimizedLocations");
        assertEquals("5", ((Map<?, ?>) ordered.get(0)).get("id"));
        assertEquals(List.of(0, 5), p.calls.get(0).subList(0, 2));
        assertEquals(7, p.calls.get(0).size()); assertEquals(6, p.calls.get(1).size());
        assertTrue(p.calls.size() <= 10);
        var legs = (List<?>) ((Map<?, ?>) result.get("walkingPlan")).get("legs");
        assertEquals(11, legs.size());
        assertEquals(true, ((Map<?, ?>) legs.get(10)).get("isReturnLocation"));
    }
    @Test void laterFailureKeepsOnlyTheBestCompleteCandidate() {
        Provider p = new Provider((a, b) -> Math.abs(a - b) * 100); p.failAt = 2;
        var result = run(p, 4, null, -1);
        assertEquals(1, result.get("candidateCount"));
        assertFalse(result.get("notice").toString().isBlank());
        assertEquals(4, ((List<?>) ((Map<?, ?>) result.get("walkingPlan")).get("legs")).size());
        assertFalse(result.toString().contains("private-provider-body"));
    }
    @Test void initialFailureDoesNotCreateAFakeStraightLineRecommendation() {
        Provider p = new Provider((a, b) -> 100); p.failAt = 1;
        var error = assertThrows(ResponseStatusException.class, () -> run(p, 4, null, -1));
        assertEquals(502, error.getStatusCode().value()); assertNull(error.getCause());
        assertFalse(error.toString().contains("private-provider-body"));
    }
    @Test void quotaExhaustionAfterACompleteCandidateIsNotHiddenAsAPartialSuccess() {
        Provider p=new Provider((a,b)->Math.abs(a-b)*100) {
            @Override public List<Map<String,Object>> legs(List<Map<String,Object>> points,String key) {
                if(!calls.isEmpty())throw new ExternalApiQuotaException("walk",java.time.Instant.now().plusSeconds(60));
                return super.legs(points,key);
            }
        };
        assertThrows(ExternalApiQuotaException.class,()->run(p,4,null,-1));
        assertEquals(1,p.calls.size());
    }
}
