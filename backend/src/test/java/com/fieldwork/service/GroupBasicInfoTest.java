package com.fieldwork.service;

import com.fieldwork.entity.*;
import com.fieldwork.repository.*;
import java.util.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class GroupBasicInfoTest {
    WorkGroupRepository groups = mock(WorkGroupRepository.class);
    GroupMemberRepository members = mock(GroupMemberRepository.class);
    UserRepository users = mock(UserRepository.class);
    GroupService service = new GroupService(groups, members, mock(GroupInvitationRepository.class),
            mock(LocationAssignmentRepository.class), users, mock(TaskRepository.class),
            mock(TaskTransferRequestRepository.class), mock(PushNotificationService.class), mock(PasswordEncoder.class));
    WorkGroup group = new WorkGroup();
    User leader = new User(), member = new User();

    @BeforeEach void setup() {
        leader.setUserId(1L); member.setUserId(2L); group.setGroupId(7L); group.setLeader(leader);
        group.setName("원래 그룹"); group.setRegionSido("부산광역시"); group.setRegionSigungu("사하구");
        when(groups.findById(7L)).thenReturn(Optional.of(group));
        when(users.findById(1L)).thenReturn(Optional.of(leader)); when(users.findById(2L)).thenReturn(Optional.of(member));
        when(members.findByGroupAndUser(eq(group), any())).thenReturn(Optional.of(new GroupMember()));
        when(groups.save(group)).thenReturn(group);
    }
    @Test void leaderUpdatesNameAndRegionTogetherPreservingIdentity() {
        var result = service.updateGroupBasics(7L, 1L, "  새 현장팀  ", "부산광역시", "남구", "21070");
        assertEquals(7L, result.get("groupId")); assertEquals("새 현장팀", result.get("groupName"));
        assertEquals("남구", group.getRegionSigungu()); assertEquals("21070", group.getRegionAdmCode());
        assertSame(leader, group.getLeader());
    }
    @Test void invalidNameOrRegionDoesNotPartiallyUpdate() {
        for (String name : List.of(" ", "가".repeat(101))) assertThrows(IllegalArgumentException.class,
                () -> service.updateGroupBasics(7L, 1L, name, "부산광역시", "남구", "21070"));
        assertThrows(IllegalArgumentException.class, () -> service.updateGroupBasics(7L, 1L, "변경", "부산광역시", "없는구", ""));
        assertEquals("원래 그룹", group.getName()); assertEquals("사하구", group.getRegionSigungu());
        verify(groups, never()).save(any());
    }
    @Test void ordinaryMemberCannotUseEitherUpdateEndpoint() {
        var denied = assertThrows(ResponseStatusException.class, () -> service.updateGroupBasics(7L, 2L, "변경", "부산광역시", "남구", ""));
        assertEquals(403, denied.getStatusCode().value());
        assertThrows(ResponseStatusException.class, () -> service.updateGroupRegion(7L, 2L, "부산광역시", "남구", ""));
        verify(groups, never()).save(any());
    }
    @Test void departedLeaderAndPersonalWorkspaceCannotBeEdited() {
        when(members.findByGroupAndUser(group, leader)).thenReturn(Optional.empty());
        assertThrows(RuntimeException.class, () -> service.updateGroupBasics(7L, 1L, "변경", "", "", ""));
        when(members.findByGroupAndUser(group, leader)).thenReturn(Optional.of(new GroupMember())); group.setPersonal(true);
        assertThrows(IllegalArgumentException.class, () -> service.updateGroupBasics(7L, 1L, "변경", "", "", ""));
        verify(groups, never()).save(any());
    }
    @Test void nameCanBeChangedWithoutAnActivityRegion() {
        service.updateGroupBasics(7L, 1L, "이름만 변경", "", "", "21070");
        assertEquals("이름만 변경", group.getName()); assertEquals("", group.getRegionAdmCode());
    }
}
