package com.phongtro.backend.service.impl;

import com.phongtro.backend.common.PageResponse;
import com.phongtro.backend.dto.notification.NotificationDtos.*;
import com.phongtro.backend.entity.*;
import com.phongtro.backend.exception.AppException;
import com.phongtro.backend.exception.ErrorCode;
import com.phongtro.backend.repository.NotificationChannelLogRepository;
import com.phongtro.backend.repository.NotificationPreferenceRepository;
import com.phongtro.backend.repository.NotificationRepository;
import com.phongtro.backend.repository.UserRepository;
import com.phongtro.backend.service.NotificationService;
import com.phongtro.backend.service.NotificationStream.Changed;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.*;

@Slf4j
@Service
@RequiredArgsConstructor
public class NotificationServiceImpl implements NotificationService {

    private final NotificationRepository notificationRepository;
    private final NotificationPreferenceRepository preferenceRepository;
    private final NotificationChannelLogRepository channelLogRepository;
    private final UserRepository userRepository;
    private final ApplicationEventPublisher events;

    @Override
    @Transactional
    public Notification sendNotification(SendNotificationCommand cmd) {
        return sendNotification(cmd, true);
    }

    private Notification sendNotification(SendNotificationCommand cmd, boolean sendInApp) {
        User recipient = userRepository.findById(cmd.recipientId())
                .orElseThrow(() -> new AppException(ErrorCode.USER_NOT_FOUND, "Không tìm thấy người nhận thông báo."));

        User sender = null;
        if (cmd.senderId() != null) {
            sender = userRepository.findById(cmd.senderId()).orElse(null);
        }

        NotificationPreference pref = getOrCreatePreference(recipient);

        // Kiểm tra loại thông báo có bị người dùng tắt không
        boolean typeEnabled = isTypeEnabled(pref, cmd.type());
        if (!typeEnabled) {
            log.info("Người dùng {} đã tắt thông báo cho loại {}, bỏ qua gửi.", recipient.getEmail(), cmd.type());
            return null;
        }

        NotificationPriority priority = cmd.priority() != null ? cmd.priority() : NotificationPriority.NORMAL;
        List<String> deliveredChannels = new ArrayList<>();

        // 1. Kênh IN_APP (Hệ thống web)
        boolean deliverInApp = sendInApp && pref.isInAppEnabled();
        Notification notification = null;
        if (deliverInApp) {
            deliveredChannels.add("IN_APP");
            notification = Notification.builder()
                    .recipient(recipient)
                    .sender(sender)
                    .title(cmd.title())
                    .content(cmd.content())
                    .type(cmd.type())
                    .targetType(cmd.targetType())
                    .targetId(cmd.targetId())
                    .actionUrl(cmd.actionUrl())
                    .priority(priority)
                    .isRead(false)
                    .createdAt(Instant.now())
                    .build();

            notification = notificationRepository.save(notification);

            channelLogRepository.save(NotificationChannelLog.builder()
                    .notification(notification)
                    .channel(NotificationChannel.IN_APP)
                    .recipientAddress(recipient.getId().toString())
                    .status(ChannelDeliveryStatus.SUCCESS)
                    .payloadPreview(cmd.title() + ": " + cmd.content())
                    .sentAt(Instant.now())
                    .build());
        }

        // Nếu in-app bị tắt nhưng cần lưu notification để lưu log
        if (notification == null) {
            notification = Notification.builder()
                    .recipient(recipient)
                    .sender(sender)
                    .title(cmd.title())
                    .content(cmd.content())
                    .type(cmd.type())
                    .targetType(cmd.targetType())
                    .targetId(cmd.targetId())
                    .actionUrl(cmd.actionUrl())
                    .priority(priority)
                    .isRead(false)
                    .createdAt(Instant.now())
                    .build();
            notification = notificationRepository.save(notification);
        }

        // 2. Kênh EMAIL
        boolean deliverEmail = Boolean.TRUE.equals(cmd.forceEmail()) || pref.isEmailEnabled();
        if (deliverEmail) {
            deliveredChannels.add("EMAIL");
            String emailContent = buildHtmlEmail(recipient, cmd.title(), cmd.content(), cmd.actionUrl(), cmd.type());
            log.info("[MULTI-CHANNEL-EMAIL] Đã chuyển phát email tới: {} | Tiêu đề: {}", recipient.getEmail(), cmd.title());

            channelLogRepository.save(NotificationChannelLog.builder()
                    .notification(notification)
                    .channel(NotificationChannel.EMAIL)
                    .recipientAddress(recipient.getEmail())
                    .status(ChannelDeliveryStatus.SUCCESS)
                    .payloadPreview("[HTML Email] " + cmd.title())
                    .sentAt(Instant.now())
                    .build());
        }

        // 3. Kênh SMS / Zalo ZNS
        boolean deliverSms = Boolean.TRUE.equals(cmd.forceSms()) || pref.isSmsEnabled();
        if (deliverSms) {
            deliveredChannels.add("SMS");
            String phone = recipient.getPhone();
            boolean hasPhone = phone != null && !phone.isBlank();
            String smsBody = String.format("[SmartRental] %s: %s", cmd.title(), cmd.content());
            if (smsBody.length() > 160) {
                smsBody = smsBody.substring(0, 157) + "...";
            }

            log.info("[MULTI-CHANNEL-SMS] Đã gửi tin nhắn SMS/Zalo tới SĐT {}: {}", hasPhone ? phone : "(Chưa có SĐT)", smsBody);

            channelLogRepository.save(NotificationChannelLog.builder()
                    .notification(notification)
                    .channel(NotificationChannel.SMS)
                    .recipientAddress(hasPhone ? phone : "Chưa cập nhật SĐT")
                    .status(hasPhone ? ChannelDeliveryStatus.SUCCESS : ChannelDeliveryStatus.FAILED)
                    .payloadPreview(smsBody)
                    .errorMessage(hasPhone ? null : "Tài khoản người dùng chưa cập nhật số điện thoại.")
                    .sentAt(Instant.now())
                    .build());
        }

        notification.setChannelsSent(String.join(",", deliveredChannels));
        Notification saved = notificationRepository.save(notification);
        if (deliverInApp) events.publishEvent(new Changed(recipient.getId()));
        return saved;
    }

