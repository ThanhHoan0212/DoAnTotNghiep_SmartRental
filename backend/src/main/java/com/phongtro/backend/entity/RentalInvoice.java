package com.phongtro.backend.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Entity
@Table(name = "rental_invoices")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class RentalInvoice {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "invoice_code", nullable = false, unique = true, length = 32)
    private String invoiceCode;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "contract_id", nullable = false)
    private Contract contract;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "room_id", nullable = false)
    private Room room;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "landlord_id", nullable = false)
    private User landlord;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "tenant_id", nullable = false)
    private User tenant;

    @Column(name = "billing_month", nullable = false)
    private Integer billingMonth;

    @Column(name = "billing_year", nullable = false)
    private Integer billingYear;

    @Column(name = "period_start_date")
    private LocalDate periodStartDate;

    @Column(name = "period_end_date")
    private LocalDate periodEndDate;

    @Column(name = "due_date", nullable = false)
    private LocalDate dueDate;

    // 1. Tiền thuê phòng
    @Column(name = "room_rent_amount", nullable = false)
    @Builder.Default
    private Double roomRentAmount = 0.0;

    // 2. Tiền điện
    @Column(name = "electricity_old_index")
    private Double electricityOldIndex;

    @Column(name = "electricity_new_index")
    private Double electricityNewIndex;

    @Column(name = "electricity_usage")
    private Double electricityUsage;

    @Column(name = "electricity_unit_price", nullable = false)
    @Builder.Default
    private Double electricityUnitPrice = 0.0;

    @Column(name = "electricity_amount", nullable = false)
    @Builder.Default
    private Double electricityAmount = 0.0;

    @Column(name = "electricity_meter_image_url", columnDefinition = "TEXT")
    private String electricityMeterImageUrl;

    // 3. Tiền nước
    @Enumerated(EnumType.STRING)
    @Column(name = "water_calculation_type", nullable = false, length = 32)
    @Builder.Default
    private WaterCalculationType waterCalculationType = WaterCalculationType.BY_METER;

    @Column(name = "water_old_index")
    private Double waterOldIndex;

    @Column(name = "water_new_index")
    private Double waterNewIndex;

    @Column(name = "water_usage")
    private Double waterUsage;

    @Column(name = "water_unit_price", nullable = false)
    @Builder.Default
    private Double waterUnitPrice = 0.0;

    @Column(name = "water_amount", nullable = false)
    @Builder.Default
    private Double waterAmount = 0.0;

    @Column(name = "water_meter_image_url", columnDefinition = "TEXT")
    private String waterMeterImageUrl;

    // 4. Dịch vụ & Phụ phí
    @Column(name = "internet_amount", nullable = false)
    @Builder.Default
    private Double internetAmount = 0.0;

    @Column(name = "garbage_amount", nullable = false)
    @Builder.Default
    private Double garbageAmount = 0.0;

    @Column(name = "parking_count", nullable = false)
    @Builder.Default
    private Integer parkingCount = 0;

    @Column(name = "parking_amount", nullable = false)
    @Builder.Default
    private Double parkingAmount = 0.0;

    @Column(name = "service_amount", nullable = false)
    @Builder.Default
    private Double serviceAmount = 0.0;

    @Column(name = "other_amount", nullable = false)
    @Builder.Default
    private Double otherAmount = 0.0;

    @Column(name = "other_description", columnDefinition = "TEXT")
    private String otherDescription;

    // 5. Giảm trừ
    @Column(name = "discount_amount", nullable = false)
    @Builder.Default
    private Double discountAmount = 0.0;

    @Column(name = "discount_reason", columnDefinition = "TEXT")
    private String discountReason;

    // 6. Tổng cộng
    @Column(name = "total_amount", nullable = false)
    @Builder.Default
    private Double totalAmount = 0.0;

    // 7. Trạng thái & Thanh toán
    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 32)
    @Builder.Default
    private InvoiceStatus status = InvoiceStatus.DRAFT;

    @Column(name = "cancelled_as_draft", nullable = false)
    private boolean cancelledAsDraft;

    public boolean visibleToTenant() {
        return status != InvoiceStatus.DRAFT && !cancelledAsDraft;
    }

    // Virtual states. Keep historical payment records intact and derive lateness at read time.
    public InvoiceStatus displayStatus(LocalDate today) {
        if (status == InvoiceStatus.PAID && (paidAmount == null || !paidAmount.equals(totalAmount))) {
            return InvoiceStatus.REVIEW;
        }
        if (status == InvoiceStatus.ISSUED || status == InvoiceStatus.OVERDUE) {
            return dueDate != null && dueDate.isBefore(today) ? InvoiceStatus.OVERDUE : InvoiceStatus.ISSUED;
        }
        return status;
    }

    @Enumerated(EnumType.STRING)
    @Column(name = "payment_method", length = 32)
    private InvoicePaymentMethod paymentMethod;

    @Column(name = "payment_reference", length = 100)
    private String paymentReference;

    @Column(name = "paid_at")
    private Instant paidAt;

    @Column(name = "paid_amount")
    private Double paidAmount;

    @Column(name = "payment_notes", columnDefinition = "TEXT")
    private String paymentNotes;

    @Column(name = "notes", columnDefinition = "TEXT")
    private String notes;

    @OneToMany(mappedBy = "invoice", cascade = CascadeType.ALL, orphanRemoval = true)
    @Builder.Default
    private List<RentalInvoiceAttachment> attachments = new ArrayList<>();

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
}
