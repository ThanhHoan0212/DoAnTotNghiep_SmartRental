package com.phongtro.backend.entity;
import jakarta.persistence.*;
import lombok.*;
import java.time.Instant;
import java.util.UUID;
@Entity @Table(name="smartca_transactions") @Getter @Setter @NoArgsConstructor
public class SmartCaTransaction {
    public enum Status { INITIATING, PENDING, SIGNED, REJECTED, EXPIRED, CANCELLED, FAILED }
    @Id @Column(length=64) private String id;
    @Column(nullable=false) private UUID contractId;
    @Column(nullable=false) private UUID signerId;
    @Column(nullable=false,length=64) private String signerIdentityHash;
    @Column(nullable=false,length=64) private String contentHash;
    @Column(nullable=false,length=64) private String sourcePdfHash;
    private int pdfRevision;
    @Column(nullable=false) private String docId;
    private String providerTransactionId;
    @Enumerated(EnumType.STRING) @Column(nullable=false,length=24) private Status status;
    private boolean sandbox;
    @Column(columnDefinition="bytea") private byte[] preparedPdf;
    @Column(columnDefinition="bytea") private byte[] signedAttributes;
    @Column(columnDefinition="text") private String certificatePem;
    @Column(columnDefinition="text") private String chainPem;
    private String certificateSerial;
    @Column(columnDefinition="text") private String certificateSubject;
    @Column(columnDefinition="text") private String signatureValue;
    @Column(length=1000) private String message;
    @Column(nullable=false) private Instant requestedAt;
    @Column(nullable=false) private Instant expiresAt;
    private Instant signedAt;
    @Column(nullable=false) private Instant nextCheckAt = Instant.now();
    public boolean pending() { return status == Status.INITIATING || status == Status.PENDING; }
}
