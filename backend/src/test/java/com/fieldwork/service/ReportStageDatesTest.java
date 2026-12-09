package com.fieldwork.service;
import com.fieldwork.entity.TaskProgress;
import java.time.LocalDateTime;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import static org.junit.jupiter.api.Assertions.*;
class ReportStageDatesTest {
 @Test void photosUseCapturedDayThenKoreanRegistrationDateWithoutInventingHistoricalDays() {
  TaskProgress progress=new TaskProgress();
  progress.setFieldPhotos(List.of(Map.of("type","before","capturedOn","2026-12-08","recordedAt","2026-12-09T10:00:00Z"),
      Map.of("type","during","recordedAt","2026-12-08T16:00:00Z"),Map.of("type","after","path","historical.jpg")));
  var dates=ReportStageDates.of(progress);
  assertEquals("2026-12-08",dates.get("before")); assertEquals("2026-12-09",dates.get("during"));assertNull(dates.get("after"));
 }
 @Test void editingAnOldWorkingRecordDoesNotFabricateTodaysWorkDate() {
  TaskProgress progress=new TaskProgress();progress.setProgressStatus("working");
  ReflectionTestUtils.setField(progress,"createdAt",LocalDateTime.of(2026,10,9,10,0));
  ReportStageDates.recordCurrentStage(progress,"working"); assertTrue(progress.getWorkStageDates().isEmpty());
  progress.setCompletedAt(LocalDateTime.of(2026,10,13,16,30));
  assertEquals("2026-10-13",ReportStageDates.of(progress).get("after"));
 }
 @Test void aStageWithSeveralCaptureDaysKeepsTheRange() {
  TaskProgress progress=new TaskProgress();progress.setFieldPhotos(List.of(Map.of("type","during","capturedOn","2026-12-09"),Map.of("type","during","capturedOn","2026-12-11")));
  assertEquals("2026-12-09 ~ 2026-12-11",ReportStageDates.of(progress).get("during"));
 }
}
