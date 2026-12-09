package com.fieldwork.entity;
import jakarta.persistence.*;
@Entity @Table(name="play_receipts")
public class PlayReceipt {
    @Id @Column(name="token_hash",length=64) private String tokenHash;
    @Column(name="user_id",nullable=false) private Long userId;
    @Column(name="purchase_token",length=4096,nullable=false) private String purchaseToken;
    @Column(name="verified_at",nullable=false) private java.time.Instant verifiedAt;
    @Column(name="expires_at",nullable=false) private java.time.Instant expiresAt;
    @Column(nullable=false) private boolean active;
    @Column(nullable=false) private String state;
}
