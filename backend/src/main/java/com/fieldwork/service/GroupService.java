package com.fieldwork.service;

import com.fieldwork.entity.GroupInvitation;
import com.fieldwork.entity.GroupMember;
import com.fieldwork.entity.LocationAssignment;
import com.fieldwork.entity.Task;
import com.fieldwork.entity.TaskTransferRequest;
import com.fieldwork.entity.User;
import com.fieldwork.entity.WorkGroup;
import com.fieldwork.repository.GroupInvitationRepository;
import com.fieldwork.repository.GroupMemberRepository;
import com.fieldwork.repository.LocationAssignmentRepository;
import com.fieldwork.repository.TaskRepository;
import com.fieldwork.repository.TaskTransferRequestRepository;
import com.fieldwork.repository.UserRepository;
import com.fieldwork.repository.WorkGroupRepository;
import org.springframework.stereotype.Service;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.time.LocalDateTime;
import java.time.ZoneOffset;

@Service
public class GroupService {
    @org.springframework.beans.factory.annotation.Autowired private SubscriptionAccessService subscriptionAccess;

    private static final String ROLE_LEADER = "LEADER";
    private static final String ROLE_MEMBER = "MEMBER";
    private static final String INVITE_PENDING = "PENDING";
    private static final String INVITE_ACCEPTED = "ACCEPTED";
    private static final String INVITE_REJECTED = "REJECTED";

    private final WorkGroupRepository workGroupRepository;
    private final GroupMemberRepository groupMemberRepository;
    private final GroupInvitationRepository groupInvitationRepository;
    private final LocationAssignmentRepository locationAssignmentRepository;
    private final UserRepository userRepository;
    private final TaskRepository taskRepository;
    private final TaskTransferRequestRepository taskTransferRequestRepository;
    private final PushNotificationService pushNotificationService;
    private final PasswordEncoder passwordEncoder;
    @org.springframework.beans.factory.annotation.Autowired private SocialVerificationService socialVerification;

    public GroupService(
            WorkGroupRepository workGroupRepository,
            GroupMemberRepository groupMemberRepository,
            GroupInvitationRepository groupInvitationRepository,
            LocationAssignmentRepository locationAssignmentRepository,
            UserRepository userRepository,
            TaskRepository taskRepository,
            TaskTransferRequestRepository taskTransferRequestRepository,
            PushNotificationService pushNotificationService,
            PasswordEncoder passwordEncoder) {
        this.workGroupRepository = workGroupRepository;
        this.groupMemberRepository = groupMemberRepository;
        this.groupInvitationRepository = groupInvitationRepository;
        this.locationAssignmentRepository = locationAssignmentRepository;
        this.userRepository = userRepository;
        this.taskRepository = taskRepository;
        this.taskTransferRequestRepository = taskTransferRequestRepository;
        this.pushNotificationService = pushNotificationService;
        this.passwordEncoder = passwordEncoder;
    }

    @Transactional
    public Map<String, Object> createGroup(
            String groupName,
            Long leaderUserId,
            String regionSido,
            String regionSigungu,
            String regionAdmCode) {
        if(subscriptionAccess!=null) subscriptionAccess.requireGroup(leaderUserId);
        if (groupName == null || groupName.trim().isEmpty()) {
            throw new RuntimeException("그룹 이름을 입력해 주세요.");
        }

        User leader = getUser(leaderUserId);

        WorkGroup group = new WorkGroup();
        group.setName(groupName.trim());
        group.setLeader(leader);
        group.setPersonal(false);
        WorkRegion.validateOptional(regionSido, regionSigungu);
        group.setRegionSido(regionSido == null ? "" : regionSido.trim());
        group.setRegionSigungu(WorkRegion.normalizeSigungu(regionSido, regionSigungu));
        group.setRegionAdmCode(regionAdmCode != null && regionAdmCode.matches("\\d{5}") ? regionAdmCode : "");
        WorkGroup savedGroup = workGroupRepository.save(group);

        GroupMember leaderMember = new GroupMember();
        leaderMember.setGroup(savedGroup);
        leaderMember.setUser(leader);
        leaderMember.setRole(ROLE_LEADER);
        groupMemberRepository.save(leaderMember);

        Map<String, Object> result = groupSummary(savedGroup, ROLE_LEADER);
        result.put("message", "그룹이 생성되었습니다.");
        return result;
    }

