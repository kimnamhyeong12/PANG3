package com.fieldwork.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.locationtech.proj4j.CRSFactory;
import org.locationtech.proj4j.CoordinateReferenceSystem;
import org.locationtech.proj4j.CoordinateTransform;
import org.locationtech.proj4j.CoordinateTransformFactory;
import org.locationtech.proj4j.ProjCoordinate;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.util.UriComponentsBuilder;

import java.net.URI;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class SgisBoundaryService {

    private static final String AUTH_URL =
            "https://sgisapi.mods.go.kr/OpenAPI3/auth/authentication.json";
    private static final String BOUNDARY_URL =
            "https://sgisapi.mods.go.kr/OpenAPI3/boundary/hadmarea.geojson";

    private final RestClient restClient = RestClient.create();
    private final ObjectMapper objectMapper;
    private final ReorganizedDistrictBoundaries reorganized;
    private final String consumerKey;
    private final String consumerSecret;
    private final String sahaguCode;
    private final String boundaryYear;
    private final CoordinateTransform toWgs84;

    private volatile String accessToken;
    private volatile long accessTokenExpiresAtEpochSeconds;
    private final Map<String, JsonNode> cachedBoundaries = new ConcurrentHashMap<>();

    private static final Map<String, String> SIDO_CODES = createSidoCodes();

    public SgisBoundaryService(
            ObjectMapper objectMapper,
            @Value("${sgis.consumer-key:${sgis.consumerKey:${sgis.service-id:${SGIS_CONSUMER_KEY:}}}}") String consumerKey,
            @Value("${sgis.consumer-secret:${sgis.consumerSecret:${sgis.secret-key:${SGIS_CONSUMER_SECRET:}}}}") String consumerSecret,
            @Value("${sgis.sahagu-code:21100}") String sahaguCode,
            @Value("${sgis.boundary-year:2025}") String boundaryYear) {
        this.objectMapper = objectMapper;
        this.reorganized = new ReorganizedDistrictBoundaries(objectMapper);
        this.consumerKey = consumerKey;
        this.consumerSecret = consumerSecret;
        this.sahaguCode = sahaguCode;
        this.boundaryYear = boundaryYear;

        CRSFactory crsFactory = new CRSFactory();
        CoordinateReferenceSystem epsg5179 = crsFactory.createFromParameters(
                "EPSG:5179",
                "+proj=tmerc +lat_0=38 +lon_0=127.5 +k=0.9996 " +
                        "+x_0=1000000 +y_0=2000000 +ellps=GRS80 +units=m +no_defs");
        CoordinateReferenceSystem wgs84 = crsFactory.createFromParameters(
                "EPSG:4326",
                "+proj=longlat +datum=WGS84 +no_defs");
        this.toWgs84 = new CoordinateTransformFactory().createTransform(epsg5179, wgs84);
    }

    public JsonNode getSahaguAdministrativeBoundaries() {
        return getAdministrativeBoundaries(sahaguCode);
    }

    public JsonNode getAdministrativeBoundaries(String admCode) {
        String normalized = admCode == null ? "" : admCode.trim();
        // 기존 2,7 -> 2,8 로 수정했음 오류 나면 확인
        if (!normalized.matches("\\d{2,8}")) {
            throw new IllegalArgumentException("올바른 SGIS 행정구역 코드를 입력해 주세요.");
        }
        JsonNode revised = reorganized.code(normalized);
        if (revised != null) return cachedBoundaries.computeIfAbsent("reorganized:" + normalized, ignored -> revised);
        return cachedBoundaries.computeIfAbsent(normalized,
                code -> convertFeatureCollection(requestBoundary(getAccessToken(), code, 1)));
    }

    /**
     * 행정동(leaf) 코드로 그 행정동 자신의 이름(예: "부산광역시 사하구 당리동")을 찾는다.
     *
     * getAdministrativeBoundaries(admCode)는 항상 low_search=1, 즉 "그 코드 한 단계 아래"를
     * SGIS에 요청한다. 시·군·구 코드를 넣으면 하위 행정동 목록이 오지만, 이미 leaf인
     * 행정동 코드를 그대로 넣으면 "그 행정동의 하위"를 요청하는 셈이라 features가 항상 비어
     * 돌아온다 (행정동은 최하위 단위라 더 아래가 없음) — AedService/BusStopService가 이
     * 메서드 대신 getAdministrativeBoundaries(dongCode)를 직접 호출했을 때 행정동 조회가
     * 매번 실패하던 원인이 이것이다.
     *
     * 이미 캐시된 상위(시·군·구) 경계 응답들 안에서 행정동 코드를 찾아 이름을 돌려주므로,
     * 화면에서 상위 경계를 먼저 조회해 둔 보통의 흐름에서는 SGIS를 추가로 호출하지 않는다.
     */
    public String resolveAdministrativeDongName(String dongAdmCode) {
        String normalized = dongAdmCode == null ? "" : dongAdmCode.trim();
        if (normalized.isEmpty()) {
            return null;
        }
        String revised = reorganized.name(normalized);
        if (revised != null) return revised;
        for (JsonNode cached : cachedBoundaries.values()) {
            for (JsonNode feature : cached.path("features")) {
                String code = feature.path("properties").path("adm_cd").asText(null);
                if (normalized.equals(code)) {
                    String name = feature.path("properties").path("adm_nm").asText(null);
                    if (name != null && !name.isBlank()) {
                        return name;
                    }
                }
            }
        }
        return null;
    }

    /**
     * 사용자의 근무 시·도 전체를 행정동 단위로 내려준다.
     * 시·도(2자리)에서 시군구를 한 단계, 행정동을 두 단계 내려가므로 low_search=2를 사용한다.
     */
    public JsonNode getSidoAdministrativeDongBoundaries(String sido) {
        String normalized = sido == null ? "" : sido.replace(" ", "").trim();
        // The configured SGIS boundary vintage may predate the 2026 merger.
        // Keep the legacy statistical codes and combine their features instead
        // of confusing MOIS address codes with SGIS statistical codes.
        if ("전남광주통합특별시".equals(normalized)) {
            return cachedBoundaries.computeIfAbsent("sido-dong-jeonnam-gwangju", ignored -> {
                ObjectNode combined = objectMapper.createObjectNode();
                combined.put("type", "FeatureCollection");
                ArrayNode features = combined.putArray("features");
                for (String legacyCode : java.util.List.of("24", "36")) {
                    JsonNode collection = convertFeatureCollection(requestBoundary(getAccessToken(), legacyCode, 2));
                    collection.path("features").forEach(features::add);
                }
                return combined;
            });
        }
        String code = SIDO_CODES.get(normalized);
        if (code == null) {
            throw new IllegalArgumentException("지원하지 않는 근무 시·도입니다: " + sido);
        }
        String cacheKey = "sido-dong-" + code;
        return cachedBoundaries.computeIfAbsent(cacheKey,
                ignored -> reorganized.mergeSido(sido, convertFeatureCollection(requestBoundary(getAccessToken(), code, 2))));
    }

    /** Resolve by the saved nationwide region name, never a Busan-only code table. */
    public JsonNode getWorkRegionBoundaries(String sido, String sigungu) {
        WorkRegion.validate(sido, sigungu);
        String district = WorkRegion.normalizeSigungu(sido, sigungu);
        String cacheKey = "work-region:" + sido.trim() + ":" + district;
        JsonNode cached = cachedBoundaries.get(cacheKey);
        if (cached != null) return cached;
        JsonNode revised = reorganized.region(sido.trim(), district);
        if (revised != null) return cachedBoundaries.computeIfAbsent(cacheKey, ignored -> revised);
        JsonNode source = getSidoAdministrativeDongBoundaries(sido);
        ObjectNode result = objectMapper.createObjectNode();
        result.put("type", "FeatureCollection");
        ArrayNode features = result.putArray("features");
        for (JsonNode feature : source.path("features")) {
            String name = feature.path("properties").path("adm_nm").asText("").trim().replaceAll("\\s+", " ");
            int separator = name.indexOf(' ');
            String local = separator < 0 ? name : name.substring(separator + 1);
            // SGIS may spell general districts as 천안시동남구 while the account stores 천안시 동남구.
            if ("세종특별자치시".equals(sido.trim()) || local.replace(" ", "").startsWith(district.replace(" ", ""))) features.add(feature);
        }
        cachedBoundaries.putIfAbsent(cacheKey, result);
        return result;
    }

    private String getAccessToken() {
        long now = Instant.now().getEpochSecond();
        if (accessToken != null && now < accessTokenExpiresAtEpochSeconds - 60) {
            return accessToken;
        }

        if (consumerKey.isBlank() || consumerSecret.isBlank()) {
            throw new IllegalStateException(
                    "SGIS 인증정보가 없습니다. SGIS_CONSUMER_KEY와 SGIS_CONSUMER_SECRET을 설정해 주세요.");
        }

        JsonNode response = restClient.get()
                .uri(URI.create(UriComponentsBuilder
                        .fromUriString(AUTH_URL)
                        .queryParam("consumer_key", consumerKey)
                        .queryParam("consumer_secret", consumerSecret)
                        .build()
                        .encode()
                        .toUriString()))
                .accept(MediaType.APPLICATION_JSON)
                .retrieve()
                .body(JsonNode.class);

        validateSgisResponse(response, "SGIS 인증");
        JsonNode result = response.path("result");
        accessToken = result.path("accessToken").asText();
        accessTokenExpiresAtEpochSeconds = result.path("accessTimeout")
                .asLong(now + 3600);

        if (accessToken.isBlank()) {
            throw new IllegalStateException("SGIS 인증 응답에 accessToken이 없습니다.");
        }
        return accessToken;
    }

    private JsonNode requestBoundary(String token, String admCode, int lowSearch) {
        JsonNode response = restClient.get()
                .uri(URI.create(UriComponentsBuilder
                        .fromUriString(BOUNDARY_URL)
                        .queryParam("accessToken", token)
                        .queryParam("year", boundaryYear)
                        .queryParam("adm_cd", admCode)
                        .queryParam("low_search", lowSearch)
                        .build()
                        .encode()
                        .toUriString()))
                .accept(MediaType.APPLICATION_JSON)
                .retrieve()
                .body(JsonNode.class);
        validateSgisResponse(response, "행정동 경계 조회");
        return response;
    }

    private static Map<String, String> createSidoCodes() {
        Map<String, String> codes = new LinkedHashMap<>();
        codes.put("서울특별시", "11");
        codes.put("부산광역시", "21");
        codes.put("대구광역시", "22");
        codes.put("인천광역시", "23");
        codes.put("광주광역시", "24");
        codes.put("대전광역시", "25");
        codes.put("울산광역시", "26");
        codes.put("세종특별자치시", "29");
        codes.put("경기도", "31");
        codes.put("강원특별자치도", "32");
        codes.put("강원도", "32");
        codes.put("충청북도", "33");
        codes.put("충청남도", "34");
        codes.put("전북특별자치도", "35");
        codes.put("전라북도", "35");
        codes.put("전라남도", "36");
        codes.put("경상북도", "37");
        codes.put("경상남도", "38");
        codes.put("제주특별자치도", "39");
        return Map.copyOf(codes);
    }

    private void validateSgisResponse(JsonNode response, String operation) {
        if (response == null) {
            throw new IllegalStateException(operation + " 응답이 없습니다.");
        }
        if (response.path("errCd").asInt(-1) != 0) {
            throw new IllegalStateException(
                    operation + " 실패: " + response.path("errMsg").asText("알 수 없는 오류"));
        }
    }

    private JsonNode convertFeatureCollection(JsonNode source) {
        ObjectNode result = objectMapper.createObjectNode();
        result.put("type", "FeatureCollection");
        ArrayNode features = result.putArray("features");

        source.path("features").forEach(feature -> {
            ObjectNode converted = feature.deepCopy();
            JsonNode geometry = feature.path("geometry");
            String type = geometry.path("type").asText();
            ObjectNode convertedGeometry = converted.withObject("geometry");

            if ("Polygon".equals(type)) {
                convertedGeometry.set("coordinates", convertPolygon(geometry.path("coordinates")));
            } else if ("MultiPolygon".equals(type)) {
                ArrayNode polygons = objectMapper.createArrayNode();
                geometry.path("coordinates").forEach(polygon -> polygons.add(convertPolygon(polygon)));
                convertedGeometry.set("coordinates", polygons);
            }
            features.add(converted);
        });
        return result;
    }

    private ArrayNode convertPolygon(JsonNode polygon) {
        ArrayNode rings = objectMapper.createArrayNode();
        polygon.forEach(ring -> {
            ArrayNode convertedRing = objectMapper.createArrayNode();
            ring.forEach(point -> {
                ProjCoordinate target = new ProjCoordinate();
                toWgs84.transform(
                        new ProjCoordinate(point.get(0).asDouble(), point.get(1).asDouble()),
                        target);
                ArrayNode convertedPoint = objectMapper.createArrayNode();
                // 모바일 WebView로 시·도 전체 경계를 전달하므로 불필요한 소수 자릿수를 줄인다.
                // 6자리 정밀도는 지도 경계 표시에 충분하면서 GeoJSON 크기를 크게 낮춘다.
                convertedPoint.add(roundCoordinate(target.x));
                convertedPoint.add(roundCoordinate(target.y));
                convertedRing.add(convertedPoint);
            });
            rings.add(convertedRing);
        });
        return rings;
    }

    private double roundCoordinate(double value) {
        return Math.round(value * 1_000_000d) / 1_000_000d;
    }
}
