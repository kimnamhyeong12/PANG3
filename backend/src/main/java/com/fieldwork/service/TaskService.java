package com.fieldwork.service;

import com.fieldwork.entity.Task;
import com.fieldwork.entity.Project;
import com.fieldwork.entity.ProjectPlace;
import com.fieldwork.entity.ProjectTask;
import com.fieldwork.repository.ProjectRepository;
import com.fieldwork.repository.ProjectTaskRepository;
import com.fieldwork.repository.ProjectPlaceRepository;
import com.fieldwork.entity.LocationAssignment;
import com.fieldwork.entity.User;
import com.fieldwork.entity.WorkGroup;
import com.fieldwork.repository.GroupMemberRepository;
import com.fieldwork.repository.LocationAssignmentRepository;
import com.fieldwork.repository.TaskProgressRepository;
import com.fieldwork.repository.TaskRepository;
import com.fieldwork.repository.UserRepository;
import com.fieldwork.repository.WorkGroupRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

@Service
public class TaskService {
    @org.springframework.beans.factory.annotation.Autowired private SubscriptionAccessService subscriptionAccess;
    public void consumeTrialReport(Long userId) { if(subscriptionAccess!=null) subscriptionAccess.consume(userId,true); }
    public static final int DAILY_VISIT_LIMIT = 10;
    public static LocalDate today() { return LocalDate.now(java.time.ZoneId.of("Asia/Seoul")); }

    @Transactional(readOnly = true)
    public Map<String, Object> dailyCapacity(Long userId) {
        LocalDate day = today();
        long count = taskRepository.countPlannedForDay(userId, day);
        return Map.of("date", day.toString(), "limit", DAILY_VISIT_LIMIT,
                "count", count, "remaining", Math.max(0, DAILY_VISIT_LIMIT - count));
    }

    /** All admissions serialize on the account row, including concurrent imports/transfers. */
    public void requireDailyCapacity(Long userId, LocalDate day, int additional) {
        lockCreator(userId);
        long count = taskRepository.countPlannedForDay(userId, day);
        if (additional > 0 && count + additional > DAILY_VISIT_LIMIT) {
            throw new IllegalArgumentException("하루 방문지는 최대 10개입니다. " + day + " 방문지가 "
                    + count + "개 있어 최대 " + Math.max(0, DAILY_VISIT_LIMIT - count) + "개까지 추가할 수 있습니다.");
        }
    }

    public void requireCapacityForBodies(Long userId, List<Map<String, Object>> bodies) {
        lockCreator(userId);
        int additions = 0;
        for (var body : bodies) {
            String key = RequestKeys.optional(body.get("requestKey"));
            if (key == null || taskRepository.findByCreatedBy_UserIdAndCreationRequestKey(userId, key).isEmpty()) additions++;
        }
        requireDailyCapacity(userId, today(), additions);
    }

    @Transactional
    public List<Map<String, Object>> createBatchFromFrontendBodies(Long userId, List<Map<String, Object>> bodies) {
        if (bodies.stream().anyMatch(body -> !Objects.equals(userId, toLong(body.get("createdByUserId"), body.get("userId")))))
            throw new IllegalArgumentException("로그인 사용자 정보가 일치하지 않습니다.");
        requireCapacityForBodies(userId, bodies);
        return bodies.stream().map(this::createFromFrontendBody).toList();
    }

