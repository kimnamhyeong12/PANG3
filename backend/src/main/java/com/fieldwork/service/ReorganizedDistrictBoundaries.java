package com.fieldwork.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.Predicate;

/** Pinned WGS84 boundaries for districts absent from the SGIS 2025 API vintage. */
final class ReorganizedDistrictBoundaries {
    private final ObjectMapper json;
    private final JsonNode snapshot;
    private final Map<String, String> names = new LinkedHashMap<>();

    ReorganizedDistrictBoundaries(ObjectMapper json) {
        this.json = json;
        try (var input = getClass().getResourceAsStream("/boundaries/district-reorganizations-2026.geojson")) {
            if (input == null) throw new IllegalStateException("Missing reorganized district boundaries");
            snapshot = json.readTree(input);
            for (JsonNode feature : snapshot.path("features")) {
                var properties = feature.path("properties");
                names.put(properties.path("adm_cd").asText(), properties.path("adm_nm").asText());
            }
        } catch (IOException error) {
            throw new IllegalStateException("Cannot read reorganized district boundaries", error);
        }
    }

    String name(String code) { return names.get(code); }

    JsonNode region(String sido, String district) {
        return select(f -> sido.equals(f.path("properties").path("sido_nm").asText())
                && district.equals(f.path("properties").path("sgg_nm").asText()));
    }

    JsonNode code(String code) {
        if (code == null || code.length() != 5 && code.length() != 8) return null;
        return select(f -> f.path("properties").path("adm_cd").asText().startsWith(code));
    }

    private ObjectNode select(Predicate<JsonNode> accepts) {
        ObjectNode result = json.createObjectNode();
        result.put("type", "FeatureCollection");
        var features = result.putArray("features");
        for (JsonNode feature : snapshot.path("features")) if (accepts.test(feature)) features.add(feature.deepCopy());
        if (features.isEmpty()) return null;
        attribution(result);
        return result;
    }

    JsonNode mergeSido(String sido, JsonNode legacy) {
        ObjectNode additions = select(f -> sido.equals(f.path("properties").path("sido_nm").asText()));
        if (additions == null) return legacy;
        ObjectNode result = legacy.deepCopy();
        var features = result.putArray("features");
        for (JsonNode feature : legacy.path("features")) {
            String name = feature.path("properties").path("adm_nm").asText().replaceAll("\\s+", " ");
            boolean replaced = sido.equals("경기도") && name.replace(" ", "").startsWith("경기도화성시")
                    || sido.equals("인천광역시") && (name.startsWith("인천광역시 중구 ")
                    || name.startsWith("인천광역시 동구 ") || name.startsWith("인천광역시 서구 ")
                    || name.startsWith("인천광역시 제물포구 ") || name.startsWith("인천광역시 영종구 ")
                    || name.startsWith("인천광역시 서해구 ") || name.startsWith("인천광역시 검단구 "));
            if (!replaced) features.add(feature);
        }
        additions.path("features").forEach(features::add);
        attribution(result);
        return result;
    }

    private void attribution(ObjectNode result) {
        ObjectNode metadata = json.createObjectNode();
        for (String key : new String[]{"version", "source", "sourceCommit", "sourceSha256", "license", "attribution"})
            metadata.set(key, snapshot.path(key));
        result.set("boundarySupplement", metadata);
    }
}