    @Transactional
    public Map<String, Object> updateGroupRegion(
            Long groupId,
            Long leaderUserId,
            String regionSido,
            String regionSigungu,
            String regionAdmCode) {
        WorkGroup group = getGroup(groupId);
        requireBasicInfoEditor(group, leaderUserId);
        WorkRegion.validate(regionSido, regionSigungu);
        group.setRegionSido(regionSido.trim());
        group.setRegionSigungu(WorkRegion.normalizeSigungu(regionSido, regionSigungu));
        group.setRegionAdmCode(regionAdmCode != null && regionAdmCode.matches("\\d{5}") ? regionAdmCode : "");

        WorkGroup saved = workGroupRepository.save(group);
        Map<String, Object> result = groupSummary(saved,
                saved.getLeader().getUserId().equals(leaderUserId) ? ROLE_LEADER : ROLE_MEMBER);
        result.put("message", "활동지역이 변경되었습니다.");
        return result;
    }

    @Transactional
    public Map<String, Object> updateGroupBasics(Long groupId, Long leaderUserId, String name,
            String regionSido, String regionSigungu, String regionAdmCode) {
        WorkGroup group = getGroup(groupId);
        requireBasicInfoEditor(group, leaderUserId);
        if (name == null || name.trim().isEmpty() || name.trim().length() > 100) {
            throw new IllegalArgumentException("그룹명은 1~100자로 입력해 주세요.");
        }
        WorkRegion.validateOptional(regionSido, regionSigungu);
        String normalizedRegion = WorkRegion.normalizeSigungu(regionSido, regionSigungu);
        group.setName(name.trim());
        group.setRegionSido(regionSido == null ? "" : regionSido.trim());
        group.setRegionSigungu(normalizedRegion);
        group.setRegionAdmCode(regionSido != null && !regionSido.isBlank() && regionAdmCode != null
                && regionAdmCode.matches("\\d{5}") ? regionAdmCode : "");
        Map<String, Object> result = groupSummary(workGroupRepository.save(group), ROLE_LEADER);
        result.put("message", "그룹 기본정보를 변경했습니다.");
        return result;
    }