    @Transactional
    public List<Map<String, Object>> scheduleTasks(Long userId, List<Long> taskIds, LocalDate day) {
        if (taskIds == null || taskIds.isEmpty() || taskIds.size() > DAILY_VISIT_LIMIT)
            throw new IllegalArgumentException("방문지를 1~10개 선택해 주세요.");
        lockCreator(userId);
        List<Task> selected = taskIds.stream().distinct().sorted().map(this::getLockedById).toList();
        for (Task task : selected) {
            User owner = currentAssignee(task);
            if (owner == null || !userId.equals(owner.getUserId()))
                throw new IllegalArgumentException("본인 담당 방문지만 추가할 수 있습니다.");
            requireEditor(task.getTaskId(), userId);
            if ("complete".equals(task.getTaskStatus()) && !day.equals(task.getScheduledDate() != null ? task.getScheduledDate() : task.getWorkDate()))
                throw new IllegalArgumentException("완료한 방문지의 업무 날짜는 변경할 수 없습니다.");
        }
        int additions = (int) selected.stream().filter(t -> !day.equals(
                t.getScheduledDate() != null ? t.getScheduledDate() : t.getWorkDate())).count();
        requireDailyCapacity(userId, day, additions);
        for (Task task : selected) task.setScheduledDate(day);
        return taskRepository.saveAll(selected).stream().map(this::toFrontendMap).toList();
    }

    @org.springframework.beans.factory.annotation.Autowired
    private com.fieldwork.repository.TaskTransferRequestRepository transferRequests;

    private boolean pendingTransfer(Long taskId) {
        return transferRequests != null && transferRequests.hasPendingTask(taskId);
    }

    private final ProjectRepository projectRepository;
    private final ProjectTaskRepository projectTaskRepository;
    private final ProjectPlaceRepository projectPlaceRepository;
    private final TaskRepository taskRepository;
    private final TaskProgressRepository taskProgressRepository;
    private final LocationAssignmentRepository locationAssignmentRepository;
    private final UserRepository userRepository;
    private final WorkGroupRepository workGroupRepository;
    private final GroupMemberRepository groupMemberRepository;
    private final GroupService groupService;
    private final PushNotificationService pushNotificationService;

    public TaskService(
            TaskRepository taskRepository,
            TaskProgressRepository taskProgressRepository,
            LocationAssignmentRepository locationAssignmentRepository,
            UserRepository userRepository,
            WorkGroupRepository workGroupRepository,
            GroupMemberRepository groupMemberRepository,
            GroupService groupService,
            PushNotificationService pushNotificationService,
            ProjectRepository projectRepository, ProjectTaskRepository projectTaskRepository, ProjectPlaceRepository projectPlaceRepository
    ) {
        this.projectRepository = projectRepository;
        this.projectTaskRepository = projectTaskRepository;
        this.projectPlaceRepository = projectPlaceRepository;
        this.taskRepository = taskRepository;
        this.taskProgressRepository = taskProgressRepository;
        this.locationAssignmentRepository = locationAssignmentRepository;
        this.userRepository = userRepository;
        this.workGroupRepository = workGroupRepository;
        this.groupMemberRepository = groupMemberRepository;
        this.groupService = groupService;
        this.pushNotificationService = pushNotificationService;
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> getAllForFrontend() {
        return taskRepository.findAll().stream()
                .map(this::toFrontendMap)
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> getForFrontend(Long userId, Long groupId) {
        boolean teamAccess=subscriptionAccess==null || subscriptionAccess.status(userId).groupAccess();
        User user = getUser(userId);
        List<Task> owned = new java.util.ArrayList<>(taskRepository.findByCurrentAssigneeOrderByTaskIdDesc(user));
        taskRepository.findByCurrentAssigneeIsNullOrderByTaskIdDesc().stream()
                .filter(task -> {
                    User owner = currentAssignee(task);
                    return owner != null && user.getUserId().equals(owner.getUserId());
                })
                .forEach(owned::add);
        return owned.stream()
                .filter(task -> teamAccess || task.getGroup()==null || task.getGroup().isPersonal())
                .filter(task -> task.getGroup() == null || groupMemberRepository.existsByGroupAndUser(task.getGroup(), user))
                .sorted((left, right) -> right.getTaskId().compareTo(left.getTaskId()))
                .map(this::toFrontendMap)
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> getGroupLocations(Long groupId, Long userId) {
        User user = getUser(userId);
        WorkGroup group = getGroup(groupId);
        if(subscriptionAccess!=null) subscriptionAccess.requireWorkspace(userId,group);
        if (!groupMemberRepository.existsByGroupAndUser(group, user)) {
            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.FORBIDDEN, "그룹 구성원이 아닙니다.");
        }
        return taskRepository.findByGroupOrderByTaskIdDesc(group).stream()
                .map(this::toFrontendMap)
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> getChangedLocations(Long groupId, Long userId, List<Long> ids) {
        User user = getUser(userId); WorkGroup group = getGroup(groupId);
        if(subscriptionAccess!=null) subscriptionAccess.requireWorkspace(userId,group);
        if (!groupMemberRepository.existsByGroupAndUser(group, user))
            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.FORBIDDEN, "그룹 구성원이 아닙니다.");
        return taskRepository.findAllById(ids).stream().filter(t -> t.getGroup() != null && groupId.equals(t.getGroup().getGroupId()))
                .map(t -> {
                    Map<String,Object> row = toFrontendMap(t);
                    locationAssignmentRepository.findByGroupAndTask(group, t).ifPresent(a -> { row.put("assignmentId", a.getAssignmentId()); row.put("assignedAt", a.getAssignedAt()); });
                    return row;
                }).collect(Collectors.toList());
    }

    public User currentAssignee(Task task) {
        if (task.getCurrentAssignee() != null) return task.getCurrentAssignee();
        var assignments = locationAssignmentRepository.findByTaskOrderByAssignedAtAsc(task);
        for (int index = assignments.size() - 1; index >= 0; index--) {
            var assignment = assignments.get(index);
            if (!assignment.getGroup().isPersonal()) return assignment.getAssignee();
        }
        if (!assignments.isEmpty()) return assignments.get(assignments.size() - 1).getAssignee();
        if (task.getCreatedBy() != null) return task.getCreatedBy();
        return null;
    }

    public void requireEditor(Long taskId, Long userId) {
        Task task = getById(taskId);
        if(subscriptionAccess!=null) subscriptionAccess.requireWorkspace(userId,task.getGroup());
        User owner = currentAssignee(task);
        if (userId == null || owner == null || !userId.equals(owner.getUserId())
                || (task.getGroup() != null && !groupMemberRepository.existsByGroupAndUser(task.getGroup(), owner))) {
            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.FORBIDDEN, "현재 담당자만 업무를 변경할 수 있습니다.");
        }
    }

    public Task getById(Long taskId) {
        return taskRepository.findById(taskId)
                .orElseThrow(() -> new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.NOT_FOUND, "방문지를 찾을 수 없습니다."));
    }