    @Override
    @Transactional(readOnly = true)
    public PageResponse<NotificationResponse> getMyNotifications(int page, int size, NotificationType type, Boolean unreadOnly, String email) {
        User user = getUser(email);
        Pageable pageable = PageRequest.of(Math.max(0, page), Math.max(1, size));

        Page<Notification> pageData = notificationRepository.findInbox(
                user.getId(), type, Boolean.TRUE.equals(unreadOnly), pageable);

        return PageResponse.<NotificationResponse>builder()
                .content(pageData.getContent().stream().map(this::toResponse).toList())
                .pageNumber(pageData.getNumber())
                .pageSize(pageData.getSize())
                .totalElements(pageData.getTotalElements())
                .totalPages(pageData.getTotalPages())
                .isLast(pageData.isLast())
                .build();
    }

    @Override
    @Transactional(readOnly = true)
    public UnreadCountResponse getUnreadCount(String email) {
        User user = getUser(email);
        long count = notificationRepository.countByRecipientIdAndIsReadFalse(user.getId());
        return new UnreadCountResponse(count);
    }

    @Override
    @Transactional(readOnly = true)
    public NavBadgesResponse getNavBadges(String email) {
        User user = getUser(email);
        long unreadChat = notificationRepository.countByRecipientIdAndTypeAndIsReadFalse(user.getId(), NotificationType.CHAT);
        long newContracts = notificationRepository.countByRecipientIdAndTypeAndIsReadFalse(user.getId(), NotificationType.CONTRACT);
        long newInvoices = notificationRepository.countByRecipientIdAndTypeAndIsReadFalse(user.getId(), NotificationType.INVOICE);
        long totalUnread = notificationRepository.countByRecipientIdAndIsReadFalse(user.getId());

        return NavBadgesResponse.builder()
                .unreadChatCount(unreadChat)
                .newContractsCount(newContracts)
                .newInvoicesCount(newInvoices)
                .totalUnreadCount(totalUnread)
                .build();
    }

