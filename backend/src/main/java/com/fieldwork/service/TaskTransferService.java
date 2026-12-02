package com.fieldwork.service;

import com.fieldwork.entity.Task;
import com.fieldwork.entity.TaskTransferRequest;
import com.fieldwork.entity.User;
import com.fieldwork.entity.WorkGroup;
import com.fieldwork.repository.GroupMemberRepository;
import com.fieldwork.repository.TaskRepository;
import com.fieldwork.repository.LocationAssignmentRepository;
import com.fieldwork.repository.TaskTransferRequestRepository;
import com.fieldwork.repository.UserRepository;
import com.fieldwork.repository.WorkGroupRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.HashSet;
import java.util.Set;

@Service
public class TaskTransferService {
    private final TaskTransferRequestRepository requests;
    private final TaskRepository tasks;
    private final UserRepository users;
    private final WorkGroupRepository groups;
    private final GroupMemberRepository members;
    private final TaskService taskService;
    private final LocationAssignmentRepository assignments;
    private final PushNotificationService notifications;

    public TaskTransferService(TaskTransferRequestRepository requests, TaskRepository tasks,
            UserRepository users, WorkGroupRepository groups, GroupMemberRepository members,
            TaskService taskService, LocationAssignmentRepository assignments,
            PushNotificationService notifications) {
        this.notifications = notifications;
        this.assignments = assignments;
        this.requests = requests;
        this.tasks = tasks;
        this.users = users;
        this.groups = groups;
        this.members = members;
        this.taskService = taskService;
    }

    @Transactional
    public Map<String, Object> create(Long groupId, Long senderId, Long recipientId,
            List<Long> requestedTaskIds, String sido, String sigungu, String adminDong) {
        WorkGroup group = group(groupId);
        User sender = member(group, senderId);
        User recipient = member(group, recipientId);
        if (group.isPersonal() || senderId.equals(recipientId)) {
            throw new IllegalArgumentException("다른 그룹 구성원을 선택해주세요.");
        }

        List<Map<String, Object>> senderTasks = taskService.getGroupLocations(groupId, senderId).stream()
                .filter(task -> senderId.equals(number(task.get("assigneeUserId"))))
                .filter(task -> !isComplete(task.get("status")))
                .toList();

        List<Long> selectedIds;
        if (requestedTaskIds != null && !requestedTaskIds.isEmpty()) {
            selectedIds = requestedTaskIds.stream().distinct().sorted().toList();
            List<Long> ownedIds = senderTasks.stream()
                    .map(task -> number(task.get("taskId")))
                    .filter(id -> id != null)
                    .distinct()
                    .toList();
            if (!ownedIds.containsAll(selectedIds)) {
                throw new IllegalArgumentException("본인 담당 방문지만 이관할 수 있습니다.");
            }
        } else {
            if (normalizeDong(adminDong).isBlank()) {
                throw new IllegalArgumentException("이관할 방문지를 선택해주세요.");
            }
            selectedIds = senderTasks.stream()
                    .filter(task -> sameArea(task, sido, sigungu, adminDong))
                    .map(task -> number(task.get("taskId")))
                    .filter(id -> id != null)
                    .distinct().sorted().toList();
        }

        if (selectedIds.isEmpty()) throw new IllegalArgumentException("이관할 방문지를 선택해주세요.");
        for (Long taskId : selectedIds) {
            Task task = tasks.findByIdForUpdate(taskId)
                    .orElseThrow(() -> new IllegalArgumentException("방문지를 찾을 수 없습니다."));
            if (isComplete(task.getTaskStatus())) {
                throw new IllegalArgumentException("완료한 방문지는 이관할 수 없습니다.");
            }
            User owner = taskService.currentAssignee(task);
            if (owner == null || !senderId.equals(owner.getUserId())) {
                throw new IllegalArgumentException("본인 담당 방문지만 이관할 수 있습니다.");
            }
        }
        Set<Long> selectedSet = new HashSet<>(selectedIds);
        boolean pendingDuplicate = requests.findByGroupAndSenderAndStatus(group, sender, "PENDING")
                .stream()
                .anyMatch(existing -> existing.getTaskIds().stream().anyMatch(selectedSet::contains));
        if (pendingDuplicate) {
            throw new IllegalArgumentException("이미 이관 요청 중인 방문지가 포함되어 있습니다.");
        }
        TaskTransferRequest request = new TaskTransferRequest();
        request.setGroup(group);
        request.setSender(sender);
        request.setRecipient(recipient);
        request.setTaskIds(selectedIds);
        TaskTransferRequest saved = requests.save(request);
        notifyTransfer(saved, recipientId, "TASK_TRANSFER_REQUESTED", "업무 이관 요청",
                sender.getName() + "님이 방문지 " + selectedIds.size() + "건의 이관을 요청했습니다. 수락 또는 거절해주세요.");
        return toMap(saved);
    }

