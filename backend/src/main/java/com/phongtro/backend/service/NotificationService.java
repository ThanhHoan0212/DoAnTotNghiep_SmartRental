package com.phongtro.backend.service;

import com.phongtro.backend.common.PageResponse;
import com.phongtro.backend.dto.notification.NotificationDtos.*;
import com.phongtro.backend.entity.Notification;
import com.phongtro.backend.entity.NotificationType;

import java.util.List;
import java.util.UUID;

public interface NotificationService {

    Notification sendNotification(SendNotificationCommand command);

    PageResponse<NotificationResponse> getMyNotifications(int page, int size, NotificationType type, Boolean unreadOnly, String email);

    UnreadCountResponse getUnreadCount(String email);

    NavBadgesResponse getNavBadges(String email);

    NotificationResponse markAsRead(UUID id, String email);

    void markAllAsRead(String email);

    void markTypeAsRead(NotificationType type, String email);

    void deleteNotification(UUID id, String email);

    void deleteAllRead(String email);

    NotificationPreferenceResponse getPreferences(String email);

    NotificationPreferenceResponse updatePreferences(UpdateNotificationPreferenceRequest request, String email);

    int broadcast(BroadcastNotificationRequest request, String email);

    List<NotificationChannelLogResponse> getChannelLogs(UUID notificationId, String email);
}
