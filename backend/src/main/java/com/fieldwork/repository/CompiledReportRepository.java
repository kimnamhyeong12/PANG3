package com.fieldwork.repository;

import com.fieldwork.entity.CompiledReport;
import com.fieldwork.entity.Project;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface CompiledReportRepository extends JpaRepository<CompiledReport, Long> {
    List<CompiledReport> findByStatus(String status);
    @Query("select r from CompiledReport r where r.status = 'FINAL' and r.project.group in "
            + "(select m.group from GroupMember m where m.user.userId = :userId)")
    List<CompiledReport> findReadableFinalSnapshots(@Param("userId") Long userId);
    void deleteByProject(Project project);

    List<CompiledReport> findByProjectOrderByReportIdDesc(Project project);

    List<CompiledReport> findByProjectAndStatusOrderByReportIdDesc(Project project, String status);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from CompiledReport r where r.reportId = :id")
    Optional<CompiledReport> findLocked(@Param("id") Long id);

    List<CompiledReport> findByRootReportIdOrderByVersionDesc(Long rootReportId);
}