    @Transactional
    public Map<String, Object> respond(Long groupId, Long requestId, Long recipientId, boolean accept) {
        if (accept) taskService.lockCreator(recipientId);
        TaskTransferRequest request = requests.findByIdForUpdate(requestId)
                .orElseThrow(() -> new IllegalArgumentException("이관 요청을 찾을 수 없습니다."));
        if (!groupId.equals(request.getGroup().getGroupId())) {
            throw new IllegalArgumentException("다른 그룹의 이관 요청입니다.");
        }
        if (!recipientId.equals(request.getRecipient().getUserId())) {
            throw new IllegalArgumentException("처리할 수 없는 이관 요청입니다.");
        }
        if ((accept && "ACCEPTED".equals(request.getStatus()))
                || (!accept && "REJECTED".equals(request.getStatus()))) {
            return toMap(request);
        }
        if (!"PENDING".equals(request.getStatus())) {
            throw new IllegalArgumentException("이미 처리된 이관 요청입니다.");
        }
        member(request.getGroup(), recipientId);
        member(request.getGroup(), request.getSender().getUserId());
        if (accept) {
            List<Task> selected = new ArrayList<>();
            for (Long taskId : request.getTaskIds().stream().sorted(Comparator.naturalOrder()).toList()) {
                Task task = tasks.findByIdForUpdate(taskId)
                        .orElseThrow(() -> new IllegalArgumentException("방문지를 찾을 수 없습니다."));
                if (isComplete(task.getTaskStatus())) {
                    request.setStatus("REJECTED");
                    request.setRespondedAt(LocalDateTime.now(ZoneOffset.UTC));
                    notifyTransfer(request, request.getSender().getUserId(), "TASK_TRANSFER_RESPONDED", "업무 이관 취소",
                            "방문지가 이미 완료되어 이관 요청이 취소되었습니다.");
                    return toMap(request);
                }
                User owner = taskService.currentAssignee(task);
                if (owner == null || !owner.getUserId().equals(request.getSender().getUserId())) {
                    request.setStatus("REJECTED");
                    request.setRespondedAt(LocalDateTime.now(ZoneOffset.UTC));
                    notifyTransfer(request, request.getSender().getUserId(), "TASK_TRANSFER_RESPONDED", "업무 이관 취소",
                            "방문지 담당자가 변경되어 이관 요청이 취소되었습니다.");
                    return toMap(request);
                }
                selected.add(task);
            }
            taskService.requireDailyCapacity(recipientId, TaskService.today(), selected.size());
            for (Task task : selected) {
                task.setCurrentAssignee(request.getRecipient());
                task.setScheduledDate(java.time.LocalDate.now(java.time.ZoneId.of("Asia/Seoul")));
                assignments.findByGroupAndTask(request.getGroup(), task).ifPresent(assignment -> {
                    assignment.setAssignee(request.getRecipient());
                    assignment.setAssignedBy(request.getSender());
                    assignments.save(assignment);
                });
            }
            tasks.saveAll(selected);
            Set<Long> acceptedIds = new HashSet<>(request.getTaskIds());
            requests.findByGroupAndSenderAndStatus(request.getGroup(), request.getSender(), "PENDING")
                    .stream()
                    .filter(other -> !other.getId().equals(request.getId()))
                    .filter(other -> other.getTaskIds().stream().anyMatch(acceptedIds::contains))
                    .forEach(other -> {
                        other.setStatus("REJECTED");
                        other.setRespondedAt(LocalDateTime.now(ZoneOffset.UTC));
                    });
        }
        request.setStatus(accept ? "ACCEPTED" : "REJECTED");
        request.setRespondedAt(LocalDateTime.now(ZoneOffset.UTC));
        TaskTransferRequest saved = requests.save(request);
        notifyTransfer(saved, request.getSender().getUserId(), "TASK_TRANSFER_RESPONDED", "업무 이관 처리 결과",
                request.getRecipient().getName() + "님이 방문지 " + request.getTaskIds().size()
                        + "건의 이관을 " + (accept ? "수락" : "거절") + "했습니다.");
        return toMap(saved);
    }

