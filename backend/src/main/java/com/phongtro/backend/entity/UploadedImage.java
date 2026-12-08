package com.phongtro.backend.entity;

import jakarta.persistence.*;
import lombok.*;
import java.time.Instant;
import java.util.UUID;

@Entity @Table(name = "uploaded_images") @Getter @Setter @NoArgsConstructor
public class UploadedImage {
    public enum Purpose { ROOM, AVATAR, METER, EVIDENCE }
    @Id private UUID id;
    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "owner_id", nullable = false) private User owner;
    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "contract_id") private Contract contract;
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 16) private Purpose purpose;
    @Column(nullable = false, unique = true) private String publicId;
    @Column(nullable = false, columnDefinition = "text") private String url;
    @Column(nullable = false, length = 32) private String contentType;
    @Column(nullable = false) private Instant createdAt;
    public boolean isPrivate() { return purpose == Purpose.METER || purpose == Purpose.EVIDENCE; }
}