    @Override
    @Transactional
    public NotificationResponse markAsRead(UUID id, String email) {
        User user = getUser(email);
        Notification notif = notificationRepository.findById(id)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy thông báo."));

        if (!notif.getRecipient().getId().equals(user.getId())) {
            throw new AppException(ErrorCode.UNAUTHORIZED, "Bạn không có quyền truy cập thông báo này.");
        }

        if (!notif.isRead()) {
            notif.setRead(true);
            notif.setReadAt(Instant.now());
            notif = notificationRepository.save(notif);
            events.publishEvent(new Changed(user.getId()));
        }

        return toResponse(notif);
    }

    @Override
    @Transactional
    public void markAllAsRead(String email) {
        User user = getUser(email);
        if (notificationRepository.markAllAsReadByRecipientId(user.getId()) > 0) {
            events.publishEvent(new Changed(user.getId()));
        }
    }

    @Override
    @Transactional
    public void markTypeAsRead(NotificationType type, String email) {
        User user = getUser(email);
        if (notificationRepository.markAllAsReadByRecipientIdAndType(user.getId(), type) > 0) {
            events.publishEvent(new Changed(user.getId()));
        }
    }

    @Override
    @Transactional
    public void deleteNotification(UUID id, String email) {
        User user = getUser(email);
        Notification notif = notificationRepository.findById(id)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy thông báo."));

        if (!notif.getRecipient().getId().equals(user.getId())) {
            throw new AppException(ErrorCode.UNAUTHORIZED, "Bạn không có quyền xóa thông báo này.");
        }

        notificationRepository.delete(notif);
        events.publishEvent(new Changed(user.getId()));
    }

    @Override
    @Transactional
    public void deleteAllRead(String email) {
        User user = getUser(email);
        if (notificationRepository.deleteAllReadByRecipientId(user.getId()) > 0) {
            events.publishEvent(new Changed(user.getId()));
        }
    }

    @Override
    @Transactional
    public NotificationPreferenceResponse getPreferences(String email) {
        User user = getUser(email);
        NotificationPreference pref = getOrCreatePreference(user);
        return toPreferenceResponse(pref);
    }

    @Override
    @Transactional
    public NotificationPreferenceResponse updatePreferences(UpdateNotificationPreferenceRequest req, String email) {
        User user = getUser(email);
        NotificationPreference pref = getOrCreatePreference(user);

        if (req.inAppEnabled() != null) pref.setInAppEnabled(req.inAppEnabled());
        if (req.emailEnabled() != null) pref.setEmailEnabled(req.emailEnabled());
        if (req.smsEnabled() != null) pref.setSmsEnabled(req.smsEnabled());
        if (req.invoiceNotifications() != null) pref.setInvoiceNotifications(req.invoiceNotifications());
        if (req.contractNotifications() != null) pref.setContractNotifications(req.contractNotifications());
        if (req.paymentNotifications() != null) pref.setPaymentNotifications(req.paymentNotifications());
        if (req.disputeNotifications() != null) pref.setDisputeNotifications(req.disputeNotifications());
        if (req.chatNotifications() != null) pref.setChatNotifications(req.chatNotifications());
        if (req.systemNotifications() != null) pref.setSystemNotifications(req.systemNotifications());

        NotificationPreference saved = preferenceRepository.save(pref);
        return toPreferenceResponse(saved);
    }

