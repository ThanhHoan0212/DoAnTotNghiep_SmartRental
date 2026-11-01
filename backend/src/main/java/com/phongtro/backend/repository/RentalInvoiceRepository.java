package com.phongtro.backend.repository;

import com.phongtro.backend.entity.InvoiceStatus;
import com.phongtro.backend.entity.RentalInvoice;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface RentalInvoiceRepository extends JpaRepository<RentalInvoice, UUID> {

    Optional<RentalInvoice> findByInvoiceCode(String invoiceCode);

    Optional<RentalInvoice> findByPaymentReference(String paymentReference);

    List<RentalInvoice> findByContractIdOrderByBillingYearDescBillingMonthDesc(UUID contractId);

    // Tìm hóa đơn gần nhất của hợp đồng để lấy chỉ số điện/nước cũ
    Optional<RentalInvoice> findFirstByContractIdAndStatusNotOrderByBillingYearDescBillingMonthDesc(
            UUID contractId, InvoiceStatus excludeStatus);

    boolean existsByContractIdAndBillingMonthAndBillingYearAndStatusNot(
            UUID contractId, Integer billingMonth, Integer billingYear, InvoiceStatus status);

    @Query("SELECT i FROM RentalInvoice i WHERE i.landlord.id = :userId " +
            "AND (:contractId IS NULL OR i.contract.id = :contractId) " +
            "AND (:status IS NULL OR i.status = :status) " +
            "AND (:month IS NULL OR i.billingMonth = :month) " +
            "AND (:year IS NULL OR i.billingYear = :year) " +
            "ORDER BY i.createdAt DESC")
    Page<RentalInvoice> findLandlordInvoices(
            @Param("userId") UUID userId,
            @Param("contractId") UUID contractId,
            @Param("status") InvoiceStatus status,
            @Param("month") Integer month,
            @Param("year") Integer year,
            Pageable pageable);

    @Query("SELECT i FROM RentalInvoice i WHERE i.tenant.id = :userId " +
            "AND (:contractId IS NULL OR i.contract.id = :contractId) " +
            "AND (:status IS NULL OR i.status = :status) " +
            "AND (:month IS NULL OR i.billingMonth = :month) " +
            "AND (:year IS NULL OR i.billingYear = :year) " +
            "ORDER BY i.createdAt DESC")
    Page<RentalInvoice> findTenantInvoices(
            @Param("userId") UUID userId,
            @Param("contractId") UUID contractId,
            @Param("status") InvoiceStatus status,
            @Param("month") Integer month,
            @Param("year") Integer year,
            Pageable pageable);

    @Query("SELECT i FROM RentalInvoice i WHERE " +
            "(:contractId IS NULL OR i.contract.id = :contractId) " +
            "AND (:status IS NULL OR i.status = :status) " +
            "AND (:month IS NULL OR i.billingMonth = :month) " +
            "AND (:year IS NULL OR i.billingYear = :year) " +
            "ORDER BY i.createdAt DESC")
    Page<RentalInvoice> findAllAdminInvoices(
            @Param("contractId") UUID contractId,
            @Param("status") InvoiceStatus status,
            @Param("month") Integer month,
            @Param("year") Integer year,
            Pageable pageable);
}
