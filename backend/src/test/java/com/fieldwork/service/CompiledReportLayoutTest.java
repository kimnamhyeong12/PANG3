package com.fieldwork.service;
import com.fieldwork.config.FieldworkProperties;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import java.nio.file.Path;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
class CompiledReportLayoutTest {
 @TempDir Path files;
 @Test void compiledHasMapAboveThreeStagesAndDateSortedListWithoutChangingSingleLayout() {
  FieldworkProperties properties=new FieldworkProperties();properties.getUpload().setBaseDir(files.toString());
  var renderer=new ReportHtmlRenderer(properties,mock(StaticMapService.class));
  var later=Map.<String,Object>of("address","나중 현장","completedAt","2026-10-13T10:00:00","stageDates",Map.of("before","2026-10-09"));
  var earlier=Map.<String,Object>of("address","먼저 현장","completedAt","2026-10-09T10:00:00");
  Map<String,Object> json=new HashMap<>(Map.of("report",Map.of("reportId",1,"title","검증"),"project",Map.of(),
      "summary",Map.of("period",Map.of("from","2026-10-09","to","2026-10-13")),
      "sections",List.of(Map.of("label","A동","items",List.of(later)),Map.of("label","B동","items",List.of(earlier)))));
  String html=renderer.render(json);
  assertTrue(html.contains("보고 대상 기간: 2026-10-09 ~ 2026-10-13"));
  assertTrue(html.contains("<div class=\"rp-compiled-grid\">"));assertTrue(html.contains("작업 전(2026-10-09)"));
  assertTrue(html.contains("작업 후(날짜 미기록)"));
  assertTrue(html.indexOf("먼저 현장")<html.indexOf("나중 현장"));
  json.put("report",Map.of("title","개별 보고서"));
  assertFalse(renderer.render(json).contains("<div class=\"rp-compiled-grid\">"));
 }
}
