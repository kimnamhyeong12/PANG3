package com.fieldwork.service;

import com.fieldwork.entity.*;
import com.fieldwork.repository.*;
import java.net.http.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.context.request.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ReviewFixUnitTest {
    @Test void invalidStatusAndWorkingTaskDeletionHaveClientErrorResponses() throws Exception {
        User owner = new User(); owner.setUserId(1L); owner.setRole("USER");
        Task task = new Task(); task.setTaskId(11L); task.setCurrentAssignee(owner); task.setTaskStatus("working");
        var rows = mock(TaskRepository.class);
        when(rows.findById(11L)).thenReturn(Optional.of(task)); when(rows.findByIdForUpdate(11L)).thenReturn(Optional.of(task));
        TaskService tasks = new TaskService(rows, null, null, null, null, null, null, null, null, null, null);
        var mvc = org.springframework.test.web.servlet.setup.MockMvcBuilders.standaloneSetup(new com.fieldwork.controller.LocationController(tasks))
                .setControllerAdvice(new com.fieldwork.controller.LocationExceptionHandler(), new com.fieldwork.controller.SecurityExceptionHandler(), new com.fieldwork.controller.UnexpectedExceptionHandler()).build();
        org.springframework.security.core.context.SecurityContextHolder.getContext().setAuthentication(
                new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(1L, null, List.of()));
        try {
            mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch("/api/locations/11/status")
                    .contentType(org.springframework.http.MediaType.APPLICATION_JSON).content("{\"status\":\"invalid\"}"))
                    .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isBadRequest());
            mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete("/api/locations/11"))
                    .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isConflict());
            verify(rows, never()).delete(any());
        } finally { org.springframework.security.core.context.SecurityContextHolder.clearContext(); }
    }
    @Test void photoReaderChecksMembershipWithoutLoadingTheGroupTaskList() {
        User user = new User(); user.setUserId(1L); user.setRole("USER");
        WorkGroup group = new WorkGroup(); group.setGroupId(7L);
        Task task = new Task(); task.setTaskId(11L); task.setGroup(group);
        var taskRows = mock(TaskRepository.class); var users = mock(UserRepository.class);
        var members = mock(GroupMemberRepository.class);
        when(users.findById(1L)).thenReturn(Optional.of(user));
        when(members.existsByGroupAndUser(group, user)).thenReturn(true);
        TaskService tasks = new TaskService(taskRows, mock(TaskProgressRepository.class), mock(LocationAssignmentRepository.class),
                users, mock(WorkGroupRepository.class), members, null, null, mock(ProjectRepository.class), mock(ProjectTaskRepository.class), mock(ProjectPlaceRepository.class));
        new TaskProgressService(null, tasks, null, null, mock(org.springframework.transaction.PlatformTransactionManager.class)).validateReader(task, 1L);
        verify(members, times(1)).existsByGroupAndUser(group, user);
        verifyNoInteractions(taskRows);
        when(members.existsByGroupAndUser(group, user)).thenReturn(false);
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> tasks.requireReader(task, 1L));
    }

    @Test @SuppressWarnings("unchecked")
    void regionEnrichmentIsBoundedWithinOneRequestWithoutCallingARealProvider() throws Exception {
        var service = new AdminDongService("synthetic-not-a-key", "");
        var client = mock(HttpClient.class); var response = mock(HttpResponse.class);
        when(response.statusCode()).thenReturn(200);
        when(response.body()).thenReturn("{\"documents\":[{\"region_type\":\"H\",\"region_1depth_name\":\"부산광역시\",\"region_2depth_name\":\"사하구\",\"region_3depth_name\":\"하단동\"}]}");
        when(client.send(any(), any(HttpResponse.BodyHandler.class))).thenReturn(response);
        ReflectionTestUtils.setField(service, "http", client);
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(new MockHttpServletRequest()));
        try {
            for (int i = 0; i < 12; i++) service.byCoord(35 + i * .001, 129);
            verify(client, times(8)).send(any(), any(HttpResponse.BodyHandler.class));
            assertNull(service.byCoord(36, 129));
        } finally { RequestContextHolder.resetRequestAttributes(); }
    }
}
