package com.fieldwork.controller;
import com.fieldwork.security.CurrentUser;

import com.fieldwork.entity.TaskProgress;
import com.fieldwork.service.TaskProgressService;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartHttpServletRequest;

import java.io.UnsupportedEncodingException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Map;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@RestController
@RequestMapping("/api/task-progress")
public class TaskProgressController {

    private final TaskProgressService taskProgressService;
    private record CombinedFile(Long userId, String path, List<Long> progressIds, java.time.Instant expiresAt) {}
    public record ReportBatchRequest(Long userId, List<Long> progressIds) {}
    private final Map<String, CombinedFile> combinedFiles = new ConcurrentHashMap<>();

    public TaskProgressController(TaskProgressService taskProgressService) {
        this.taskProgressService = taskProgressService;
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<Map<String, Object>> invalidInput(IllegalArgumentException error) {
        return ResponseEntity.badRequest().body(Map.of("message", error.getMessage()));
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, Object> saveProgressMultipart(MultipartHttpServletRequest request) throws Exception {
        CurrentUser.require(request.getParameter("userId"));
        if (request.getParameter("progressId") == null) com.fieldwork.service.RequestKeys.require(
                request.getParameter("requestKey") != null ? request.getParameter("requestKey") : request.getHeader("Idempotency-Key"));
        return taskProgressService.saveFromMultipart(request);
    }

    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
    public Map<String, Object> saveProgressJson(@RequestBody Map<String, Object> body) throws Exception {
        body.put("userId", CurrentUser.require(body.get("userId")));
        if (body.get("progressId") == null) com.fieldwork.service.RequestKeys.attachRequired(body);
        return taskProgressService.saveFromJson(body);
    }

    @PatchMapping(value = "/task/{taskId}/location", consumes = MediaType.APPLICATION_JSON_VALUE)
    public Map<String, Object> updatePosition(@PathVariable Long taskId, @RequestBody Map<String, Object> body) throws Exception {
        return taskProgressService.updatePosition(taskId, CurrentUser.id(), body, null);
    }

    @PatchMapping(value = "/task/{taskId}/location", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, Object> updatePositionMultipart(@PathVariable Long taskId, MultipartHttpServletRequest request) throws Exception {
        Map<String, Object> body = new java.util.HashMap<>();
        for (String name : List.of("latitude", "longitude", "locationAddress", "progressId", "expectedRevision"))
            body.put(name, request.getParameter(name));
        return taskProgressService.updatePosition(taskId, CurrentUser.id(), body, request.getFile("mapImage"));
    }

    @GetMapping("/task/{taskId}")
    public Map<String, Object> getProgressByTaskId(@PathVariable Long taskId) {
        taskProgressService.validateTaskReader(taskId, CurrentUser.id());
        return taskProgressService.getLatestByTaskId(taskId);
    }

    @GetMapping("/{progressId}")
    public Map<String, Object> getReport(@PathVariable Long progressId, @RequestParam Long userId) {
        TaskProgress progress = taskProgressService.getById(progressId);
        taskProgressService.validateReader(progress.getTask(), CurrentUser.require(userId));
        return taskProgressService.toResponseMap(progress, progress.getTask());
    }

    @PostMapping("/{progressId}/report/prepare")
    public Map<String, Object> prepare(@PathVariable Long progressId, @RequestParam Long userId) {
        return taskProgressService.prepareReport(progressId, CurrentUser.require(userId));
    }

    @PostMapping("/reports/prepare")
    public Map<String, Object> prepareCombined(@RequestBody ReportBatchRequest body) throws Exception {
        Long userId = CurrentUser.require(body.userId());
        List<Long> ids = body.progressIds();
        if (userId == null || ids == null || ids.isEmpty() || ids.stream().anyMatch(id -> id == null || id <= 0)) {
            throw new IllegalArgumentException("사용자와 선택한 보고서를 확인하세요.");
        }
        String file = taskProgressService.prepareCombined(ids, userId);
        String key;
        synchronized (combinedFiles) {
            expireCombinedDownloads();
            key = combinedFiles.entrySet().stream()
                    .filter(entry -> entry.getValue().userId().equals(userId) && entry.getValue().path().equals(file)
                            && entry.getValue().progressIds().equals(ids))
                    .map(Map.Entry::getKey).findFirst().orElse(null);
            if (key == null) {
                // Bound link metadata without imposing a daily/per-user generation quota.
                if (combinedFiles.size() >= 2048) combinedFiles.entrySet().stream()
                        .min(java.util.Comparator.comparing(entry -> entry.getValue().expiresAt()))
                        .ifPresent(entry -> combinedFiles.remove(entry.getKey()));
                key = UUID.randomUUID().toString();
                combinedFiles.put(key, new CombinedFile(userId, file, List.copyOf(ids), java.time.Instant.now().plusSeconds(86400)));
            }
        }
        return Map.of("reportDownloadUrl", "/api/task-progress/reports/" + key + "/download?userId=" + userId,
                "reportCount", ids.stream().distinct().count());
    }

    @GetMapping("/reports/{key}/download")
    public ResponseEntity<Resource> downloadCombined(@PathVariable String key, @RequestParam Long userId) {
        CurrentUser.require(userId);
        CombinedFile file = combinedFiles.get(key);
        if (file == null || !file.expiresAt().isAfter(java.time.Instant.now()) || !file.userId().equals(userId)) return ResponseEntity.notFound().build();
        for (Long id : file.progressIds()) {
            TaskProgress progress = taskProgressService.getById(id);
            taskProgressService.validateReader(progress.getTask(), CurrentUser.require(userId));
            taskProgressService.validateDownloadable(progress);
        }
        return downloadFile(file.path(), "combined_report.hwpx");
    }

    private ResponseEntity<Resource> downloadFile(String reportPath, String filename) {
        if (reportPath == null || !Paths.get(reportPath).toFile().isFile()) return ResponseEntity.notFound().build();
        return ResponseEntity.ok().header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + filename + "\"")
                .contentType(MediaType.APPLICATION_OCTET_STREAM).body(new FileSystemResource(Paths.get(reportPath)));
    }

    @org.springframework.scheduling.annotation.Scheduled(fixedDelay = 3600000)
    public void expireCombinedDownloads() {
        combinedFiles.entrySet().removeIf(entry -> !entry.getValue().expiresAt().isAfter(java.time.Instant.now()));
    }

    @GetMapping("/{progressId}/report/download")
    public ResponseEntity<Resource> downloadReport(@PathVariable Long progressId) {
        TaskProgress progress = taskProgressService.getById(progressId);
        taskProgressService.validateReader(progress.getTask(), CurrentUser.id());
        taskProgressService.validateDownloadable(progress);
        String reportPath = progress.getReportFilePath();

        if (reportPath == null || reportPath.isBlank()) {
            return ResponseEntity.notFound().build();
        }

        Path file = Paths.get(reportPath);
        if (!file.toFile().exists()) {
            return ResponseEntity.notFound().build();
        }

        String filename = progress.getReportName() == null || progress.getReportName().isBlank()
                ? file.getFileName().toString()
                : progress.getReportName().replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_") + ".hwpx";
        FileSystemResource resource = new FileSystemResource(file);

        // 파일명에 한글이 들어가면 Content-Disposition 헤더가 순수 UTF-8 바이트로
        // 전송되는데, HTTP 헤더는 원래 ASCII만 허용되는 값이라 일부 모바일
        // 브라우저(특히 iOS Safari 등)가 이 헤더를 못 읽고 확장자 없는
        // "download" 같은 이름으로 저장해버린다. 그래서 항상 ".hwpx"로 끝나는
        // ASCII 대체 파일명을 기본으로 주고, RFC 5987 인코딩된 원래 한글
        // 파일명은 filename*= 로 같이 보내서 지원하는 브라우저에서는 그걸 쓰게 한다.
        String extension = filename.contains(".")
                ? filename.substring(filename.lastIndexOf('.'))
                : ".hwpx";
        String asciiFallback = "report_" + progressId + extension;
        String encodedFilename = encodeRfc5987(filename);

        String contentDisposition = "attachment; filename=\"" + asciiFallback + "\""
                + "; filename*=UTF-8''" + encodedFilename;

        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, contentDisposition)
                .contentType(MediaType.APPLICATION_OCTET_STREAM)
                .body(resource);
    }

    private static String encodeRfc5987(String value) {
        try {
            return URLEncoder.encode(value, StandardCharsets.UTF_8.name())
                    .replace("+", "%20");
        } catch (UnsupportedEncodingException e) {
            return "report.hwpx";
        }
    }
}
