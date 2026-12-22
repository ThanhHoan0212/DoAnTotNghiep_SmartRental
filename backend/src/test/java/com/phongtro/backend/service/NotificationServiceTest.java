package com.phongtro.backend.service;

import com.phongtro.backend.common.PageResponse;
import com.phongtro.backend.dto.notification.NotificationDtos.*;
import com.phongtro.backend.entity.*;
import com.phongtro.backend.repository.NotificationChannelLogRepository;
import com.phongtro.backend.repository.NotificationPreferenceRepository;
import com.phongtro.backend.repository.NotificationRepository;
import com.phongtro.backend.repository.UserRepository;
import com.phongtro.backend.service.impl.NotificationServiceImpl;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class NotificationServiceTest {

    @Mock
    private NotificationRepository notificationRepository;

    @Mock
    private NotificationPreferenceRepository preferenceRepository;

    @Mock
    private NotificationChannelLogRepository channelLogRepository;

    @Mock
    private UserRepository userRepository;

    @Mock
    private ApplicationEventPublisher events;

    @InjectMocks
    private NotificationServiceImpl notificationService;

    private User recipient;
    private User admin;

    @BeforeEach
    void setUp() {
        recipient = User.builder()
                .id(UUID.randomUUID())
                .email("tenant@smartrental.vn")
                .fullName("Trần Thị Khách Thuê")
                .phone("0987654321")
                .role(Role.TENANT)
                .build();

        admin = User.builder()
                .id(UUID.randomUUID())
                .email("admin@smartrental.vn")
                .fullName("Quản Trị Viên")
                .role(Role.ADMIN)
                .build();
    }

    @Test
    @DisplayName("Gửi thông báo thành công qua 3 kênh (IN_APP, EMAIL, SMS)")
    void testSendNotification_AllChannelsSuccess() {
        when(userRepository.findById(recipient.getId())).thenReturn(Optional.of(recipient));
        when(preferenceRepository.findByUserId(recipient.getId())).thenReturn(Optional.of(
                NotificationPreference.builder()
                        .user(recipient)
                        .inAppEnabled(true)
                        .emailEnabled(true)
                        .smsEnabled(true)
                        .invoiceNotifications(true)
                        .build()
        ));

        when(notificationRepository.save(any(Notification.class))).thenAnswer(invocation -> {
            Notification n = invocation.getArgument(0);
            if (n.getId() == null) n.setId(UUID.randomUUID());
            return n;
        });

        SendNotificationCommand cmd = SendNotificationCommand.builder()
                .recipientId(recipient.getId())
                .title("Hóa đơn tiền trọ mới Kỳ 11/2026")
                .content("Vui lòng thanh toán số tiền 3.500.000 VNĐ trước ngày 05/12/2026.")
                .type(NotificationType.INVOICE)
                .targetType("INVOICE")
                .targetId("inv-123")
                .actionUrl("/invoices")
                .priority(NotificationPriority.HIGH)
                .build();

        Notification result = notificationService.sendNotification(cmd);

        assertNotNull(result);
        assertEquals("Hóa đơn tiền trọ mới Kỳ 11/2026", result.getTitle());
        assertTrue(result.getChannelsSent().contains("IN_APP"));
        assertTrue(result.getChannelsSent().contains("EMAIL"));
        assertTrue(result.getChannelsSent().contains("SMS"));

        // Xác nhận đã lưu log cho 3 kênh
        verify(channelLogRepository, times(3)).save(any(NotificationChannelLog.class));
        verify(events).publishEvent(new NotificationStream.Changed(recipient.getId()));
    }

    @Test
    @DisplayName("Bỏ qua thông báo khi người dùng tắt loại thông báo trong cài đặt")
    void testSendNotification_DisabledType_ReturnsNull() {
        when(userRepository.findById(recipient.getId())).thenReturn(Optional.of(recipient));
        when(preferenceRepository.findByUserId(recipient.getId())).thenReturn(Optional.of(
                NotificationPreference.builder()
                        .user(recipient)
                        .inAppEnabled(true)
                        .invoiceNotifications(false) // Người dùng tắt hóa đơn
                        .build()
        ));

        SendNotificationCommand cmd = SendNotificationCommand.builder()
                .recipientId(recipient.getId())
                .title("Hóa đơn mới")
                .content("Nội dung")
                .type(NotificationType.INVOICE)
                .build();

        Notification result = notificationService.sendNotification(cmd);

        assertNull(result);
        verify(notificationRepository, never()).save(any(Notification.class));
        verifyNoInteractions(events);
    }

    @Test
    void disabledInAppKeepsDeliveryLogsWithoutSignallingTheInbox() {
        when(userRepository.findById(recipient.getId())).thenReturn(Optional.of(recipient));
        when(preferenceRepository.findByUserId(recipient.getId())).thenReturn(Optional.of(
                NotificationPreference.builder().user(recipient).inAppEnabled(false).smsEnabled(false).build()));
        when(notificationRepository.save(any(Notification.class))).thenAnswer(i -> i.getArgument(0));

        var saved = notificationService.sendNotification(SendNotificationCommand.builder()
                .recipientId(recipient.getId()).type(NotificationType.SYSTEM).title("Tin").content("Mới").build());

        assertEquals("EMAIL", saved.getChannelsSent());
        verifyNoInteractions(events);
    }

    @Test
    void bulkReadAndDeleteSignalOnlyWhenSomethingChanged() {
        when(userRepository.findByEmail(recipient.getEmail())).thenReturn(Optional.of(recipient));
        when(notificationRepository.markAllAsReadByRecipientId(recipient.getId())).thenReturn(2, 0);
        when(notificationRepository.deleteAllReadByRecipientId(recipient.getId())).thenReturn(2, 0);
        for (int i = 0; i < 2; i++) {
            notificationService.markAllAsRead(recipient.getEmail());
            notificationService.deleteAllRead(recipient.getEmail());
        }
        verify(events, times(2)).publishEvent(new NotificationStream.Changed(recipient.getId()));
    }

    @Test
    @DisplayName("Lấy số lượng thông báo chưa đọc")
    void testGetUnreadCount() {
        when(userRepository.findByEmail(recipient.getEmail())).thenReturn(Optional.of(recipient));
        when(notificationRepository.countByRecipientIdAndIsReadFalse(recipient.getId())).thenReturn(5L);

        UnreadCountResponse resp = notificationService.getUnreadCount(recipient.getEmail());

        assertNotNull(resp);
        assertEquals(5L, resp.unreadCount());
    }

    @Test
    @DisplayName("Đánh dấu 1 thông báo là đã đọc thành công")
    void testMarkAsRead_Success() {
        Notification notif = Notification.builder()
                .id(UUID.randomUUID())
                .recipient(recipient)
                .title("Tin tức hệ thống")
                .content("Chào mừng bạn")
                .type(NotificationType.SYSTEM)
                .isRead(false)
                .createdAt(Instant.now())
                .build();

        when(userRepository.findByEmail(recipient.getEmail())).thenReturn(Optional.of(recipient));
        when(notificationRepository.findById(notif.getId())).thenReturn(Optional.of(notif));
        when(notificationRepository.save(any(Notification.class))).thenAnswer(i -> i.getArgument(0));

        NotificationResponse resp = notificationService.markAsRead(notif.getId(), recipient.getEmail());

        assertNotNull(resp);
        assertTrue(resp.isRead());
        assertNotNull(resp.readAt());
        verify(events).publishEvent(new NotificationStream.Changed(recipient.getId()));
    }

    @Test
    @DisplayName("Quản trị viên phát sóng thông báo toàn hệ thống")
    void testBroadcast_AsAdmin_Success() {
        when(userRepository.findByEmail(admin.getEmail())).thenReturn(Optional.of(admin));
        when(userRepository.findAll()).thenReturn(List.of(recipient, admin));
        when(userRepository.findById(recipient.getId())).thenReturn(Optional.of(recipient));
        when(userRepository.findById(admin.getId())).thenReturn(Optional.of(admin));
        when(notificationRepository.save(any(Notification.class))).thenAnswer(i -> {
            Notification n = i.getArgument(0);
            if (n.getId() == null) n.setId(UUID.randomUUID());
            return n;
        });

        BroadcastNotificationRequest req = new BroadcastNotificationRequest(
                "Bảo trì hệ thống",
                "Hệ thống sẽ bảo trì từ 0h đến 2h sáng mai.",
                NotificationType.SYSTEM,
                NotificationPriority.URGENT,
                null,
                "ALL",
                true,
                false,
                false
        );

        int count = notificationService.broadcast(req, admin.getEmail());

        assertEquals(2, count);
        verify(notificationRepository, atLeast(2)).save(any(Notification.class));
        verify(events).publishEvent(new NotificationStream.Changed(recipient.getId()));
        verify(events).publishEvent(new NotificationStream.Changed(admin.getId()));
    }

    @Test
    @DisplayName("Lấy số lượng nav badges cho các danh mục")
    void testGetNavBadges_Success() {
        when(userRepository.findByEmail(recipient.getEmail())).thenReturn(Optional.of(recipient));
        when(notificationRepository.countByRecipientIdAndTypeAndIsReadFalse(recipient.getId(), NotificationType.CHAT)).thenReturn(3L);
        when(notificationRepository.countByRecipientIdAndTypeAndIsReadFalse(recipient.getId(), NotificationType.CONTRACT)).thenReturn(2L);
        when(notificationRepository.countByRecipientIdAndTypeAndIsReadFalse(recipient.getId(), NotificationType.INVOICE)).thenReturn(1L);
        when(notificationRepository.countByRecipientIdAndIsReadFalse(recipient.getId())).thenReturn(6L);

        NavBadgesResponse badges = notificationService.getNavBadges(recipient.getEmail());

        assertNotNull(badges);
        assertEquals(3L, badges.unreadChatCount());
        assertEquals(2L, badges.newContractsCount());
        assertEquals(1L, badges.newInvoicesCount());
        assertEquals(6L, badges.totalUnreadCount());
    }

    @Test
    @DisplayName("Đánh dấu tất cả thông báo của một loại là đã đọc")
    void testMarkTypeAsRead_Success() {
        when(userRepository.findByEmail(recipient.getEmail())).thenReturn(Optional.of(recipient));
        when(notificationRepository.markAllAsReadByRecipientIdAndType(recipient.getId(), NotificationType.CONTRACT)).thenReturn(1);

        notificationService.markTypeAsRead(NotificationType.CONTRACT, recipient.getEmail());

        verify(notificationRepository).markAllAsReadByRecipientIdAndType(recipient.getId(), NotificationType.CONTRACT);
        verify(events).publishEvent(new NotificationStream.Changed(recipient.getId()));
    }
}
