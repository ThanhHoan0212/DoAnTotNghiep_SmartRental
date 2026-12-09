package com.phongtro.backend.entity;
import jakarta.persistence.*;
import lombok.*;
import java.time.Instant;
import java.util.UUID;
@Entity @Table(name="contract_signing_documents") @Getter @Setter @NoArgsConstructor
public class ContractSigningDocument {
    @Id private UUID contractId;
    @Column(nullable=false,length=64) private String contentHash;
    @Column(nullable=false,columnDefinition="bytea") private byte[] pdfData;
    private int revision;
    private boolean sandbox;
    @Column(nullable=false) private boolean hostedUat;
    @Column(nullable=false) private Instant updatedAt;
}
