package com.phongtro.backend.repository;

import com.phongtro.backend.entity.Notification;
import com.phongtro.backend.entity.NotificationType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.UUID;

@Repository
public interface NotificationRepository extends JpaRepository<Notification, UUID> {

    Page<Notification> findByRecipientIdOrderByCreatedAtDesc(UUID recipientId, Pageable pageable);

    Page<Notification> findByRecipientIdAndTypeOrderByCreatedAtDesc(UUID recipientId, NotificationType type, Pageable pageable);

    Page<Notification> findByRecipientIdAndIsReadOrderByCreatedAtDesc(UUID recipientId, boolean isRead, Pageable pageable);

    Page<Notification> findByRecipientIdAndTypeAndIsReadOrderByCreatedAtDesc(
            UUID recipientId, NotificationType type, boolean isRead, Pageable pageable);

    long countByRecipientIdAndIsReadFalse(UUID recipientId);

    long countByRecipientIdAndTypeAndIsReadFalse(UUID recipientId, NotificationType type);

    @Modifying
    @Query("UPDATE Notification n SET n.isRead = true, n.readAt = CURRENT_TIMESTAMP WHERE n.recipient.id = :recipientId AND n.isRead = false")
    void markAllAsReadByRecipientId(@Param("recipientId") UUID recipientId);

    @Modifying
    @Query("UPDATE Notification n SET n.isRead = true, n.readAt = CURRENT_TIMESTAMP WHERE n.recipient.id = :recipientId AND n.type = :type AND n.isRead = false")
    void markAllAsReadByRecipientIdAndType(@Param("recipientId") UUID recipientId, @Param("type") NotificationType type);

    @Modifying
    @Query("DELETE FROM Notification n WHERE n.recipient.id = :recipientId AND n.isRead = true")
    void deleteAllReadByRecipientId(@Param("recipientId") UUID recipientId);
}
