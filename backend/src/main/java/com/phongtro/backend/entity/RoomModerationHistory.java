package com.phongtro.backend.entity;

import jakarta.persistence.*;
import lombok.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "room_moderation_history")
@Getter @Setter @Builder @NoArgsConstructor @AllArgsConstructor
public class RoomModerationHistory {
    @Id @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;
    @Column(nullable = false) private UUID roomId;
    @Column(nullable = false) private UUID actorId;
    @Column(nullable = false) private String actorName;
    @Column(nullable = false) private String action;
    @Enumerated(EnumType.STRING) private RoomStatus fromStatus;
    @Enumerated(EnumType.STRING) @Column(nullable = false) private RoomStatus toStatus;
    @Column(nullable = false, columnDefinition = "TEXT") private String reason;
    @Column(nullable = false) private long moderationVersion;
    @Column(nullable = false) private String aiReviewStatus;
    @Column(columnDefinition = "TEXT") private String aiReviewJson;
    @Column(nullable = false) private Instant createdAt;
}
