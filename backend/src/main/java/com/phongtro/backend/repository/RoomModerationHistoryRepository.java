package com.phongtro.backend.repository;

import com.phongtro.backend.entity.RoomModerationHistory;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface RoomModerationHistoryRepository extends JpaRepository<RoomModerationHistory, UUID> {
    List<RoomModerationHistory> findTop50ByRoomIdOrderByCreatedAtDesc(UUID roomId);
    Optional<RoomModerationHistory> findFirstByRoomIdAndActionNotOrderByCreatedAtDesc(UUID roomId, String action);
}
