package com.phongtro.backend.entity;

import jakarta.persistence.*;
import lombok.*;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Entity
@Table(name = "contract_disputes")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ContractDispute {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "dispute_code", nullable = false, unique = true, length = 50)
    private String disputeCode;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "contract_id", nullable = false)
    private Contract contract;

    @Column(name = "closure_request_id")
    private UUID closureRequestId;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "creator_id", nullable = false)
    private User creator;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "respondent_id", nullable = false)
    private User respondent;

    @Enumerated(EnumType.STRING)
    @Column(name = "dispute_type", nullable = false, length = 50)
    private DisputeType disputeType;

    @Column(nullable = false, length = 255)
    private String title;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String description;

    @Column(name = "claim_amount")
    private Double claimAmount;

    @Column(name = "expected_resolution", columnDefinition = "TEXT")
    private String expectedResolution;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 50)
    @Builder.Default
    private DisputeStatus status = DisputeStatus.OPEN;

    @Column(name = "settlement_record", columnDefinition = "TEXT")
    private String settlementRecord;

    @Column(name = "settlement_agreement", columnDefinition = "TEXT")
    private String settlementAgreement;

    @Column(name = "settlement_amount")
    private Double settlementAmount;

    @Enumerated(EnumType.STRING)
    @Column(name = "resolution_type", length = 50)
    private DisputeResolutionType resolutionType;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "mediator_id")
    private User mediator;

    @OneToMany(mappedBy = "dispute", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("createdAt ASC")
    @Builder.Default
    private List<ContractDisputeMessage> messages = new ArrayList<>();

    @OneToMany(mappedBy = "dispute", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("createdAt ASC")
    @Builder.Default
    private List<ContractDisputeAttachment> attachments = new ArrayList<>();

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    @Builder.Default
    private Instant updatedAt = Instant.now();

    @Column(name = "resolved_at")
    private Instant resolvedAt;

    @Version
    @Column(nullable = false)
    private long version;
}
