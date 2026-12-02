package com.fieldwork.repository;

import com.fieldwork.entity.Task;
import com.fieldwork.entity.User;
import com.fieldwork.entity.WorkGroup;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import jakarta.persistence.LockModeType;
import org.springframework.data.repository.query.Param;

import java.util.Optional;

import java.util.List;
import java.util.Collection;

public interface TaskRepository extends JpaRepository<Task, Long> {
    @Query(value = """
            select count(*) from task t
            where coalesce(t.scheduled_date, t.work_date) = :day
              and (t.group_id is null or exists
                (select 1 from group_members m where m.group_id = t.group_id and m.user_id = :userId))
              and coalesce(t.current_assignee_user_id,
                (select a.assignee_id from task_assignments a join work_groups g on g.group_id = a.group_id
                 where a.task_id = t.task_id order by g.is_personal asc, a.assigned_at desc, a.assignment_id desc
                 fetch first 1 row only), t.created_by_user_id) = :userId
            """, nativeQuery = true)
    long countPlannedForDay(@Param("userId") Long userId, @Param("day") java.time.LocalDate day);
    Optional<Task> findByCreatedBy_UserIdAndCreationRequestKey(Long userId, String key);
    List<Task> findByProjectPlaceId(Long placeId);
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select task from Task task where task.taskId = :taskId")
    Optional<Task> findByIdForUpdate(@Param("taskId") Long taskId);
    List<Task> findByCreatedByAndGroupIsNullOrderByTaskIdDesc(User createdBy);

    List<Task> findByGroupOrderByTaskIdDesc(WorkGroup group);

    List<Task> findByCreatedByIsNullAndGroupIsNullOrderByTaskIdDesc();

    List<Task> findByCurrentAssigneeOrderByTaskIdDesc(User currentAssignee);

    List<Task> findByCurrentAssignee_UserIdInOrderByTaskIdDesc(Collection<Long> userIds);

    List<Task> findByCurrentAssigneeIsNullOrderByTaskIdDesc();
}
