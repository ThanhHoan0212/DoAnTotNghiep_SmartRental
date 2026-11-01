export type DisputeType =
  | 'DEPOSIT'
  | 'RENT'
  | 'UTILITIES_SERVICES'
  | 'PROPERTY_DAMAGE'
  | 'CONTRACT_BREACH'
  | 'COMMITMENT_VIOLATION'
  | 'HANDOVER_RETURN'
  | 'OTHER';

export type DisputeStatus =
  | 'OPEN'
  | 'RESPONDED'
  | 'NEGOTIATING'
  | 'MEDIATION_REQUESTED'
  | 'IN_MEDIATION'
  | 'RESOLVED'
  | 'UNRESOLVED'
  | 'CANCELLED';

export type DisputeMessageType =
  | 'STATEMENT'
  | 'PROPOSAL'
  | 'MEDIATION_NOTE'
  | 'MEDIATION_MINUTES'
  | 'SYSTEM_LOG';

export type DisputeResolutionType =
  | 'MUTUAL_AGREEMENT'
  | 'MEDIATED_SUCCESS'
  | 'ESCALATED_TO_COURT'
  | 'WITHDRAWN'
  | 'DISMISSED';

export interface DisputeAttachment {
  id: string;
  messageId?: string;
  uploaderId: string;
  uploaderName: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  downloadUrl?: string;
  externalUrl?: string;
  createdAt: string;
}

export interface DisputeMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderEmail: string;
  senderRole: string; // 'CREATOR' | 'RESPONDENT' | 'ADMIN' | 'SYSTEM'
  messageType: DisputeMessageType;
  content: string;
  proposedAmount?: number;
  createdAt: string;
  attachments?: DisputeAttachment[];
}

export interface DisputeSummary {
  id: string;
  disputeCode: string;
  contractId: string;
  contractCode: string;
  roomTitle: string;
  closureRequestId?: string;
  creatorId: string;
  creatorName: string;
  creatorRole: string;
  respondentId: string;
  respondentName: string;
  respondentRole: string;
  disputeType: DisputeType;
  title: string;
  claimAmount?: number;
  status: DisputeStatus;
  resolutionType?: DisputeResolutionType;
  settlementAmount?: number;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
}

export interface DisputeDetail extends DisputeSummary {
  description: string;
  expectedResolution?: string;
  closureRequestKind?: string;
  closureRequestStatus?: string;
  closureRequestReason?: string;
  settlementRecord?: string;
  settlementAgreement?: string;
  mediatorId?: string;
  mediatorName?: string;
  messages: DisputeMessage[];
  attachments: DisputeAttachment[];
}

export interface CreateDisputePayload {
  disputeType: DisputeType;
  title: string;
  description: string;
  claimAmount?: number;
  expectedResolution?: string;
  closureRequestId?: string;
  externalUrls?: string[];
}

export interface RespondDisputePayload {
  content: string;
  messageType?: DisputeMessageType;
  proposedAmount?: number;
  externalUrls?: string[];
}

export interface MediateDisputePayload {
  status: DisputeStatus;
  resolutionType?: DisputeResolutionType;
  noteOrMinutes: string;
  settlementAgreement?: string;
  settlementAmount?: number;
}
