package com.phongtro.backend.repository;

import com.phongtro.backend.entity.NotificationChannelLog;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface NotificationChannelLogRepository extends JpaRepository<NotificationChannelLog, UUID> {

    List<NotificationChannelLog> findByNotificationIdOrderBySentAtAsc(UUID notificationId);
}