    private void notifyTransfer(TaskTransferRequest request, Long userId, String type, String title, String body) {
        notifications.sendToUserAfterCommit(userId, title, body, Map.of(
                "type", type,
                "groupId", request.getGroup().getGroupId(),
                "requestId", request.getId(),
                "status", request.getStatus()));
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> list(Long groupId, Long userId) {
        return history(groupId, userId, 0, "all", null).getContent().stream().map(this::toMap).toList();
    }

    @Transactional(readOnly = true)
    public Map<String, Object> page(Long groupId, Long userId, int page, String direction, Long recipientId) {
        var slice = history(groupId, userId, page, direction, recipientId);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("items", slice.getContent().stream().map(this::toMap).toList());
        result.put("page", page);
        result.put("hasMore", page == 0 && slice.hasNext());
        if ("outgoing".equals(direction)) result.put("pendingTaskIds", requests.findPendingTaskIds(groupId, userId));
        return result;
    }

    private org.springframework.data.domain.Slice<TaskTransferRequest> history(
            Long groupId, Long userId, int page, String direction, Long recipientId) {
        if (page < 0 || page > 1 || !Set.of("all", "incoming", "outgoing").contains(direction)) {
            throw new IllegalArgumentException("이관 내역은 최대 40건까지 조회할 수 있습니다.");
        }
        member(group(groupId), userId);
        return requests.findHistory(groupId, userId, LocalDateTime.now(ZoneOffset.UTC).minusDays(30),
                direction, recipientId, org.springframework.data.domain.PageRequest.of(page, 20));
    }

    private WorkGroup group(Long groupId) {
        return groups.findById(groupId)
                .orElseThrow(() -> new IllegalArgumentException("그룹을 찾을 수 없습니다."));
    }

    private User member(WorkGroup group, Long userId) {
        User user = users.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("사용자를 찾을 수 없습니다."));
        if (!members.existsByGroupAndUser(group, user)) {
            throw new IllegalArgumentException("그룹 구성원만 사용할 수 있습니다.");
        }
        return user;
    }

    private Map<String, Object> toMap(TaskTransferRequest request) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", request.getId());
        map.put("groupId", request.getGroup().getGroupId());
        map.put("senderUserId", request.getSender().getUserId());
        map.put("senderName", request.getSender().getName());
        map.put("recipientUserId", request.getRecipient().getUserId());
        map.put("recipientName", request.getRecipient().getName());
        map.put("taskIds", request.getTaskIds());
        if (!request.getTaskIds().isEmpty()) {
            tasks.findById(request.getTaskIds().get(0)).ifPresent(task -> {
                map.put("sido", task.getSido());
                map.put("sigungu", task.getSigungu());
                map.put("adminDong", task.getAdminDong());
            });
        }
        map.put("status", request.getStatus());
        map.put("requestedAt", request.getRequestedAt().atOffset(ZoneOffset.UTC).toString());
        map.put("respondedAt", request.getRespondedAt() == null ? null : request.getRespondedAt().atOffset(ZoneOffset.UTC).toString());
        return map;
    }

    private Long number(Object value) {
        return value instanceof Number number ? number.longValue() : null;
    }

    private boolean isComplete(Object value) {
        String status = String.valueOf(value).trim().toLowerCase();
        return "complete".equals(status) || "completed".equals(status) || "done".equals(status);
    }

    private boolean sameArea(Map<String, Object> task, String sido, String sigungu, String dong) {
        return normalize(task.get("sido")).equals(normalize(sido))
                && normalize(task.get("sigungu")).equals(normalize(sigungu))
                && normalizeDong(task.get("adminDong")).equals(normalizeDong(dong));
    }

    private String normalize(Object value) {
        return value == null ? "" : value.toString().trim();
    }

    private String normalizeDong(Object value) {
        String full = normalize(value);
        if (full.isEmpty()) return "";
        String[] parts = full.split("\\s+");
        return parts[parts.length - 1];
    }
}
