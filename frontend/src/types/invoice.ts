export type InvoiceStatus = 'DRAFT' | 'ISSUED' | 'PAID' | 'OVERDUE' | 'CANCELLED' | 'REVIEW';

export type InvoiceTotals = Partial<Record<InvoiceStatus, {
  count: number;
  billed: number;
  received: number;
}>>;

export type WaterCalculationType = 'BY_METER' | 'PER_PERSON' | 'FIXED_ROOM';

export type InvoicePaymentMethod = 'VNPAY' | 'CASH' | 'BANK_TRANSFER';

export interface InvoiceAttachment {
  id: string;
  attachmentType: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  createdAt: string;
}

export interface InvoiceSummary {
  id: string;
  invoiceCode: string;
  contractId: string;
  contractCode: string;
  roomId: string;
  roomTitle: string;
  roomAddress: string;
  billingMonth: number;
  billingYear: number;
  dueDate: string;
  totalAmount: number;
  status: InvoiceStatus;
  statusDisplayName: string;
  paymentMethod?: InvoicePaymentMethod;
  paymentMethodDisplayName?: string;
  paidAt?: string;
  paidAmount?: number | null;
  landlordName: string;
  tenantName: string;
  createdAt: string;
}

export interface InvoiceDetail {
  id: string;
  invoiceCode: string;
  contractId: string;
  contractCode: string;
  roomId: string;
  roomTitle: string;
  roomAddress: string;
  landlordId: string;
  landlordName: string;
  landlordEmail: string;
  landlordPhone: string;
  tenantId: string;
  tenantName: string;
  tenantEmail: string;
  tenantPhone: string;
  billingMonth: number;
  billingYear: number;
  periodStartDate?: string;
  periodEndDate?: string;
  dueDate: string;

  // 1. Tiền phòng
  roomRentAmount: number;

  // 2. Điện
  electricityOldIndex?: number;
  electricityNewIndex?: number;
  electricityUsage?: number;
  electricityUnitPrice: number;
  electricityAmount: number;
  electricityMeterImageUrl?: string;

  // 3. Nước
  waterCalculationType: WaterCalculationType;
  waterCalculationTypeDisplayName?: string;
  waterOldIndex?: number;
  waterNewIndex?: number;
  waterUsage?: number;
  waterUnitPrice: number;
  waterAmount: number;
  waterMeterImageUrl?: string;

  // 4. Dịch vụ
  internetAmount: number;
  garbageAmount: number;
  parkingCount: number;
  parkingAmount: number;
  serviceAmount: number;
  otherAmount: number;
  otherDescription?: string;

  // 5. Giảm trừ
  discountAmount: number;
  discountReason?: string;

  // 6. Tổng
  totalAmount: number;

  // 7. Thanh toán
  status: InvoiceStatus;
  statusDisplayName: string;
  paymentMethod?: InvoicePaymentMethod;
  paymentMethodDisplayName?: string;
  paymentReference?: string;
  paidAt?: string;
  paidAmount?: number | null;
  paymentNotes?: string;

  notes?: string;
  attachments: InvoiceAttachment[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateInvoicePayload {
  contractId: string;
  billingMonth: number;
  billingYear: number;
  periodStartDate?: string;
  periodEndDate?: string;
  dueDate: string;
  roomRentAmount?: number;

  electricityOldIndex?: number;
  electricityNewIndex?: number;
  electricityUnitPrice?: number;
  electricityMeterImageUrl?: string;

  waterCalculationType?: WaterCalculationType;
  waterOldIndex?: number;
  waterNewIndex?: number;
  waterUsage?: number;
  waterUnitPrice?: number;
  waterMeterImageUrl?: string;

  internetAmount?: number;
  garbageAmount?: number;
  parkingCount?: number;
  parkingAmount?: number;
  serviceAmount?: number;
  otherAmount?: number;
  otherDescription?: string;

  discountAmount?: number;
  discountReason?: string;

  notes?: string;
  isIssued?: boolean;
}

export interface UpdateInvoicePayload {
  periodStartDate?: string;
  periodEndDate?: string;
  dueDate: string;
  roomRentAmount?: number;

  electricityOldIndex?: number;
  electricityNewIndex?: number;
  electricityUnitPrice?: number;
  electricityMeterImageUrl?: string;

  waterCalculationType?: WaterCalculationType;
  waterOldIndex?: number;
  waterNewIndex?: number;
  waterUsage?: number;
  waterUnitPrice?: number;
  waterMeterImageUrl?: string;

  internetAmount?: number;
  garbageAmount?: number;
  parkingCount?: number;
  parkingAmount?: number;
  serviceAmount?: number;
  otherAmount?: number;
  otherDescription?: string;

  discountAmount?: number;
  discountReason?: string;

  notes?: string;
  isIssued?: boolean;
}

export interface ConfirmPaymentPayload {
  paymentMethod: 'CASH' | 'BANK_TRANSFER';
  paidAmount: number;
  paymentNotes?: string;
}

export interface PreviousMeterIndexes {
  contractId: string;
  previousMonth?: number;
  previousYear?: number;
  electricityIndex?: number;
  electricityUnitPrice?: number;
  waterIndex?: number;
  waterUnitPrice?: number;
  waterCalculationType?: WaterCalculationType;
  monthlyRent?: number;
  internetAmount?: number;
  garbageAmount?: number;
  serviceAmount?: number;
}

export interface VnpayInvoicePaymentResponse {
  paymentUrl: string;
  paymentReference: string;
  amount: number;
  expiresAt: string;
}
