package com.fieldwork.entity;
import jakarta.persistence.*;
@Entity @Table(name="trial_usage")
public class TrialUsage {
    @Id @Column(name="user_id") private Long userId;
    @Column(name="visits_used",nullable=false) private int visitsUsed;
    @Column(name="reports_used",nullable=false) private int reportsUsed;
}