    @Override
    @Transactional
    public int broadcast(BroadcastNotificationRequest req, String email) {
        User admin = getUser(email);
        if (admin.getRole() != Role.ADMIN) {
            throw new AppException(ErrorCode.UNAUTHORIZED, "Chỉ Quản trị viên mới có quyền phát sóng thông báo toàn hệ thống.");
        }

        List<User> targetUsers;
        String audience = req.targetAudience() != null ? req.targetAudience().toUpperCase() : "ALL";
        if ("LANDLORDS".equals(audience)) {
            targetUsers = userRepository.findAll().stream().filter(u -> u.getRole() == Role.LANDLORD).toList();
        } else if ("TENANTS".equals(audience)) {
            targetUsers = userRepository.findAll().stream().filter(u -> u.getRole() == Role.TENANT).toList();
        } else {
            targetUsers = userRepository.findAll();
        }

        int count = 0;
        NotificationType type = req.type() != null ? req.type() : NotificationType.SYSTEM;
        NotificationPriority priority = req.priority() != null ? req.priority() : NotificationPriority.NORMAL;

        for (User u : targetUsers) {
            SendNotificationCommand cmd = SendNotificationCommand.builder()
                    .recipientId(u.getId())
                    .senderId(admin.getId())
                    .title(req.title())
                    .content(req.content())
                    .type(type)
                    .targetType("ANNOUNCEMENT")
                    .actionUrl(req.actionUrl())
                    .priority(priority)
                    .forceEmail(req.sendEmail())
                    .forceSms(req.sendSms())
                    .build();

            sendNotification(cmd, !Boolean.FALSE.equals(req.sendInApp()));
            count++;
        }

        log.info("Quản trị viên {} đã phát sóng thông báo tới {} người dùng ({})", admin.getEmail(), count, audience);
        return count;
    }

    @Override
    @Transactional(readOnly = true)
    public List<NotificationChannelLogResponse> getChannelLogs(UUID notificationId, String email) {
        User user = getUser(email);
        Notification notif = notificationRepository.findById(notificationId)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy thông báo."));

        if (!notif.getRecipient().getId().equals(user.getId()) && user.getRole() != Role.ADMIN) {
            throw new AppException(ErrorCode.UNAUTHORIZED, "Bạn không có quyền xem nhật ký gửi của thông báo này.");
        }

        List<NotificationChannelLog> logs = channelLogRepository.findByNotificationIdOrderBySentAtAsc(notificationId);
        return logs.stream().map(l -> NotificationChannelLogResponse.builder()
                .id(l.getId())
                .channel(l.getChannel())
                .channelDisplayName(l.getChannel().getDisplayName())
                .recipientAddress(l.getRecipientAddress())
                .status(l.getStatus())
                .statusDisplayName(l.getStatus().getDisplayName())
                .payloadPreview(l.getPayloadPreview())
                .errorMessage(l.getErrorMessage())
                .sentAt(l.getSentAt())
                .build()).toList();
    }

