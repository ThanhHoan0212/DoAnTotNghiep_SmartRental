package com.phongtro.backend.repository;

import com.phongtro.backend.entity.InvoiceStatus;
import com.phongtro.backend.entity.RentalInvoice;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import java.time.LocalDate;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface RentalInvoiceRepository extends JpaRepository<RentalInvoice, UUID> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select i from RentalInvoice i where i.id = :id")
    Optional<RentalInvoice> findByIdForUpdate(UUID id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select i from RentalInvoice i where i.paymentReference = :reference")
    Optional<RentalInvoice> findByReferenceForUpdate(String reference);

    Optional<RentalInvoice> findByPaymentReference(String paymentReference);

    List<RentalInvoice> findByContractIdOrderByBillingYearDescBillingMonthDesc(UUID contractId);

    Optional<RentalInvoice> findFirstByContractIdAndStatusInOrderByBillingYearDescBillingMonthDesc(
            UUID contractId, List<InvoiceStatus> statuses);

    boolean existsByContractIdAndBillingMonthAndBillingYearAndStatusNot(
            UUID contractId, Integer billingMonth, Integer billingYear, InvoiceStatus status);

    // Both queries use the same scope. The selected tab only affects the page of rows.
    String SCOPE = """
            from RentalInvoice i
            where (:landlord is null or i.landlord.id = :landlord)
              and (:tenant is null or (i.tenant.id = :tenant and i.status <> 'DRAFT' and i.cancelledAsDraft = false))
              and (:contract is null or i.contract.id = :contract)
              and (:month is null or i.billingMonth = :month)
              and (:year is null or i.billingYear = :year)
            """;

    // Mirrors RentalInvoice.displayStatus, before pagination.
    String DISPLAY_STATUS = """
            case when i.status = 'PAID' and (i.paidAmount is null or i.paidAmount <> i.totalAmount) then 'REVIEW'
                 when i.status in ('ISSUED', 'OVERDUE') and i.dueDate < :today then 'OVERDUE'
                 when i.status in ('ISSUED', 'OVERDUE') then 'ISSUED'
                 else cast(i.status as string) end
            """;

    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = {"contract", "room", "tenant", "landlord"})
    @Query("select i " + SCOPE + " and (:status is null or " + DISPLAY_STATUS
            + " = :status) order by i.createdAt desc, i.id desc")
    Page<RentalInvoice> findVisible(UUID landlord, UUID tenant, UUID contract, Integer month, Integer year,
                                    LocalDate today, String status, Pageable pageable);

    interface Totals {
        String getState();
        long getQuantity();
        double getBilled();
        double getReceived();
    }

    @Query("select " + DISPLAY_STATUS + " as state, count(i) as quantity, sum(i.totalAmount) as billed, "
            + "sum(case when i.status = 'PAID' then coalesce(i.paidAmount, 0.0) else 0.0 end) as received "
            + SCOPE + " group by 1")
    List<Totals> totals(UUID landlord, UUID tenant, UUID contract, Integer month, Integer year, LocalDate today);
}