    public void requireReader(Task task, Long userId) {
        if(subscriptionAccess!=null) subscriptionAccess.requireWorkspace(userId,task.getGroup());
        if (userId == null) throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.FORBIDDEN, "보고서를 확인할 권한이 없습니다.");
        if (task.getGroup() != null) {
            if (groupMemberRepository.existsByGroupAndUser(task.getGroup(), getUser(userId))) return;
        } else {
            User owner = currentAssignee(task);
            if (owner != null && userId.equals(owner.getUserId())) return;
        }
        throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.FORBIDDEN, "보고서를 확인할 권한이 없습니다.");
    }

    /** Acquire before reading ownership in a write transaction. */
    public Task getLockedById(Long taskId) {
        return taskRepository.findByIdForUpdate(taskId)
                .orElseThrow(() -> new IllegalArgumentException("방문지를 찾을 수 없습니다."));
    }

    public void lockCreator(Long userId) {
        User user = userRepository.findProfileForUpdate(userId).orElseThrow();
        if ("DELETED".equals(user.getRole())) throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.UNAUTHORIZED, "탈퇴한 계정입니다.");
    }

    @Transactional
    public Map<String, Object> createFromFrontendBody(Map<String, Object> body) {
        Task task = new Task();

        Long createdByUserId = toLong(body.get("createdByUserId"), body.get("userId"));
        if (createdByUserId == null) {
            throw new RuntimeException("방문지 생성 사용자 ID가 필요합니다.");
        }

        String requestKey = RequestKeys.optional(body.get("requestKey"));
        String requestHash = requestKey == null ? null : RequestKeys.bodyHash(body);
        lockCreator(createdByUserId);
        if (requestKey != null) {
            Task previous = taskRepository.findByCreatedBy_UserIdAndCreationRequestKey(createdByUserId, requestKey).orElse(null);
            if (previous != null) {
                RequestKeys.same(previous.getCreationRequestHash(), requestHash);
                // Revalidate membership before returning a result from an earlier request.
                getGroupLocations(previous.getGroup().getGroupId(), createdByUserId);
                return toFrontendMap(previous);
            }
        }
        task.setCreationRequestKey(requestKey); task.setCreationRequestHash(requestHash);
        User creator = getUser(createdByUserId);
        task.setCreatedBy(creator);
        task.setCurrentAssignee(creator);

        Long requestedGroupId = toLong(body.get("groupId"));
        WorkGroup targetGroup = requestedGroupId == null
                ? groupService.ensurePersonalGroup(creator)
                : getGroup(requestedGroupId);
        if (!groupMemberRepository.existsByGroupAndUser(targetGroup, creator)) {
            throw new IllegalArgumentException("선택한 그룹의 구성원만 방문지를 등록할 수 있습니다.");
        }
        task.setGroup(targetGroup);
        if(subscriptionAccess!=null) {
            subscriptionAccess.requireWorkspace(createdByUserId,targetGroup);
            subscriptionAccess.consume(createdByUserId,false);
        }

        task.setDetailAddress(firstNonBlank(
                str(body.get("detailAddress")),
                str(body.get("name")),
                str(body.get("detail_address"))
        ));

        task.setRoadAddress(firstNonBlank(
                str(body.get("roadAddress")),
                str(body.get("address")),
                str(body.get("road_address"))
        ));

        task.setLat(toDouble(
                body.get("lat"),
                body.get("latitude")
        ));

        task.setLng(toDouble(
                body.get("lng"),
                body.get("longitude")
        ));
        if (task.getLat() == null || task.getLng() == null || !Double.isFinite(task.getLat()) || !Double.isFinite(task.getLng())
                || Math.abs(task.getLat()) > 90 || Math.abs(task.getLng()) > 180)
            throw new IllegalArgumentException("유효한 방문지 위도·경도가 필요합니다.");

        // 移댄뀒怨좊━???좏깮 ?ы빆?대떎. ?좏깮?섏? ?딆? 寃쎌슦 鍮?媛?null)??洹몃?濡??좎??쒕떎.
        task.setTaskCategory(firstNonBlank(
                str(body.get("taskCategory")),
                str(body.get("task")),
                str(body.get("task_category"))
        ));

        task.setPriority(toInteger(
                body.get("priority")
        ));

        // workDate??理쒖큹 ?깅줉?쇰줈 ??踰덈쭔 ??ν븳??
        // ?꾨줎?멸? 蹂대궦 ?쒓뎅 濡쒖뺄 ?좎쭨媛 ?덉쑝硫?洹?媛믪쓣 ?ъ슜?섍퀬 ?댄썑?먮뒗 蹂寃쏀븯吏 ?딅뒗??
        LocalDate requestedWorkDate = toLocalDate(
                body.get("workDate"),
                body.get("work_date")
        );
        LocalDate originalWorkDate = requestedWorkDate != null
                ? requestedWorkDate
                : LocalDate.now(java.time.ZoneId.of("Asia/Seoul"));
        task.setWorkDate(originalWorkDate);

        // scheduledDate???꾩옱 ?대뒓 ?좎쭨???낅Т 紐⑸줉???ㅼ뼱媛 ?덈뒗吏瑜??섑??몃떎.
        LocalDate requestedScheduledDate = toLocalDate(
                body.get("scheduledDate"),
                body.get("scheduled_date")
        );
        task.setScheduledDate(
                requestedScheduledDate != null ? requestedScheduledDate : originalWorkDate
        );
        requireDailyCapacity(createdByUserId, task.getScheduledDate(), 1);

        applyStatusTransition(task, firstNonBlank(
                str(body.get("taskStatus")),
                str(body.get("status")),
                str(body.get("task_status")),
                "pending"
        ));

        task.setSido(firstNonBlank(
                str(body.get("sido"))
        ));

        task.setSigungu(firstNonBlank(
                str(body.get("sigungu"))
        ));

        task.setAdminDong(firstNonBlank(
                str(body.get("adminDong")),
                str(body.get("admin_dong"))
        ));

        Long projectId = toLong(body.get("projectId"));
        Project project = null;
        if (projectId != null) {
            project = projectRepository.findById(projectId).orElseThrow(() -> new IllegalArgumentException("프로젝트를 찾을 수 없습니다."));
            if (!project.getGroup().getGroupId().equals(targetGroup.getGroupId())) throw new IllegalArgumentException("같은 그룹의 프로젝트를 선택해주세요.");
            if (!"ACTIVE".equals(project.getStatus())) throw new IllegalArgumentException("보관된 프로젝트에는 방문지를 등록할 수 없습니다.");
            Long placeId = toLong(body.get("projectPlaceId"));
            ProjectPlace place;
            if (placeId != null) {
                place = projectPlaceRepository.findById(placeId).orElseThrow(() -> new IllegalArgumentException("저장된 방문지를 찾을 수 없습니다."));
                if (!place.getProject().getProjectId().equals(projectId)) throw new IllegalArgumentException("프로젝트와 방문지가 일치하지 않습니다.");
            } else {
                if (task.getLat() == null || task.getLng() == null || !Double.isFinite(task.getLat()) || !Double.isFinite(task.getLng())
                        || Math.abs(task.getLat()) > 90 || Math.abs(task.getLng()) > 180) throw new IllegalArgumentException("유효한 방문지 좌표가 필요합니다.");
                // Lock the project row to serialize destination de-duplication.
                projectRepository.lockById(projectId).orElseThrow();
                place = projectPlaceRepository.findByProject_ProjectIdOrderByPlaceId(projectId).stream()
                    .filter(p -> Math.abs(p.getLat()-task.getLat()) < 0.000001 && Math.abs(p.getLng()-task.getLng()) < 0.000001
                        && Objects.equals(p.getName(),task.getDetailAddress())).findFirst().orElse(null);
                if (place == null) {
                    place = new ProjectPlace(); place.setCreatedByUserId(createdByUserId); place.setProject(project); place.setName(task.getDetailAddress());
                    place.setRoadAddress(task.getRoadAddress()); place.setLat(task.getLat()); place.setLng(task.getLng()); place.setCategory(task.getTaskCategory());
                    place.setSido(task.getSido()); place.setSigungu(task.getSigungu()); place.setAdminDong(task.getAdminDong());
                    place = projectPlaceRepository.save(place);
                }
            }
            task.setProjectPlaceId(place.getPlaceId());
        }
        Task savedTask = taskRepository.save(task);
        if (project != null) projectTaskRepository.saveAndFlush(new ProjectTask(project, savedTask));

        // 1??洹몃９怨??쇰컲 ??먯? ?깅줉 利됱떆 蹂몄씤 ?대떦?쇰줈 ?곌껐?쒕떎.
        // ?ㅼ씤 洹몃９????μ씠 異붽???諛⑸Ц吏???대떦??吏???붾㈃?먯꽌 諛곗젙?쒕떎.
        LocationAssignment assignment = new LocationAssignment();
        assignment.setGroup(targetGroup);
        assignment.setTask(savedTask);
        assignment.setAssignee(creator);
        assignment.setAssignedBy(creator);
        locationAssignmentRepository.save(assignment);

        return toFrontendMap(savedTask);
    }

    @Transactional
    public Map<String, Object> updateStatus(Long taskId, String status) {
        Task task = getById(taskId);
        return toFrontendMap(updateStatusEntity(task, status));
    }

    @Transactional
    public Task updateLocationEntity(Task task, Double latitude, Double longitude) {
        if (latitude == null || longitude == null) {
            return task;
        }
        task.setLat(latitude);
        task.setLng(longitude);
        return taskRepository.save(task);
    }

    @Transactional
    public Task updateStatusEntity(Task task, String status) {
        applyStatusTransition(task, status);
        return taskRepository.save(task);
    }

    /**
     * 誘몄쿂由??낅Т瑜??ㅻ뒛 ?낅Т濡??ㅼ떆 媛?몄삱 ??諛곗튂 ?좎쭨留?媛깆떊?쒕떎.
     * work_date/created_at? 理쒖큹 ?깅줉 ?쒖젏 ?뺣낫?대?濡??덈? 蹂寃쏀븯吏 ?딅뒗??
     */
    @Transactional
    public Map<String, Object> updateScheduledDate(Long taskId, String scheduledDate) {
        Task task = getById(taskId);
        User owner = currentAssignee(task);
        if (owner == null) throw new IllegalArgumentException("담당자가 없는 방문지입니다.");
        LocalDate parsed = (scheduledDate == null || scheduledDate.isBlank())
                ? today()
                : LocalDate.parse(scheduledDate.trim());
        return scheduleTasks(owner.getUserId(), List.of(taskId), parsed).get(0);
    }

    @Transactional
    public Map<String, Object> updatePriority(
            Long taskId,
            Integer priority,
            Long userId,
            Long groupId
    ) {
        Task task = getById(taskId);

        WorkGroup group = task.getGroup();

        if (groupId != null) {
            if (group == null
                    || !groupId.equals(group.getGroupId())) {
                throw new RuntimeException(
                        "현재 업무공간의 방문지가 아닙니다."
                );
            }
        }

        if (userId != null && group != null) {
            User requester = getUser(userId);

            if (!groupMemberRepository.existsByGroupAndUser(
                    group,
                    requester
            )) {
                throw new RuntimeException(
                        "해당 업무공간의 멤버만 우선순위를 변경할 수 있습니다."
                );
            }
        }

        Integer previousPriority = task.getPriority();

        if (Objects.equals(previousPriority, priority)) {
            return toFrontendMap(task);
        }

        task.setPriority(priority);
        Task saved = taskRepository.save(task);

        LocationAssignment assignment = null;

        if (group != null) {
            assignment = locationAssignmentRepository
                    .findByGroupAndTask(group, task)
                    .orElse(null);
        }

        if (assignment == null) {
            List<LocationAssignment> assignments =
                    locationAssignmentRepository
                            .findByTaskOrderByAssignedAtAsc(task);

            if (!assignments.isEmpty()) {
                assignment = assignments.get(0);
            }
        }

        if (assignment != null
                && assignment.getAssignee() != null) {
            Map<String, Object> data = new HashMap<>();
            data.put(
                    "type",
                    PushNotificationService.TYPE_PRIORITY_CHANGED
            );
            data.put("taskId", task.getTaskId());

            if (group != null) {
                data.put("groupId", group.getGroupId());
            }

            if (priority != null) {
                data.put("priority", priority);
            }

            String body = priority == null
                    ? taskDisplayName(task)
                        + " 업무의 우선순위가 해제되었습니다."
                    : taskDisplayName(task)
                        + " 업무가 " + priority
                        + "순위로 변경되었습니다.";

            pushNotificationService.sendToUserAfterCommit(
                    assignment.getAssignee().getUserId(),
                    "업무 우선순위가 변경되었습니다",
                    body,
                    data
            );
        }

        return toFrontendMap(saved);
    }

    /*
     * 誘몄쿂由?諛⑸Ц吏 ??젣
     *
     * task瑜?諛붾줈 ??젣?섎㈃
     * task_progress / task_assignments?먯꽌
     * ?대떦 task_id瑜?李몄“?섍퀬 ?덉쓣 ???덉쑝誘濡?
     * 愿???곗씠?곕? 癒쇱? ??젣?쒕떎.
     */
    @Transactional
    public Map<String, Object> deletePendingTask(Long taskId) {

        Task task = taskRepository.findByIdForUpdate(taskId).orElse(null);

        /*
         * DB?먮뒗 ?대? ?녿뒗??
         * ?대??곗뿉 ?덉쟾 ?곗씠?곌? ?⑥? 寃쎌슦??
         * ??젣 ?깃났?쇰줈 泥섎━
         */
        if (task == null) {
            Map<String, Object> result = new HashMap<>();
            result.put("taskId", taskId);
            result.put("message", "이미 삭제된 방문지입니다.");
            return result;
        }

        String status = task.getTaskStatus();

        /*
         * ?꾨즺?섏뿀嫄곕굹 ?묒뾽 以묒씤 諛⑸Ц吏??
         * ?ㅼ닔濡???젣?섏? 紐삵븯寃?蹂댄샇
         */
        if (status != null
                && !status.isBlank()
                && !"pending".equalsIgnoreCase(status)) {

            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.CONFLICT,
                    "미처리 방문지만 삭제할 수 있습니다."
            );
        }

        if (pendingTransfer(taskId)) {
            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.CONFLICT,
                    "이관 요청 중인 방문지입니다. 요청을 취소하거나 거절한 뒤 삭제해 주세요.");
        }

        // ?대떦??諛곗젙 ??젣
        projectTaskRepository.deleteByTask_TaskId(taskId);
        locationAssignmentRepository.deleteByTask_TaskId(taskId);

        // 吏꾪뻾 湲곕줉 ??젣
        taskProgressRepository.deleteByTask_TaskId(taskId);

        // ?ㅼ젣 諛⑸Ц吏 ??젣
        taskRepository.delete(task);

        Map<String, Object> result = new HashMap<>();
        result.put("taskId", taskId);
        result.put("message", "방문지가 삭제되었습니다.");

        return result;
    }

    public List<Map<String,Object>> projectContextForTask(Task task) {
        return projectTaskRepository.findProjects(task).stream().map(p -> Map.<String,Object>of("projectId",p.getProjectId(),"name",p.getName())).toList();
    }

    public Map<String, Object> toFrontendMap(Task task) {
        Map<String, Object> map = new HashMap<>();

        map.put("id", task.getTaskId());
        map.put("taskId", task.getTaskId());
        map.put("projectPlaceId", task.getProjectPlaceId());
        map.put("projectIds", projectTaskRepository.findProjects(task).stream().map(Project::getProjectId).toList());
        map.put("task_id", task.getTaskId());

        map.put("detailAddress", task.getDetailAddress());
        map.put("detail_address", task.getDetailAddress());

        map.put("roadAddress", task.getRoadAddress());
        map.put("road_address", task.getRoadAddress());

        map.put("name", task.getDetailAddress());
        map.put("address", task.getRoadAddress());

        map.put("lat", task.getLat());
        map.put("lng", task.getLng());
        map.put("latitude", task.getLat());
        map.put("longitude", task.getLng());

        map.put("taskCategory", task.getTaskCategory());
        map.put("task_category", task.getTaskCategory());
        map.put("task", task.getTaskCategory());

        map.put("status", task.getTaskStatus());
        map.put("taskStatus", task.getTaskStatus());
        map.put("task_status", task.getTaskStatus());
        map.put("priority", task.getPriority());

        map.put("createdAt", task.getCreatedAt());
        map.put("created_at", task.getCreatedAt());
        map.put("completedAt", task.getCompletedAt());
        map.put("completed_at", task.getCompletedAt());
        taskProgressRepository.findTopByTask_TaskIdOrderByCreatedAtDesc(task.getTaskId())
                .filter(ReportRetentionService::available).ifPresent(report -> map.put("reportName", report.getReportName()));
        map.put("workDate", task.getWorkDate());
        map.put("work_date", task.getWorkDate());
        map.put("scheduledDate", task.getScheduledDate());
        map.put("scheduled_date", task.getScheduledDate());

        map.put("sido", task.getSido());
        map.put("sigungu", task.getSigungu());
        map.put("adminDong", task.getAdminDong());
        map.put("admin_dong", task.getAdminDong());

        User owner = currentAssignee(task);
        map.put("assigneeUserId", owner == null ? null : owner.getUserId());
        map.put("assigneeName", owner == null ? null : owner.getName());
        map.put("assigneeLoginId", owner == null ? null : owner.getLoginId());
        map.put("assigneeDeparted", owner != null && task.getGroup() != null
                && !groupMemberRepository.existsByGroupAndUser(task.getGroup(), owner));
        map.put("createdByUserId", task.getCreatedBy() != null
                ? task.getCreatedBy().getUserId()
                : null);
        map.put("groupId", task.getGroup() != null
                ? task.getGroup().getGroupId()
                : null);
        map.put("groupName", task.getGroup() != null
                ? task.getGroup().getName()
                : null);
        map.put("personalWorkspace", task.getGroup() != null
                && task.getGroup().isPersonal());
        map.put("workspaceType", task.getGroup() != null
                && task.getGroup().isPersonal()
                ? "PERSONAL"
                : "TEAM");

        return map;
    }

    private String str(Object value) {
        return value == null ? null : value.toString();
    }

    private Double toDouble(Object... values) {
        for (Object value : values) {
            if (value != null) {
                return Double.valueOf(value.toString());
            }
        }
        return null;
    }

    private Long toLong(Object... values) {
        for (Object value : values) {
            if (value != null && !value.toString().isBlank()) {
                return Long.valueOf(value.toString());
            }
        }
        return null;
    }

    private Integer toInteger(Object... values) {
        for (Object value : values) {
            if (value != null && !value.toString().isBlank()) {
                return Integer.valueOf(value.toString());
            }
        }
        return null;
    }

    private LocalDate toLocalDate(Object... values) {
        for (Object value : values) {
            if (value != null && !value.toString().isBlank()) {
                return LocalDate.parse(value.toString().trim().substring(0, 10));
            }
        }
        return null;
    }

    private User getUser(Long userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new RuntimeException("사용자를 찾을 수 없습니다."));
        if ("DELETED".equals(user.getRole())) {
            throw new IllegalArgumentException("탈퇴한 계정입니다.");
        }
        return user;
    }

    private WorkGroup getGroup(Long groupId) {
        return workGroupRepository.findById(groupId)
                .orElseThrow(() -> new RuntimeException("그룹을 찾을 수 없습니다."));
    }

    private String taskDisplayName(Task task) {
        if (task == null) {
            return "방문지";
        }

        if (task.getDetailAddress() != null
                && !task.getDetailAddress().isBlank()) {
            return task.getDetailAddress();
        }

        if (task.getTaskCategory() != null
                && !task.getTaskCategory().isBlank()) {
            return task.getTaskCategory();
        }

        return "방문지";
    }

    private String firstNonBlank(String... values) {
        for (String value : values) {
            if (value != null && !value.isBlank()) {
                return value;
            }
        }
        return null;
    }

    private void applyStatusTransition(Task task, String status) {
        status = status == null ? "" : status.trim().toLowerCase(java.util.Locale.ROOT);
        if (java.util.Set.of("completed", "done").contains(status)) status = "complete";
        if (!java.util.Set.of("pending", "working", "complete").contains(status))
            throw new IllegalArgumentException("업무 상태를 확인해 주세요.");
        boolean wasComplete = isCompleteStatus(task.getTaskStatus());
        boolean willBeComplete = isCompleteStatus(status);

        if (!wasComplete && willBeComplete) {
            task.setCompletedAt(LocalDateTime.now(java.time.ZoneId.of("Asia/Seoul")).withNano(0));
        } else if (wasComplete && !willBeComplete) {
            task.setCompletedAt(null);
        }

        task.setTaskStatus(status);
    }

    private boolean isCompleteStatus(String status) {
        if (status == null) {
            return false;
        }
        String normalized = status.trim().toLowerCase();
        return "complete".equals(normalized)
                || "completed".equals(normalized)
                || "done".equals(normalized);
    }
}