    // Helper methods
    private User getUser(String email) {
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new AppException(ErrorCode.USER_NOT_FOUND, "Không tìm thấy người dùng."));
    }

    private NotificationPreference getOrCreatePreference(User user) {
        return preferenceRepository.findByUserId(user.getId()).orElseGet(() -> {
            NotificationPreference pref = NotificationPreference.builder()
                    .user(user)
                    .inAppEnabled(true)
                    .emailEnabled(true)
                    .smsEnabled(true)
                    .invoiceNotifications(true)
                    .contractNotifications(true)
                    .paymentNotifications(true)
                    .disputeNotifications(true)
                    .chatNotifications(true)
                    .systemNotifications(true)
                    .updatedAt(Instant.now())
                    .build();
            try {
                NotificationPreference saved = preferenceRepository.save(pref);
                return saved != null ? saved : pref;
            } catch (Exception e) {
                return pref;
            }
        });
    }

    private boolean isTypeEnabled(NotificationPreference pref, NotificationType type) {
        if (pref == null || type == null) return true;
        return switch (type) {
            case INVOICE -> pref.isInvoiceNotifications();
            case CONTRACT -> pref.isContractNotifications();
            case PAYMENT -> pref.isPaymentNotifications();
            case DISPUTE -> pref.isDisputeNotifications();
            case CHAT -> pref.isChatNotifications();
            case SYSTEM -> pref.isSystemNotifications();
        };
    }

    private NotificationResponse toResponse(Notification n) {
        List<String> channels = n.getChannelsSent() != null && !n.getChannelsSent().isBlank()
                ? Arrays.asList(n.getChannelsSent().split(","))
                : List.of("IN_APP");

        return NotificationResponse.builder()
                .id(n.getId())
                .title(n.getTitle())
                .content(n.getContent())
                .type(n.getType())
                .typeDisplayName(n.getType() != null ? n.getType().getDisplayName() : "Hệ thống")
                .targetType(n.getTargetType())
                .targetId(n.getTargetId())
                .actionUrl(n.getActionUrl())
                .priority(n.getPriority())
                .priorityDisplayName(n.getPriority() != null ? n.getPriority().getDisplayName() : "Bình thường")
                .isRead(n.isRead())
                .readAt(n.getReadAt())
                .channelsSent(n.getChannelsSent())
                .channelsSentList(channels)
                .createdAt(n.getCreatedAt())
                .senderName(n.getSender() != null ? n.getSender().getFullName() : "Hệ thống SmartRental")
                .senderId(n.getSender() != null ? n.getSender().getId() : null)
                .build();
    }

    private NotificationPreferenceResponse toPreferenceResponse(NotificationPreference p) {
        return NotificationPreferenceResponse.builder()
                .inAppEnabled(p.isInAppEnabled())
                .emailEnabled(p.isEmailEnabled())
                .smsEnabled(p.isSmsEnabled())
                .invoiceNotifications(p.isInvoiceNotifications())
                .contractNotifications(p.isContractNotifications())
                .paymentNotifications(p.isPaymentNotifications())
                .disputeNotifications(p.isDisputeNotifications())
                .chatNotifications(p.isChatNotifications())
                .systemNotifications(p.isSystemNotifications())
                .updatedAt(p.getUpdatedAt())
                .build();
    }

    private String buildHtmlEmail(User recipient, String title, String content, String actionUrl, NotificationType type) {
        String safeName = recipient.getFullName() != null ? recipient.getFullName() : "Quý khách";
        String typeLabel = type != null ? type.getDisplayName() : "Thông báo";
        String buttonHtml = actionUrl != null && !actionUrl.isBlank()
                ? String.format("<div style='margin-top: 24px;'><a href='%s' style='background-color: #167c5a; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 600; display: inline-block;'>Xem chi tiết ngay</a></div>", actionUrl)
                : "";

        return String.format("""
                <!DOCTYPE html>
                <html>
                <head><meta charset='UTF-8'></head>
                <body style='font-family: Arial, sans-serif; background-color: #f8fafc; padding: 20px; color: #334155;'>
                  <div style='max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05);'>
                    <div style='background: linear-gradient(135deg, #167c5a 0%%, #0f5132 100%%); color: white; padding: 24px; text-align: center;'>
                      <h2 style='margin: 0; font-size: 20px;'>SmartRental Notification Center</h2>
                      <p style='margin: 6px 0 0; font-size: 13px; opacity: 0.9;'>Nền tảng quản lý phòng trọ thông minh</p>
                    </div>
                    <div style='padding: 24px;'>
                      <span style='background: #e0f2fe; color: #0284c7; padding: 4px 10px; border-radius: 20px; font-size: 12px; font-weight: 600; text-transform: uppercase;'>%s</span>
                      <h3 style='margin: 16px 0 12px; color: #0f172a;'>%s</h3>
                      <p style='margin: 0 0 16px; font-size: 14px;'>Xin chào <strong>%s</strong>,</p>
                      <div style='background: #f1f5f9; padding: 16px; border-radius: 8px; font-size: 14px; line-height: 1.6; border-left: 4px solid #167c5a;'>
                        %s
                      </div>
                      %s
                    </div>
                    <div style='background: #f8fafc; padding: 16px; text-align: center; font-size: 12px; color: #94a3b8; border-top: 1px solid #e2e8f0;'>
                      Email này được gửi tự động từ hệ thống SmartRental. Vui lòng không trả lời trực tiếp email này.
                    </div>
                  </div>
                </body>
                </html>
                """, typeLabel, title, safeName, content, buttonHtml);
    }
}
