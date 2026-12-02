package com.fieldwork.controller;
import com.fieldwork.security.CurrentUser;

import com.fieldwork.service.TaskService;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/locations")
public class LocationController {

    private final TaskService taskService;

    public LocationController(TaskService taskService) {
        this.taskService = taskService;
    }

    @GetMapping("/daily-capacity")
    public Map<String, Object> dailyCapacity() { return taskService.dailyCapacity(CurrentUser.id()); }

    @PostMapping("/schedule")
    public List<Map<String, Object>> schedule(@RequestBody Map<String, Object> body) {
        return taskService.scheduleTasks(CurrentUser.id(), com.fieldwork.service.ProjectService.parseIds(body.get("taskIds"), "taskIds"), TaskService.today());
    }

    @PostMapping("/batch")
    public List<Map<String, Object>> createBatch(@RequestBody List<Map<String, Object>> locations,
                                                @RequestHeader("Idempotency-Key") String requestKey) {
        if (locations == null || locations.isEmpty() || locations.size() > TaskService.DAILY_VISIT_LIMIT)
            throw new IllegalArgumentException("방문지를 1~10개 선택해 주세요.");
        Long userId = CurrentUser.id();
        String key = com.fieldwork.service.RequestKeys.require(requestKey);
        var bodies = new java.util.ArrayList<Map<String, Object>>();
        for (int i = 0; i < locations.size(); i++) {
            if (locations.get(i) == null) throw new IllegalArgumentException("빈 방문지 정보가 포함돼 있습니다.");
            var input = new java.util.HashMap<>(locations.get(i));
            CurrentUser.require(input.get("createdByUserId")); CurrentUser.require(input.get("userId"));
            input.put("createdByUserId", userId);
            // This endpoint admits today's map visits. Keep clock-derived defaults out
            // of the request hash so an acknowledged-late replay works after midnight.
            for (String field : List.of("workDate", "work_date", "scheduledDate", "scheduled_date")) input.remove(field);
            input.put("requestKey", com.fieldwork.service.RequestKeys.rowKey(key, i + 1));
            bodies.add(input);
        }
        return taskService.createBatchFromFrontendBodies(userId, bodies);
    }

    /**
     * 로그인 사용자와 현재 그룹을 기준으로 방문지 조회
     */
    @GetMapping
    public List<Map<String, Object>> getLocations(
            @RequestParam Long userId,
            @RequestParam(required = false) Long groupId
    ) {
        return taskService.getForFrontend(CurrentUser.require(userId), groupId);
    }

    /** 그룹에 등록된 전체 팀 방문지 조회 */
    @GetMapping("/group/{groupId}")
    public List<Map<String, Object>> getGroupLocations(
            @PathVariable Long groupId,
            @RequestParam Long userId
    ) {
        return taskService.getGroupLocations(groupId, CurrentUser.require(userId));
    }

    /**
     * 신규 방문지를 task 테이블에 저장
     */
    @PostMapping
    public Map<String, Object> createLocation(
            @RequestBody Map<String, Object> body
    ) {
        if (body.containsKey("name") || body.containsKey("address")) {
            if (!body.containsKey("detailAddress")
                    && body.get("name") != null) {
                body.put("detailAddress", body.get("name"));
            }

            if (!body.containsKey("roadAddress")
                    && body.get("address") != null) {
                body.put("roadAddress", body.get("address"));
            }
        }

        body.put("createdByUserId", CurrentUser.require(body.get("createdByUserId")));
        CurrentUser.require(body.get("userId"));
        com.fieldwork.service.RequestKeys.attachRequired(body);
        return taskService.createFromFrontendBody(body);
    }

    /**
     * 방문지 작업 상태 변경
     */
    @PatchMapping("/{id}/status")
    public Map<String, Object> updateStatus(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body
    ) {
        String status = body.get("status") != null
                ? body.get("status").toString()
                : null;

        if (status == null && body.get("taskStatus") != null) {
            status = body.get("taskStatus").toString();
        }

        taskService.requireEditor(id, CurrentUser.id());
        return taskService.updateStatus(id, status);
    }

    /**
     * 미처리 업무를 특정 날짜(기본: 오늘)의 업무 목록으로 다시 배치한다.
     * 최초 업무일(workDate)은 유지하고 scheduledDate만 바꾼다.
     */
    @PatchMapping("/{id}/scheduled-date")
    public Map<String, Object> updateScheduledDate(
            @PathVariable Long id,
            @RequestBody(required = false) Map<String, Object> body
    ) {
        String scheduledDate = body != null && body.get("scheduledDate") != null
                ? body.get("scheduledDate").toString()
                : null;
        java.time.LocalDate day = scheduledDate == null || scheduledDate.isBlank() ? TaskService.today() : java.time.LocalDate.parse(scheduledDate);
        return taskService.scheduleTasks(CurrentUser.id(), List.of(id), day).get(0);
    }

    /**
     * 미처리 방문지 삭제
     */
    @DeleteMapping("/{id}")
    public Map<String, Object> deleteLocation(
            @PathVariable Long id
    ) {
        taskService.requireEditor(id, CurrentUser.id());
        return taskService.deletePendingTask(id);
    }
}
