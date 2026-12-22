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

    // Null is the legacy in-app default. Other rows may exist solely for email/SMS logs.
    String INBOX = " WHERE n.recipient.id = :recipientId AND (n.channelsSent IS NULL OR n.channelsSent LIKE '%IN_APP%')";

    @Query("SELECT n FROM Notification n" + INBOX +
            " AND (:type IS NULL OR n.type = :type) AND (:unreadOnly = false OR n.isRead = false)" +
            " ORDER BY n.createdAt DESC, n.id DESC")
    Page<Notification> findInbox(@Param("recipientId") UUID recipientId, @Param("type") NotificationType type,
                                 @Param("unreadOnly") boolean unreadOnly, Pageable pageable);

    @Query("SELECT count(n) FROM Notification n" + INBOX + " AND n.isRead = false")
    long countByRecipientIdAndIsReadFalse(@Param("recipientId") UUID recipientId);

    @Query("SELECT count(n) FROM Notification n" + INBOX + " AND n.type = :type AND n.isRead = false")
    long countByRecipientIdAndTypeAndIsReadFalse(@Param("recipientId") UUID recipientId, @Param("type") NotificationType type);

    @Modifying
    @Query("UPDATE Notification n SET n.isRead = true, n.readAt = CURRENT_TIMESTAMP" + INBOX + " AND n.isRead = false")
    int markAllAsReadByRecipientId(@Param("recipientId") UUID recipientId);

    @Modifying
    @Query("UPDATE Notification n SET n.isRead = true, n.readAt = CURRENT_TIMESTAMP" + INBOX + " AND n.type = :type AND n.isRead = false")
    int markAllAsReadByRecipientIdAndType(@Param("recipientId") UUID recipientId, @Param("type") NotificationType type);

    @Modifying
    @Query("DELETE FROM Notification n" + INBOX + " AND n.isRead = true")
    int deleteAllReadByRecipientId(@Param("recipientId") UUID recipientId);
}
