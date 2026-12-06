package com.phongtro.backend.controller;

import com.phongtro.backend.common.ApiResponse;
import com.phongtro.backend.common.PageResponse;
import com.phongtro.backend.dto.notification.NotificationDtos.*;
import com.phongtro.backend.entity.NotificationType;
import com.phongtro.backend.service.NotificationService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/notifications")
@RequiredArgsConstructor
@Tag(name = "Notification Center", description = "Trung tâm thông báo đa kênh (Web, Email, SMS)")
public class NotificationController {

    private final NotificationService notificationService;

    @Operation(summary = "Lấy danh sách thông báo của tôi (có phân trang và lọc)")
    @GetMapping
    public ResponseEntity<ApiResponse<PageResponse<NotificationResponse>>> getMyNotifications(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "15") int size,
            @RequestParam(required = false) NotificationType type,
            @RequestParam(required = false) Boolean unreadOnly,
            Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success(
                notificationService.getMyNotifications(page, size, type, unreadOnly, auth.getName())
        ));
    }

    @Operation(summary = "Lấy số lượng thông báo chưa đọc")
    @GetMapping("/unread-count")
    public ResponseEntity<ApiResponse<UnreadCountResponse>> getUnreadCount(Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success(
                notificationService.getUnreadCount(auth.getName())
        ));
    }

    @Operation(summary = "Lấy số lượng huy hiệu điều hướng (tin nhắn chưa đọc, hợp đồng mới, hóa đơn mới)")
    @GetMapping("/nav-badges")
    public ResponseEntity<ApiResponse<NavBadgesResponse>> getNavBadges(Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success(
                notificationService.getNavBadges(auth.getName())
        ));
    }

    @Operation(summary = "Đánh dấu 1 thông báo là đã đọc")
    @PutMapping("/{id}/read")
    public ResponseEntity<ApiResponse<NotificationResponse>> markAsRead(
            @PathVariable UUID id,
            Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success(
                notificationService.markAsRead(id, auth.getName())
        ));
    }

    @Operation(summary = "Đánh dấu tất cả thông báo là đã đọc")
    @PutMapping("/read-all")
    public ResponseEntity<ApiResponse<String>> markAllAsRead(Authentication auth) {
        notificationService.markAllAsRead(auth.getName());
        return ResponseEntity.ok(ApiResponse.success("Đã đánh dấu tất cả thông báo là đã đọc."));
    }

    @Operation(summary = "Đánh dấu tất cả thông báo thuộc một loại là đã đọc (CHAT, CONTRACT, INVOICE,...)")
    @PatchMapping("/read-by-type")
    public ResponseEntity<ApiResponse<String>> markTypeAsRead(
            @RequestParam NotificationType type,
            Authentication auth) {
        notificationService.markTypeAsRead(type, auth.getName());
        return ResponseEntity.ok(ApiResponse.success("Đã đánh dấu đã đọc tất cả thông báo loại " + type));
    }

    @Operation(summary = "Xóa một thông báo")
    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<String>> deleteNotification(
            @PathVariable UUID id,
            Authentication auth) {
        notificationService.deleteNotification(id, auth.getName());
        return ResponseEntity.ok(ApiResponse.success("Đã xóa thông báo thành công."));
    }

    @Operation(summary = "Xóa tất cả thông báo đã đọc")
    @DeleteMapping("/read")
    public ResponseEntity<ApiResponse<String>> deleteAllRead(Authentication auth) {
        notificationService.deleteAllRead(auth.getName());
        return ResponseEntity.ok(ApiResponse.success("Đã xóa tất cả thông báo đã đọc."));
    }

    @Operation(summary = "Lấy cài đặt nhận thông báo đa kênh của tôi")
    @GetMapping("/preferences")
    public ResponseEntity<ApiResponse<NotificationPreferenceResponse>> getPreferences(Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success(
                notificationService.getPreferences(auth.getName())
        ));
    }

    @Operation(summary = "Cập nhật cài đặt nhận thông báo đa kênh")
    @PutMapping("/preferences")
    public ResponseEntity<ApiResponse<NotificationPreferenceResponse>> updatePreferences(
            @Valid @RequestBody UpdateNotificationPreferenceRequest request,
            Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success(
                notificationService.updatePreferences(request, auth.getName())
        ));
    }

    @Operation(summary = "Xem nhật ký phát qua các kênh (Web, Email, SMS) của 1 thông báo")
    @GetMapping("/{id}/channel-logs")
    public ResponseEntity<ApiResponse<List<NotificationChannelLogResponse>>> getChannelLogs(
            @PathVariable UUID id,
            Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success(
                notificationService.getChannelLogs(id, auth.getName())
        ));
    }

    @Operation(summary = "Quản trị viên phát sóng thông báo toàn hệ thống hoặc theo nhóm đối tượng")
    @PostMapping("/admin/broadcast")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Integer>> broadcastNotification(
            @Valid @RequestBody BroadcastNotificationRequest request,
            Authentication auth) {
        int count = notificationService.broadcast(request, auth.getName());
        return ResponseEntity.ok(ApiResponse.success(count));
    }
}