    private void requireBasicInfoEditor(WorkGroup group, Long userId) {
        requireMember(group, userId);
        if (group.isPersonal()) throw new IllegalArgumentException("개인 업무공간의 정보는 계정 설정에서 변경해 주세요.");
        if (!group.getLeader().getUserId().equals(userId)) {
            throw new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.FORBIDDEN, "그룹장만 기본정보를 변경할 수 있습니다.");
        }
    }

    /**
     * 紐⑤뱺 怨꾩젙? 濡쒓렇???꾩씠?붾? ?대쫫?쇰줈 ?ъ슜?섎뒗 ?ㅼ젣 1??洹몃９???섎굹 媛吏꾨떎.
     * 湲곗〈 ?ъ슜?먯쓽 group_id媛 ?녿뜕 諛⑸Ц吏??理쒖큹 濡쒓렇??洹몃９ 議고쉶 ???닿납?쇰줈 ?댁쟾?쒕떎.
     */
    @Transactional
    public WorkGroup ensurePersonalGroup(User user) {
        if (user == null || user.getUserId() == null) {
            throw new RuntimeException("사용자 정보가 없습니다.");
        }

        userRepository.findProfileForUpdate(user.getUserId()).orElseThrow();
        WorkGroup personalGroup = workGroupRepository
                .findFirstByLeaderAndPersonalTrue(user)
                .orElseGet(() -> {
                    WorkGroup created = new WorkGroup();
                    created.setName(user.getLoginId());
                    created.setLeader(user);
                    created.setPersonal(true);
                    created.setRegionSido(user.getWorkSido() == null ? "부산광역시" : user.getWorkSido());
                    return workGroupRepository.save(created);
                });

        if (!user.getLoginId().equals(personalGroup.getName())) {
            personalGroup.setName(user.getLoginId());
            personalGroup = workGroupRepository.save(personalGroup);
        }

        String personalSido = user.getWorkSido() == null || user.getWorkSido().isBlank() ? null : user.getWorkSido().trim();
        String personalDistrict = user.getWorkSigungu() == null ? "" : user.getWorkSigungu().trim();
        if (!java.util.Objects.equals(personalSido, personalGroup.getRegionSido())
                || !java.util.Objects.equals(personalDistrict, personalGroup.getRegionSigungu())) {
            personalGroup.setRegionSido(personalSido);
            personalGroup.setRegionSigungu(personalDistrict);
            personalGroup.setRegionAdmCode(null);
            personalGroup = workGroupRepository.save(personalGroup);
        }

        if (!groupMemberRepository.existsByGroupAndUser(personalGroup, user)) {
            GroupMember member = new GroupMember();
            member.setGroup(personalGroup);
            member.setUser(user);
            member.setRole(ROLE_MEMBER);
            groupMemberRepository.save(member);
        }

        migrateLegacyPersonalTasks(user, personalGroup);
        ensurePersonalAssignments(user, personalGroup);
        return personalGroup;
    }

    @Transactional
    public List<Map<String, Object>> getUserGroups(Long userId) {
        boolean teamAccess=subscriptionAccess==null || subscriptionAccess.status(userId).groupAccess();
        User user = getUser(userId);
        ensurePersonalGroup(user);

        List<GroupMember> memberships =
                groupMemberRepository.findByUserOrderByJoinedAtDesc(user);

        // ?덉쟾 ?곗씠?곕뒗 ?대떦 諛곗젙留??덇퀬 task.group_id媛 鍮꾩뼱 ?덉쓣 ???덈떎.
        // ?대떦 ????꾧뎄??洹몃９ 紐⑸줉??議고쉶?섎㈃ ?뚯쑀 洹몃９???먮룞 蹂듦뎄?쒕떎.
        memberships.forEach(member ->
                synchronizeAssignedTaskGroups(member.getGroup()));

        return memberships
                .stream()
                .filter(member -> teamAccess || member.getGroup().isPersonal())
                .sorted((left, right) -> Boolean.compare(
                        right.getGroup().isPersonal(),
                        left.getGroup().isPersonal()))
                .map(member -> groupSummary(member.getGroup(),
                        member.getGroup().getLeader().getUserId().equals(member.getUser().getUserId())
                                ? ROLE_LEADER : ROLE_MEMBER))
                .toList();
    }

    @Transactional
    public Map<String, Object> getGroupDetail(Long groupId, Long userId) {
        WorkGroup group = getGroup(groupId);
        GroupMember requester = requireMember(group, userId);
        synchronizeAssignedTaskGroups(group);

        Map<String, Object> result = groupSummary(group,
                group.getLeader().getUserId().equals(requester.getUser().getUserId())
                        ? ROLE_LEADER : ROLE_MEMBER);
        result.put("members", groupMemberRepository.findByGroupOrderByJoinedAtAsc(group)
                .stream()
                .map(this::memberMap)
                .toList());
        return result;
    }

    @Transactional
    public Map<String, Object> leaveGroup(Long groupId, Long userId, String password) {
        WorkGroup group = workGroupRepository.lockForJoin(groupId).orElseThrow(() ->
                new IllegalArgumentException("그룹을 찾을 수 없습니다."));
        if (group.isPersonal()) {
            throw new IllegalArgumentException("개인 업무공간에서는 탈퇴할 수 없습니다.");
        }
        GroupMember member = requireMember(group, userId);
        if (password == null || !(socialVerification != null && socialVerification.valid(userId, password)
                || member.getUser().isPasswordLoginEnabled() && passwordEncoder.matches(password, member.getUser().getPassword()))) {
            throw new IllegalArgumentException("비밀번호가 올바르지 않습니다.");
        }
        List<GroupMember> remaining = groupMemberRepository.findByGroupOrderByJoinedAtAsc(group)
                .stream()
                .filter(item -> !item.getUser().getUserId().equals(userId))
                .toList();
        if (remaining.isEmpty()) {
            throw new IllegalArgumentException("다른 팀원을 초대하고 나서 그룹을 탈퇴할 수 있습니다.");
        }

        User successor = remaining.get(0).getUser();
        if (group.getLeader().getUserId().equals(userId)) {
            group.setLeader(successor);
            remaining.get(0).setRole(ROLE_LEADER);
        }
        releaseMemberWork(group, member.getUser(), successor);
        groupMemberRepository.delete(member);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("message", "그룹에서 탈퇴했습니다.");
        result.put("groupId", groupId);
        return result;
    }

    @Transactional
    public Map<String, Object> removeMember(Long groupId, Long requesterId, Long memberUserId) {
        WorkGroup group = workGroupRepository.lockForJoin(groupId).orElseThrow(() ->
                new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.NOT_FOUND, "그룹을 찾을 수 없습니다."));
        if (group.isPersonal()) throw new IllegalArgumentException("개인 업무공간의 팀원을 제외할 수 없습니다.");
        User requester = getUser(requesterId);
        if (!group.getLeader().getUserId().equals(requesterId)
                || !groupMemberRepository.existsByGroupAndUser(group, requester)) {
            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.FORBIDDEN, "그룹장만 팀원을 제외할 수 있습니다.");
        }
        if (requesterId.equals(memberUserId)) throw new IllegalArgumentException("본인은 그룹 탈퇴 버튼을 이용해 주세요.");
        User targetUser = getUser(memberUserId);
        GroupMember target = groupMemberRepository.findByGroupAndUser(group, targetUser).orElseThrow(() ->
                new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.NOT_FOUND, "그룹에서 해당 팀원을 찾을 수 없습니다."));
        // Preserve task/report history and apply the same pending-request cleanup as leaving.
        releaseMemberWork(group, target.getUser(), requester);
        groupMemberRepository.delete(target);
        return Map.of("groupId", groupId, "removedUserId", memberUserId, "message", "팀원을 그룹에서 제외했습니다.");
    }

    @Transactional
    public void leaveAllGroupsForDeletedUser(User user) {
        for (GroupMember member : groupMemberRepository.findByUserOrderByJoinedAtDesc(user).stream()
                .sorted(java.util.Comparator.comparing(item -> item.getGroup().getGroupId())).toList()) {
            WorkGroup group = workGroupRepository.lockForJoin(member.getGroup().getGroupId()).orElseThrow();
            if (group.isPersonal()) {
                groupMemberRepository.delete(member);
                group.setName("탈퇴한 사용자의 업무공간");
                continue;
            }
            List<GroupMember> remaining = groupMemberRepository.findByGroupOrderByJoinedAtAsc(group)
                    .stream()
                    .filter(item -> !item.getUser().getUserId().equals(user.getUserId()))
                    .toList();
            User successor = remaining.isEmpty() ? null : remaining.get(0).getUser();
            if (group.getLeader().getUserId().equals(user.getUserId()) && successor != null) {
                group.setLeader(successor);
                remaining.get(0).setRole(ROLE_LEADER);
            }
            releaseMemberWork(group, user, successor);
            groupMemberRepository.delete(member);
        }
    }

    private void releaseMemberWork(WorkGroup group, User departing, User successor) {
        // Keep task and report ownership as history. Membership gates access;
        // leaving never assigns another person's work to an arbitrary teammate.
        for (TaskTransferRequest request : taskTransferRequestRepository
                .findByGroupAndSenderAndStatus(group, departing, INVITE_PENDING)) {
            request.setStatus("REJECTED");
            request.setRespondedAt(LocalDateTime.now(ZoneOffset.UTC));
        }
        for (TaskTransferRequest request : taskTransferRequestRepository
                .findByGroupAndRecipientAndStatus(group, departing, INVITE_PENDING)) {
            request.setStatus("REJECTED");
            request.setRespondedAt(LocalDateTime.now(ZoneOffset.UTC));
        }
        for (GroupInvitation invitation : groupInvitationRepository.findByGroupAndStatus(group, INVITE_PENDING)) {
            if (invitation.getInviter().getUserId().equals(departing.getUserId())) {
                invitation.setStatus(INVITE_REJECTED);
            }
        }
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> getMembers(Long groupId, Long requesterUserId) {
        WorkGroup group = getGroup(groupId);
        requireMember(group, requesterUserId);

        return groupMemberRepository.findByGroupOrderByJoinedAtAsc(group)
                .stream()
                .map(this::memberMap)
                .toList();
    }

    @Transactional
    public Map<String, Object> inviteMember(
            Long groupId,
            Long inviterUserId,
            String inviteeLoginId) {
        WorkGroup group = getGroup(groupId);
        User inviter = requireMember(group, inviterUserId).getUser();

        if (group.isPersonal()) {
            throw new RuntimeException("개인 그룹에는 팀원을 초대할 수 없습니다. 새 그룹을 만들어 주세요.");
        }

        if (inviteeLoginId == null || inviteeLoginId.trim().isEmpty()) {
            throw new RuntimeException("초대할 사용자의 아이디를 입력해 주세요.");
        }

        User invitee = userRepository.findByLoginId(inviteeLoginId.trim())
                .orElseThrow(() -> new RuntimeException("해당 사용자를 찾을 수 없습니다. 아이디를 확인해 주세요."));

        if (invitee.getUserId().equals(inviter.getUserId())) {
            throw new RuntimeException("자기 자신은 초대할 수 없습니다.");
        }

        if (groupMemberRepository.existsByGroupAndUser(group, invitee)) {
            throw new RuntimeException("이미 그룹에 가입한 사용자입니다.");
        }

        if (groupInvitationRepository.existsByGroupAndInviteeAndStatus(
                group,
                invitee,
                INVITE_PENDING)) {
            throw new RuntimeException("이미 초대를 보낸 사용자입니다. 상대방의 수락을 기다려 주세요.");
        }

        GroupInvitation invitation = new GroupInvitation();
        invitation.setGroup(group);
        invitation.setInviter(inviter);
        invitation.setInvitee(invitee);
        invitation.setStatus(INVITE_PENDING);

        GroupInvitation saved = groupInvitationRepository.save(invitation);
        Map<String, Object> result = invitationMap(saved);
        result.put("message", "珥덈?瑜?蹂대깉?듬땲??");
        return result;
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> getInvitations(Long userId, String status) {
        User invitee = getUser(userId);
        String normalizedStatus = normalizeInvitationStatus(status);

        return groupInvitationRepository
                .findByInviteeAndStatusOrderByCreatedAtDesc(invitee, normalizedStatus)
                .stream()
                .map(this::invitationMap)
                .toList();
    }

    @Transactional
    public Map<String, Object> acceptInvitation(Long invitationId, Long userId) {
        GroupInvitation invitation = lockedInvitation(invitationId);
        validateInvitationOwner(invitation, userId);

        WorkGroup group = invitation.getGroup();
        User invitee = invitation.getInvitee();

        if (INVITE_ACCEPTED.equals(invitation.getStatus()) && groupMemberRepository.existsByGroupAndUser(group, invitee)) {
            Map<String, Object> result = groupSummary(group, ROLE_MEMBER);
            result.put("invitationId", invitation.getInvitationId());
            return result;
        }
        requirePending(invitation);

        if (!groupMemberRepository.existsByGroupAndUser(group, invitee)) {
            GroupMember member = new GroupMember();
            member.setGroup(group);
            member.setUser(invitee);
            member.setRole(ROLE_MEMBER);
            groupMemberRepository.save(member);
        }

        invitation.setStatus(INVITE_ACCEPTED);
        groupInvitationRepository.save(invitation);

        Map<String, Object> result = groupSummary(group, ROLE_MEMBER);
        result.put("invitationId", invitation.getInvitationId());
        result.put("message", "그룹 초대를 수락했습니다.");
        return result;
    }

    @Transactional
    public Map<String, Object> rejectInvitation(Long invitationId, Long userId) {
        GroupInvitation invitation = lockedInvitation(invitationId);
        validateInvitationOwner(invitation, userId);
        if (INVITE_REJECTED.equals(invitation.getStatus())) return invitationMap(invitation);
        requirePending(invitation);

        invitation.setStatus(INVITE_REJECTED);
        groupInvitationRepository.save(invitation);

        Map<String, Object> result = invitationMap(invitation);
        result.put("message", "그룹 초대를 거절했습니다.");
        return result;
    }

    private GroupInvitation lockedInvitation(Long invitationId) {
        Long groupId = groupInvitationRepository.groupIdForInvitation(invitationId)
                .orElseThrow(() -> new IllegalArgumentException("초대를 찾을 수 없습니다."));
        workGroupRepository.lockForJoin(groupId).orElseThrow();
        return getInvitation(invitationId);
    }

    @Transactional
    public List<Map<String, Object>> getAssignments(Long groupId, Long requesterUserId) {
        WorkGroup group = getGroup(groupId);
        requireMember(group, requesterUserId);
        synchronizeAssignedTaskGroups(group);

        return locationAssignmentRepository.findByGroupOrderByAssignedAtDesc(group)
                .stream()
                .map(this::assignmentMap)
                .toList();
    }

    @Transactional
    public List<Map<String, Object>> getMyAssignments(Long groupId, Long userId) {
        WorkGroup group = getGroup(groupId);
        GroupMember member = requireMember(group, userId);
        synchronizeAssignedTaskGroups(group);

        return locationAssignmentRepository
                .findByGroupAndAssigneeOrderByAssignedAtDesc(group, member.getUser())
                .stream()
                .map(this::assignmentMap)
                .toList();
    }

    private User getUser(Long userId) {
        if (userId == null) {
            throw new RuntimeException("사용자 정보가 없습니다.");
        }

        User user = userRepository.findById(userId)
                .orElseThrow(() -> new RuntimeException("사용자를 찾을 수 없습니다."));
        if ("DELETED".equals(user.getRole())) {
            throw new IllegalArgumentException("탈퇴한 계정입니다.");
        }
        return user;
    }

    private WorkGroup getGroup(Long groupId) {
        if (groupId == null) {
            throw new RuntimeException("그룹 정보가 없습니다.");
        }

        return workGroupRepository.findById(groupId)
                .orElseThrow(() -> new RuntimeException("그룹을 찾을 수 없습니다."));
    }

    private GroupInvitation getInvitation(Long invitationId) {
        return groupInvitationRepository.findById(invitationId)
                .orElseThrow(() -> new RuntimeException("초대를 찾을 수 없습니다."));
    }

    private GroupMember requireMember(WorkGroup group, Long userId) {
        if(subscriptionAccess!=null) subscriptionAccess.requireWorkspace(userId,group);
        User user = getUser(userId);
        return groupMemberRepository.findByGroupAndUser(group, user)
                .orElseThrow(() -> new RuntimeException("그룹 구성원만 접근할 수 있습니다."));
    }

    private void validateInvitationOwner(GroupInvitation invitation, Long userId) {
        if (userId == null || !invitation.getInvitee().getUserId().equals(userId)) {
            throw new RuntimeException("본인에게 온 초대만 처리할 수 있습니다.");
        }
    }

    private void requirePending(GroupInvitation invitation) {
        if (!INVITE_PENDING.equals(invitation.getStatus())) {
            throw new RuntimeException("이미 처리된 초대입니다.");
        }
    }

    private String normalizeInvitationStatus(String status) {
        if (status == null || status.isBlank()) {
            return INVITE_PENDING;
        }

        String normalized = status.trim().toUpperCase();
        if (!List.of(INVITE_PENDING, INVITE_ACCEPTED, INVITE_REJECTED).contains(normalized)) {
            throw new RuntimeException("올바르지 않은 초대 상태입니다.");
        }
        return normalized;
    }

    private void migrateLegacyPersonalTasks(User user, WorkGroup personalGroup) {
        List<Task> legacyTasks = taskRepository
                .findByCreatedByAndGroupIsNullOrderByTaskIdDesc(user);

        for (Task task : legacyTasks) {
            List<LocationAssignment> existingAssignments =
                    locationAssignmentRepository.findByTaskOrderByAssignedAtAsc(task);

            // ?덉쟾 ? 諛곗젙???대? 議댁옱?섎㈃ 洹?? ?뚯쑀 諛⑸Ц吏濡?蹂듦뎄?쒕떎.
            if (!existingAssignments.isEmpty()) {
                task.setGroup(existingAssignments.get(0).getGroup());
                taskRepository.save(task);
                continue;
            }

            task.setGroup(personalGroup);
            taskRepository.save(task);
        }
    }

    private void ensurePersonalAssignments(User user, WorkGroup personalGroup) {
        for (Task task : taskRepository.findByGroupOrderByTaskIdDesc(personalGroup)) {
            LocationAssignment assignment = locationAssignmentRepository
                    .findByGroupAndTask(personalGroup, task)
                    .orElse(null);

            if (assignment != null
                    && assignment.getAssignee().getUserId().equals(user.getUserId())
                    && assignment.getAssignedBy().getUserId().equals(user.getUserId())) {
                continue;
            }

            if (assignment == null) {
                assignment = new LocationAssignment();
            }

            assignment.setGroup(personalGroup);
            assignment.setTask(task);
            assignment.setAssignee(user);
            assignment.setAssignedBy(user);
            locationAssignmentRepository.save(assignment);
        }
    }

    private void synchronizeAssignedTaskGroups(WorkGroup group) {
        for (LocationAssignment assignment :
                locationAssignmentRepository.findByGroupOrderByAssignedAtDesc(group)) {
            Task task = assignment.getTask();

            if (task.getGroup() == null) {
                task.setGroup(group);
                taskRepository.save(task);
            }
            if (task.getCurrentAssignee() != null
                    && !task.getCurrentAssignee().getUserId().equals(assignment.getAssignee().getUserId())) {
                assignment.setAssignee(task.getCurrentAssignee());
                locationAssignmentRepository.save(assignment);
            }
        }
    }

    private Map<String, Object> groupSummary(WorkGroup group, String role) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("groupId", group.getGroupId());
        map.put("groupName", group.getName());
        map.put("role", group.isPersonal() ? ROLE_MEMBER : role);
        map.put("personal", group.isPersonal());
        map.put("personalWorkspace", group.isPersonal());
        map.put("workspaceType", group.isPersonal() ? "PERSONAL" : "TEAM");
        map.put("regionSido", group.getRegionSido());
        map.put("regionSigungu", group.getRegionSigungu());
        map.put("regionAdmCode", group.getRegionAdmCode());
        map.put("memberCount", groupMemberRepository.countByGroup(group));
        map.put("createdAt", group.getCreatedAt());
        return map;
    }

    private Map<String, Object> memberMap(GroupMember member) {
        User user = member.getUser();
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("groupMemberId", member.getGroupMemberId());
        map.put("userId", user.getUserId());
        map.put("loginId", user.getLoginId());
        map.put("name", user.getName());
        map.put("workSido", user.getWorkSido());
        map.put("workSigungu", user.getWorkSigungu());
        map.put("role", member.getGroup().getLeader().getUserId().equals(user.getUserId())
                ? ROLE_LEADER : ROLE_MEMBER);
        map.put("joinedAt", member.getJoinedAt());
        return map;
    }

    private Map<String, Object> invitationMap(GroupInvitation invitation) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("invitationId", invitation.getInvitationId());
        map.put("status", invitation.getStatus());
        map.put("createdAt", invitation.getCreatedAt());
        map.put("groupId", invitation.getGroup().getGroupId());
        map.put("groupName", invitation.getGroup().getName());
        map.put("inviterUserId", invitation.getInviter().getUserId());
        map.put("inviterLoginId", invitation.getInviter().getLoginId());
        map.put("inviterName", invitation.getInviter().getName());
        map.put("inviteeUserId", invitation.getInvitee().getUserId());
        map.put("inviteeLoginId", invitation.getInvitee().getLoginId());
        map.put("inviteeName", invitation.getInvitee().getName());
        return map;
    }

    private Map<String, Object> assignmentMap(LocationAssignment assignment) {
        Task task = assignment.getTask();
        User assignee = assignment.getAssignee();
        User assignedBy = assignment.getAssignedBy();

        Map<String, Object> map = new LinkedHashMap<>();
        map.put("assignmentId", assignment.getAssignmentId());
        map.put("groupId", assignment.getGroup().getGroupId());
        map.put("groupName", assignment.getGroup().getName());
        map.put("personalWorkspace", assignment.getGroup().isPersonal());
        map.put("workspaceType", assignment.getGroup().isPersonal() ? "PERSONAL" : "TEAM");
        map.put("taskId", task.getTaskId());
        map.put("locationId", task.getTaskId());
        map.put("id", task.getTaskId());
        map.put("detailAddress", task.getDetailAddress());
        map.put("roadAddress", task.getRoadAddress());
        map.put("taskCategory", task.getTaskCategory());
        map.put("task", task.getTaskCategory());
        map.put("status", task.getTaskStatus());
        map.put("priority", task.getPriority());
        map.put("createdAt", task.getCreatedAt());
        map.put("created_at", task.getCreatedAt());
        map.put("workDate", task.getWorkDate());
        map.put("work_date", task.getWorkDate());
        map.put("scheduledDate", task.getScheduledDate());
        map.put("scheduled_date", task.getScheduledDate());
        map.put("adminDong", task.getAdminDong());
        map.put("sido", task.getSido());
        map.put("sigungu", task.getSigungu());
        map.put("lat", task.getLat());
        map.put("lng", task.getLng());
        map.put("assigneeUserId", assignee.getUserId());
        map.put("assigneeLoginId", assignee.getLoginId());
        map.put("assigneeName", assignee.getName());
        map.put("assignedByUserId", assignedBy.getUserId());
        map.put("assignedByLoginId", assignedBy.getLoginId());
        map.put("assignedByName", assignedBy.getName());
        map.put("assignedAt", assignment.getAssignedAt());
        return map;
    }
}
