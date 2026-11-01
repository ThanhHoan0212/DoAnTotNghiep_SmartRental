package com.phongtro.backend.repository;

import com.phongtro.backend.entity.RentalInvoiceAttachment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface RentalInvoiceAttachmentRepository extends JpaRepository<RentalInvoiceAttachment, UUID> {
    List<RentalInvoiceAttachment> findByInvoiceId(UUID invoiceId);
}
