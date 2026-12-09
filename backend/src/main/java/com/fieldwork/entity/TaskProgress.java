package com.fieldwork.entity;

import jakarta.persistence.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

@Entity
@Table(name = "task_progress", uniqueConstraints = @UniqueConstraint(name="uk_progress_creation_request",columnNames={"task_id","creation_request_key"}))
public class TaskProgress {
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name="work_stage_dates",columnDefinition="jsonb")
    private Map<String,String> workStageDates;
    public Map<String,String> getWorkStageDates() { return workStageDates; }
    public void setWorkStageDates(Map<String,String> dates) { workStageDates=dates; }
    @Column(name="creation_request_key", length=80) private String creationRequestKey;
    @Column(name="creation_request_hash", length=64) private String creationRequestHash;
    public String getCreationRequestHash() { return creationRequestHash; }
    public void setCreationRequestKey(String key) { creationRequestKey=key; }
    public void setCreationRequestHash(String hash) { creationRequestHash=hash; }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "progress_id")
    private Long progressId;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "task_id", nullable = false)
    private Task task;

    private Double latitude;
    private Double longitude;

    @Column(name = "location_address")
    private String locationAddress;

    @Column(name = "performed_by_user_id")
    private Long performedByUserId;

    @Column(name = "location_map_image")
    private String locationMapImage;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "field_photos", columnDefinition = "jsonb")
    private List<Map<String, Object>> fieldPhotos;

    @Column(name = "main_comment", columnDefinition = "TEXT")
    private String mainComment;

    @Column(name = "field_memo", columnDefinition = "TEXT")
    private String fieldMemo;

    @Column(name = "progress_status")
    private String progressStatus;

    @Column(name = "report_name", length = 120)
    private String reportName;

    @Column(name = "completed_at")
    private LocalDateTime completedAt;

    public String getReportName() { return reportName; }
    public void setReportName(String value) { reportName = value; }
    public LocalDateTime getCompletedAt() { return completedAt; }
    public void setCompletedAt(LocalDateTime value) { completedAt = value; }


    @Column(name = "report_file_path", columnDefinition = "TEXT")
    private String reportFilePath;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    public Long getProgressId() { return progressId; }

    public Task getTask() { return task; }
    public void setTask(Task task) { this.task = task; }

    public Double getLatitude() { return latitude; }
    public void setLatitude(Double latitude) { this.latitude = latitude; }

    public Double getLongitude() { return longitude; }
    public void setLongitude(Double longitude) { this.longitude = longitude; }
    public String getLocationAddress() { return locationAddress; }
    public void setLocationAddress(String locationAddress) { this.locationAddress = locationAddress; }
    public Long getPerformedByUserId() { return performedByUserId; }
    public void setPerformedByUserId(Long performedByUserId) { this.performedByUserId = performedByUserId; }

    public String getLocationMapImage() { return locationMapImage; }
    public void setLocationMapImage(String locationMapImage) { this.locationMapImage = locationMapImage; }

    public List<Map<String, Object>> getFieldPhotos() { return fieldPhotos; }
    public void setFieldPhotos(List<Map<String, Object>> fieldPhotos) { this.fieldPhotos = fieldPhotos; }

    public String getMainComment() { return mainComment; }
    public void setMainComment(String mainComment) { this.mainComment = mainComment; }

    public String getFieldMemo() { return fieldMemo; }
    public void setFieldMemo(String fieldMemo) { this.fieldMemo = fieldMemo; }

    public String getProgressStatus() { return progressStatus; }
    public void setProgressStatus(String progressStatus) { this.progressStatus = progressStatus; }


    public String getReportFilePath() { return reportFilePath; }
    public void setReportFilePath(String reportFilePath) { this.reportFilePath = reportFilePath; }

    public LocalDateTime getCreatedAt() { return createdAt; }
}
