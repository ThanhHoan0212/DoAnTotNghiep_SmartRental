import type { Contract } from './contract';

export interface SmartCaCapabilities {
  sandbox: boolean;
  environment: string;
  ready: boolean;
  message?: string;
  issues?: string[];
}

export interface SmartCaInitiateRequest {
  idCardNumber?: string;
  serialNumber?: string;
}

export interface SmartCaInitiateResponse {
  contractId: string;
  transactionId: string;
  docId: string;
  dataHash: string;
  signerCccd: string;
  signerName: string;
  signerRole: 'TENANT' | 'LANDLORD';
  status: string;
  message: string;
  sandbox: boolean;
  expiresAt: string;
}

export interface SmartCaConfirmRequest {
  transactionId: string;
  sandboxConfirm?: boolean;
}

export interface SmartCaStatusResponse {
  contractId: string;
  transactionId: string;
  status: 'PENDING' | 'SIGNED' | 'REJECTED' | 'FAILED' | 'PENDING_CONFIRMATION' | string;
  certSerial?: string;
  certSubject?: string;
  signedAt?: string;
  signatureValue?: string;
  contractCompleted: boolean;
  verified: boolean;
  sandbox: boolean;
  expiresAt: string;
  message?: string;
  contract?: Contract;
}

export interface SmartCaCertificateInfo {
  serialNumber: string;
  subject: string;
  issuer: string;
  validFrom: string;
  validTo: string;
  status: string;
}
