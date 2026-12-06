package com.phongtro.backend.dto.notification;

import com.phongtro.backend.entity.ChannelDeliveryStatus;
import com.phongtro.backend.entity.NotificationChannel;
import com.phongtro.backend.entity.NotificationPriority;
import com.phongtro.backend.entity.NotificationType;
import jakarta.validation.constraints.NotBlank;
import lombok.Builder;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public class NotificationDtos {

    @Builder
    public record NotificationResponse(
            UUID id,
            String title,
            String content,
            NotificationType type,
            String typeDisplayName,
            String targetType,
            String targetId,
            String actionUrl,
            NotificationPriority priority,
            String priorityDisplayName,
            boolean isRead,
            Instant readAt,
            String channelsSent,
            List<String> channelsSentList,
            Instant createdAt,
            String senderName,
            UUID senderId
    ) {}

    @Builder
    public record NotificationPreferenceResponse(
            boolean inAppEnabled,
            boolean emailEnabled,
            boolean smsEnabled,
            boolean invoiceNotifications,
            boolean contractNotifications,
            boolean paymentNotifications,
            boolean disputeNotifications,
            boolean chatNotifications,
            boolean systemNotifications,
            Instant updatedAt
    ) {}

    public record UpdateNotificationPreferenceRequest(
            Boolean inAppEnabled,
            Boolean emailEnabled,
            Boolean smsEnabled,
            Boolean invoiceNotifications,
            Boolean contractNotifications,
            Boolean paymentNotifications,
            Boolean disputeNotifications,
            Boolean chatNotifications,
            Boolean systemNotifications
    ) {}

    public record BroadcastNotificationRequest(
            @NotBlank(message = "Tiêu đề không được để trống")
            String title,

            @NotBlank(message = "Nội dung thông báo không được để trống")
            String content,

            NotificationType type,

            NotificationPriority priority,

            String actionUrl,

            String targetAudience, // "ALL", "LANDLORDS", "TENANTS"

            Boolean sendInApp,
            Boolean sendEmail,
            Boolean sendSms
    ) {}

    @Builder
    public record NotificationChannelLogResponse(
            UUID id,
            NotificationChannel channel,
            String channelDisplayName,
            String recipientAddress,
            ChannelDeliveryStatus status,
            String statusDisplayName,
            String payloadPreview,
            String errorMessage,
            Instant sentAt
    ) {}

    @Builder
    public record SendNotificationCommand(
            UUID recipientId,
            UUID senderId,
            String title,
            String content,
            NotificationType type,
            String targetType,
            String targetId,
            String actionUrl,
            NotificationPriority priority,
            Boolean forceEmail,
            Boolean forceSms
    ) {}

    public record UnreadCountResponse(
            long unreadCount
    ) {}

    @Builder
    public record NavBadgesResponse(
            long unreadChatCount,
            long newContractsCount,
            long newInvoicesCount,
            long totalUnreadCount
    ) {}
}
