package com.fieldwork.service;

import java.util.*;
import java.util.concurrent.*;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** At most five distinct tours. Only earlier queried legs inform the next candidate. */
final class WalkingCandidatePlanner {
    private record Path(double cost, List<Integer> order) {}
    private record Tour(List<Integer> order, List<Map<String, Object>> legs, double seconds) {}
    private final KakaoWalkingClient client;
    private final ExecutorService workers;
    WalkingCandidatePlanner(KakaoWalkingClient client, ExecutorService workers) { this.client = client; this.workers = workers; }

    Map<String, Object> recommend(Map<String, Object> origin, List<Map<String, Object>> visits,
            Map<String, Object> home, int pinned, String key) {
        int n = visits.size();
        if (n > 10) throw new IllegalArgumentException("경로최적화는 방문지 최대 10개까지 가능합니다.");
        List<Map<String, Object>> points = new ArrayList<>(); points.add(point(origin)); visits.forEach(v -> points.add(point(v))); if (home != null) points.add(point(home));
        double[][] straight = new double[points.size()][points.size()];
        for (int a = 0; a < points.size(); a++) for (int b = 0; b < points.size(); b++) straight[a][b] = VisitOrderService.distance(points.get(a), points.get(b));
        Map<String, Double> observed = new LinkedHashMap<>();
        Map<List<String>, List<Map<String, Object>>> batches = new HashMap<>();
        Set<List<Integer>> tried = new HashSet<>(); Tour best = null;
        int evaluated = 0, requests = 0; boolean interrupted = false;
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(25);
        for (int attempt = 0; attempt < 5; attempt++) {
            List<Double> ratios = new ArrayList<>();
            for (int a = 0; a <= n; a++) for (int b = 1; b < points.size(); b++) {
                Double seconds = observed.get(VisitDurationCache.legKey(points.get(a), points.get(b)));
                if (seconds != null && straight[a][b] >= 10) ratios.add(seconds / straight[a][b]);
            }
            Collections.sort(ratios);
            double scale = ratios.isEmpty() ? .9 : ratios.size() % 2 == 1 ? ratios.get(ratios.size() / 2)
                    : (ratios.get(ratios.size() / 2 - 1) + ratios.get(ratios.size() / 2)) / 2;
            double[][] estimate = new double[points.size()][points.size()];
            for (int a = 0; a < points.size(); a++) for (int b = 0; b < points.size(); b++)
                estimate[a][b] = observed.getOrDefault(VisitDurationCache.legKey(points.get(a), points.get(b)), straight[a][b] * scale);
            List<Integer> order = candidates(estimate, n, home != null, pinned).stream()
                    .map(Path::order).filter(path -> !tried.contains(path)).findFirst().orElse(null);
            if (order == null) break;
            tried.add(order);
            List<Integer> path = new ArrayList<>(); path.add(0); path.addAll(order); if (home != null) path.add(n + 1);
            List<Map<String, Object>> legs = new ArrayList<>();
            try {
                // Six legs then the remainder (ten visits => 6+4; with return => 6+5).
                // Only shorten a closed batch: the provider rejects identical start/end.
                for (int offset = 0; offset < path.size() - 1;) {
                    if (System.nanoTime() >= deadline) throw new TimeoutException();
                    int end = Math.min(offset + 6, path.size() - 1);
                    while (end > offset + 1 && VisitOrderService.distance(points.get(path.get(offset)), points.get(path.get(end))) < 1) end--;
                    List<Map<String, Object>> batch = path.subList(offset, end + 1).stream().map(points::get).toList();
                    List<String> batchKey = batch.stream().map(VisitDurationCache::coordinate).toList();
                    List<Map<String, Object>> values = batches.get(batchKey);
                    if (values == null) {
                        if (requests >= 10) throw new TimeoutException();
                        requests++;
                        Future<List<Map<String, Object>>> future = workers.submit(() -> client.legs(batch, key));
                        try { values = future.get(Math.max(1, deadline - System.nanoTime()), TimeUnit.NANOSECONDS); }
                        finally { if (!future.isDone()) future.cancel(true); }
                        batches.put(batchKey, values);
                    }
                    for (int i = 0; i < values.size(); i++) {
                        int from = path.get(offset + i), to = path.get(offset + i + 1);
                        Map<String, Object> value = new LinkedHashMap<>(values.get(i));
                        value.put("from", point(points.get(from))); value.put("to", point(points.get(to)));
                        value.put("destinationKey", to == n + 1 ? "return" : id(visits.get(to - 1)));
                        value.put("isReturnLocation", to == n + 1); value.put("mode", "walk");
                        legs.add(value);
                    }
                    offset = end;
                }
            } catch (Exception error) {
                ExternalApiQuotaException.rethrow(error);
                if (error instanceof InterruptedException) Thread.currentThread().interrupt();
                if (best == null) throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                        "도보 경로최적화를 완료하지 못했습니다. 잠시 후 다시 시도해 주세요.");
                interrupted = true; break;
            }
            // Publish feedback only after the entire candidate has valid path geometry.
            for (Map<String, Object> leg : legs) observed.put(VisitDurationCache.legKey(cast(leg.get("from")), cast(leg.get("to"))), ((Number) leg.get("totalDuration")).doubleValue());
            double seconds = legs.stream().mapToDouble(leg -> ((Number) leg.get("totalDuration")).doubleValue()).sum();
            evaluated++;
            if (best == null || seconds < best.seconds()) best = new Tour(order, List.copyOf(legs), seconds);
        }
        if (best == null) throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "도보 경로를 확인하지 못했습니다.");
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("optimizedLocations", best.order().stream().map(i -> visits.get(i - 1)).toList());
        result.put("includesReturn", home != null); result.put("basis", "roadDuration");
        result.put("algorithm", "walkingCandidates"); result.put("candidateCount", evaluated); result.put("totalCost", best.seconds());
        result.put("providerRequests", requests);
        result.put("notice", interrupted ? "일부 경로를 확인하지 못해 조회된 경로 중 추천했습니다." : "");
        result.put("walkingPlan", Map.of("origin", point(origin), "legs", best.legs(), "createdAt", System.currentTimeMillis()));
        return result;
    }

    @SuppressWarnings("unchecked")
    private static List<Path> candidates(double[][] c, int n, boolean home, int pinned) {
        List<Path>[][] dp = new List[1 << n][n];
        for (int i = 0; i < n; i++) if (pinned < 0 || i == pinned) dp[1 << i][i] = List.of(new Path(c[0][i + 1], List.of(i + 1)));
        Comparator<Path> compare = Comparator.comparingDouble(Path::cost).thenComparing(p -> p.order().toString());
        for (int mask = 1; mask < 1 << n; mask++) for (int i = 0; i < n; i++) {
            if ((mask & 1 << i) == 0 || mask == (1 << i)) continue;
            int previous = mask ^ (1 << i); List<Path> options = new ArrayList<>();
            for (int j = 0; j < n; j++) if (dp[previous][j] != null) for (Path prefix : dp[previous][j]) {
                List<Integer> order = new ArrayList<>(prefix.order()); order.add(i + 1);
                options.add(new Path(prefix.cost() + c[j + 1][i + 1], List.copyOf(order)));
            }
            options.sort(compare); dp[mask][i] = options.subList(0, Math.min(6, options.size()));
        }
        List<Path> result = new ArrayList<>();
        for (int i = 0; i < n; i++) if (dp[(1 << n) - 1][i] != null) for (Path path : dp[(1 << n) - 1][i])
            result.add(new Path(path.cost() + (home ? c[i + 1][n + 1] : 0), path.order()));
        result.sort(compare); return result.subList(0, Math.min(6, result.size()));
    }
    @SuppressWarnings("unchecked") private static Map<String, Object> cast(Object value) { return (Map<String, Object>) value; }
    private static Map<String, Object> point(Map<String, Object> value) { return Map.of("lat", Double.parseDouble(value.get("lat").toString()), "lng", Double.parseDouble(value.get("lng").toString())); }
    private static String id(Map<String, Object> value) { return String.valueOf(value.getOrDefault("id", value.get("taskId"))); }
}
