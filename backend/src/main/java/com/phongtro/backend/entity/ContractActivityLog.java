package com.phongtro.backend.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(
        name = "contract_activity_logs",
        indexes = {
                @Index(name = "idx_activity_contract_id", columnList = "contract_id"),
                @Index(name = "idx_activity_created_at", columnList = "created_at")
        }
)
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ContractActivityLog {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "contract_id", nullable = false)
    private Contract contract;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "actor_id")
    private User actor;

    @Column(name = "actor_name", nullable = false, length = 150)
    private String actorName;

    @Column(name = "actor_role", nullable = false, length = 50)
    private String actorRole; // LANDLORD, TENANT, ADMIN, SYSTEM

    @Column(name = "action_type", nullable = false, length = 60)
    private String actionType; // CONTRACT_CREATED, DEPOSIT_OPENED, DEPOSIT_PAID, SIGNED_SMARTCA, ACTIVATED, CLOSURE_REQUESTED, CLOSURE_RESPONDED, DISPUTE_FILED, DISPUTE_RESOLVED, INVOICE_ISSUED, INVOICE_PAID, CONTRACT_CANCELLED, CONTRACT_EXPIRED

    @Column(name = "title", nullable = false, length = 255)
    private String title;

    @Column(name = "description", columnDefinition = "TEXT")
    private String description;

    @Column(name = "metadata_json", columnDefinition = "TEXT")
    private String metadataJson;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private Instant createdAt = Instant.now();
}
