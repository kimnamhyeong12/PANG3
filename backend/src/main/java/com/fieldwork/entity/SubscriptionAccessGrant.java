package com.fieldwork.entity;
import jakarta.persistence.*;
@Entity @Table(name="subscription_access_grants")
public class SubscriptionAccessGrant {
    @Id @Column(name="user_id") private Long userId;
    @Column(name="expires_at",nullable=false) private java.time.Instant expiresAt;
    @Column(nullable=false) private String reason;
}
