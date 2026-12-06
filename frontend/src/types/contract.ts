export type ContractStatus = 
  | 'PENDING' 
  | 'AWAITING_DEPOSIT'
  | 'AWAITING_SIGNATURES'
  | 'SIGNING_EXPIRED'
  | 'ACTIVE' 
  | 'REJECTED' 
  | 'EXPIRED' 
  | 'TERMINATED' 
  | 'CANCELLED';

export interface ContractRoomSummary {
  id: string;
  title: string;
  address: string;
  district: string;
  city?: string;
  price?: number;
  primaryImageUrl?: string;
}

export interface ContractUserSummary {
  id: string;
  fullName: string;
  email: string;
  phoneNumber?: string;
  avatarUrl?: string;
}

export interface Contract {
  closureRequests?: ClosureRequest[];
  agreedEndDate?: string;
  terminatedAt?: string;
  requestCode?: string;
  depositDeadline?: string;
  depositPaidAt?: string;
  paymentReference?: string;
  formalizedAt?: string;
  tenantSignedAt?: string;
  landlordSignedAt?: string;
  activatedAt?: string;
  signatureDeadline?: string;
  paymentDueDay?: number;
  documentHash?: string;
  tenantSignatureSandbox?: boolean;
  landlordSignatureSandbox?: boolean;
  documentContent?: string;
  tenantSignature?: string;
  landlordSignature?: string;
  tenantSignTxnId?: string;
  landlordSignTxnId?: string;
  tenantCertSerial?: string;
  landlordCertSerial?: string;
  id: string;
  contractCode?: string;
  contractNumber?: string;

  // Room fields (from backend ContractResponse)
  roomId?: string;
  roomTitle?: string;
  roomAddress?: string;
  roomDistrict?: string;
  roomWard?: string;
  roomCity?: string;
  roomArea?: number;
  roomAmenities?: string[];
  primaryImageUrl?: string;
  room?: ContractRoomSummary;

  // Tenant fields
  tenantId?: string;
  tenantName?: string;
  tenantEmail?: string;
  tenantPhone?: string;
  tenantIdCardNumber?: string;
  tenantIdCardAddress?: string;
  tenantIdCardIssueDate?: string;
  tenant?: ContractUserSummary;

  // Landlord fields
  landlordId?: string;
  landlordName?: string;
  landlordEmail?: string;
  landlordPhone?: string;
  landlordIdCardNumber?: string;
  landlordIdCardAddress?: string;
  landlordIdCardIssueDate?: string;
  landlord?: ContractUserSummary;

  // Duration & Finance
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  monthlyRent: number;
  depositAmount: number;
  terms?: string;
  status: ContractStatus;
  cancellationReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateContractRequest {
  roomId: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  depositAmount: number;
  terms?: string;
}

export interface UpdateContractStatusRequest {
  status: ContractStatus;
  reason?: string;
}

export type ClosureRefund = 'FULL' | 'PARTIAL' | 'NONE';
export interface ClosureRequest {
  requestId: string;
  kind: 'CANCELLATION' | 'EARLY_TERMINATION';
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'COMPLETED' | 'LAPSED';
  requestedBy: string;
  reason: string;
  requestedEndDate?: string;
  refundType: ClosureRefund;
  refundAmount: number;
  settlementNote: string;
  requestedAt: string;
  respondedBy?: string;
  respondedAt?: string;
  responseReason?: string;
  completedAt?: string;
}
export interface CreateClosureRequest {
  reason: string;
  requestedEndDate?: string;
  refundType: ClosureRefund;
  refundAmount: number;
  settlementNote: string;
}

export interface ContractActivityLog {
  id: string;
  contractId: string;
  actorId?: string;
  actorName: string;
  actorRole: string;
  actionType: string;
  title: string;
  description?: string;
  metadataJson?: string;
  createdAt: string;
}

export interface ContractFinancialSummary {
  contractId: string;
  contractCode: string;
  monthlyRent: number;
  depositAmount: number;
  depositStatus: string;
  depositPaidAt?: string;
  paymentReference?: string;
  totalInvoicesCount: number;
  paidInvoicesCount: number;
  unpaidInvoicesCount: number;
  totalInvoiceAmount: number;
  totalPaidInvoiceAmount: number;
  totalRemainingInvoiceAmount: number;
  totalPayable: number;
  totalPaid: number;
  totalDebt: number;
  nextPaymentDueDate?: string;
  invoices: any[];
}
