package com.phongtro.backend.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "notification_preferences")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class NotificationPreference {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false, unique = true)
    private User user;

    @Column(name = "in_app_enabled", nullable = false)
    @Builder.Default
    private boolean inAppEnabled = true;

    @Column(name = "email_enabled", nullable = false)
    @Builder.Default
    private boolean emailEnabled = true;

    @Column(name = "sms_enabled", nullable = false)
    @Builder.Default
    private boolean smsEnabled = true;

    @Column(name = "invoice_notifications", nullable = false)
    @Builder.Default
    private boolean invoiceNotifications = true;

    @Column(name = "contract_notifications", nullable = false)
    @Builder.Default
    private boolean contractNotifications = true;

    @Column(name = "payment_notifications", nullable = false)
    @Builder.Default
    private boolean paymentNotifications = true;

    @Column(name = "dispute_notifications", nullable = false)
    @Builder.Default
    private boolean disputeNotifications = true;

    @Column(name = "chat_notifications", nullable = false)
    @Builder.Default
    private boolean chatNotifications = true;

    @Column(name = "system_notifications", nullable = false)
    @Builder.Default
    private boolean systemNotifications = true;

    @Column(name = "updated_at")
    @Builder.Default
    private Instant updatedAt = Instant.now();

    @PrePersist
    @PreUpdate
    protected void onUpdate() {
        updatedAt = Instant.now();
    }
}
