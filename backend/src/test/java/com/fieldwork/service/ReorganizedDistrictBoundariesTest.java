package com.fieldwork.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fieldwork.repository.AedRepository;
import com.fieldwork.repository.BusStopRepository;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.locationtech.jts.io.geojson.GeoJsonReader;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ReorganizedDistrictBoundariesTest {
    private final ObjectMapper json = new ObjectMapper();
    private SgisBoundaryService service() { return new SgisBoundaryService(json, "", "", "21100", "2025"); }

    @Test void allEightDistrictsHaveCompleteNamedCodedWgs84PolygonsWithoutProviderAccess() throws Exception {
        var service = service();
        var counts = Map.of("제물포구",18,"영종구",6,"서해구",16,"검단구",8,
                "화성시 만세구",10,"화성시 효행구",5,"화성시 병점구",5,"화성시 동탄구",9);
        Set<String> codes = new HashSet<>();
        var reader = new GeoJsonReader();
        for (var entry : counts.entrySet()) {
            String district = entry.getKey(), sido = district.startsWith("화성시") ? "경기도" : "인천광역시";
            JsonNode data = service.getWorkRegionBoundaries(sido, district);
            assertEquals(entry.getValue(), data.path("features").size(), district);
            assertEquals("2026-10-01", data.path("boundarySupplement").path("version").asText());
            assertTrue(data.path("boundarySupplement").path("attribution").asText().contains("vuski/admdongkor"));
            for (JsonNode feature : data.path("features")) {
                JsonNode p = feature.path("properties");
                assertTrue(p.path("adm_nm").asText().startsWith(sido + " " + district + " "));
                assertEquals(district,p.path("sgg_nm").asText());
                assertTrue(p.path("adm_cd").asText().matches("\\d{8}"));
                assertTrue(p.path("adm_cd2").asText().matches("\\d{10}"));
                assertTrue(codes.add(p.path("adm_cd").asText()), "Duplicate administrative code");
                var shape = reader.read(feature.path("geometry").toString());
                assertTrue(shape.isValid(), p.path("adm_nm").asText());
                assertTrue(shape.getArea() > 0);
                for (var point : shape.getCoordinates()) {
                    assertTrue(point.x > 124 && point.x < 132 && point.y > 33 && point.y < 39,
                            "Expected WGS84 longitude/latitude");
                }
                String code = p.path("adm_cd").asText();
                assertEquals(p.path("adm_nm").asText(),service.resolveAdministrativeDongName(code));
                assertEquals(1,service.getAdministrativeBoundaries(code).path("features").size());
            }
        }
        assertEquals(77,codes.size());
    }

    @Test void splitDongsHaveDistinctNonoverlappingBoundaries() throws Exception {
        var service = service();
        var reader = new GeoJsonReader();
        for (String[] pair : new String[][]{{"영종구","운서1동","운서2동"},{"검단구","아라1동","아라2동"}}) {
            JsonNode data = service.getWorkRegionBoundaries("인천광역시",pair[0]);
            var first = reader.read(find(data,pair[1]).path("geometry").toString());
            var second = reader.read(find(data,pair[2]).path("geometry").toString());
            assertFalse(first.equalsExact(second), "Do not reuse the old parent polygon for both children");
            assertTrue(first.intersection(second).getArea() < Math.min(first.getArea(),second.getArea()) * .001);
        }
    }

    @Test void sidoOverlayRemovesLegacyDistrictsAndPreservesOtherRegions() throws Exception {
        var revisions = new ReorganizedDistrictBoundaries(json);
        JsonNode legacy = json.readTree("{\"type\":\"FeatureCollection\",\"features\":["
                + "{\"properties\":{\"adm_nm\":\"경기도 화성시 봉담읍\"}},"
                + "{\"properties\":{\"adm_nm\":\"경기도 수원시장안구 정자1동\"}}]}");
        JsonNode merged = revisions.mergeSido("경기도",legacy);
        assertEquals(30,merged.path("features").size());
        assertEquals(2,legacy.path("features").size(),"Do not mutate cached provider data");
        assertEquals("경기도 수원시장안구 정자1동",merged.path("features").get(0).path("properties").path("adm_nm").asText());
        assertNull(revisions.region("부산광역시","사하구"));
        assertNull(revisions.code("21100"));
    }

    @Test void facilityQueriesPreserveCityAndDistrictForReorganizedHwaseong() {
        var service=service();
        JsonNode feature=find(service.getWorkRegionBoundaries("경기도","화성시 효행구"),"봉담읍");
        String code=feature.path("properties").path("adm_cd").asText();
        var aeds=mock(AedRepository.class);var buses=mock(BusStopRepository.class);
        when(aeds.findBySidoAndSigunguAndAdminDong("경기도","화성시 효행구","봉담읍")).thenReturn(List.of());
        when(buses.findBySidoAndSigunguAndAdminDong("경기도","화성시 효행구","봉담읍")).thenReturn(List.of());
        assertTrue(new AedService(aeds,json,service).getAedsByAdmCode(code).isEmpty());
        assertTrue(new BusStopService(buses,json,service).getBusStopsByAdmCode(code).isEmpty());
        verify(aeds).findBySidoAndSigunguAndAdminDong("경기도","화성시 효행구","봉담읍");
        verify(buses).findBySidoAndSigunguAndAdminDong("경기도","화성시 효행구","봉담읍");
    }

    private JsonNode find(JsonNode data,String dong) {
        for(JsonNode f:data.path("features"))if(f.path("properties").path("adm_nm").asText().endsWith(" "+dong))return f;
        throw new AssertionError("Missing administrative dong: "+dong);
    }
}
