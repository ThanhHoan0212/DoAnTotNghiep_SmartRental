package com.phongtro.backend.repository;
import com.phongtro.backend.entity.ContractSigningDocument;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.UUID;
public interface ContractSigningDocumentRepository extends JpaRepository<ContractSigningDocument, UUID> {}
