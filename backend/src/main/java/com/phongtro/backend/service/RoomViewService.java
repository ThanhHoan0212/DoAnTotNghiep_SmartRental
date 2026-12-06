package com.phongtro.backend.service;

import com.phongtro.backend.entity.*;
import com.phongtro.backend.exception.*;
import com.phongtro.backend.repository.RoomRepository;
import com.phongtro.backend.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

@Service @RequiredArgsConstructor
public class RoomViewService {
    private final RoomRepository rooms;
    private final UserRepository users;
    private final JdbcTemplate jdbc;

    public record ViewResult(UUID roomId, long viewCount, boolean counted, String reason) {}

    @Transactional
    public ViewResult record(UUID id, UUID visitorId, String viewerEmail) {
        // Serialize with edits/moderation/contracts and other views for this room.
        Room room = rooms.findByIdForUpdate(id)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND));
        User viewer = viewerEmail == null ? null : users.findByEmail(viewerEmail).orElse(null);
        boolean privileged = viewer != null && (viewer.getRole() == Role.ADMIN
                || viewer.getId().equals(room.getLandlord().getId()));
        boolean visible = Set.of(RoomStatus.APPROVED, RoomStatus.RESERVED, RoomStatus.RENTED).contains(room.getStatus());
        if (!visible && !privileged) throw new AppException(ErrorCode.RESOURCE_NOT_FOUND);
        if (privileged) return new ViewResult(id, room.getViewCount(), false, "MANAGEMENT_PREVIEW");

        if (viewer == null && visitorId == null)
            throw new AppException(ErrorCode.VALIDATION_FAILED, "Thiếu mã trình duyệt để ghi nhận lượt xem");
        // Authenticated identity is always derived server-side, never from request data.
        String key = viewer != null ? "user:" + viewer.getId() : "visitor:" + visitorId;
        int claimed = jdbc.update("""
                INSERT INTO room_view_visitors(room_id, viewer_key, last_counted_at)
                VALUES (?, ?, CURRENT_TIMESTAMP)
                ON CONFLICT (room_id, viewer_key) DO UPDATE
                SET last_counted_at = EXCLUDED.last_counted_at
                WHERE room_view_visitors.last_counted_at <= CURRENT_TIMESTAMP - INTERVAL '30 minutes'
                """, id, key);
        if (claimed > 0) {
            int changed = rooms.incrementViewCount(id);
            if (changed != 1) throw new IllegalStateException("Room view counter update failed");
        }
        // A scalar query reads the actual DB value after the atomic increment;
        // do not return an estimate from the stale managed Room entity.
        return new ViewResult(id, Objects.requireNonNull(rooms.getViewCount(id)), claimed > 0,
                claimed > 0 ? "COUNTED" : "RECENT_VIEW");
    }
}
