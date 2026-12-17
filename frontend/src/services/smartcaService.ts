import { api, requestBlob } from './api';
import type {
  SmartCaCertificateInfo,
  SmartCaCapabilities,
  SmartCaConfirmRequest,
  SmartCaInitiateRequest,
  SmartCaInitiateResponse,
  SmartCaStatusResponse,
} from '../types/smartca';

export interface SigningDocumentInfo {
  mode: string;
  signatureCount: number;
  integrityVerified: boolean;
  signaturesVisible?: boolean;
  draftContent?: string;
}

export const smartcaService = {
  async capabilities(): Promise<SmartCaCapabilities> {
    return (await api.get<SmartCaCapabilities>('/smartca/capabilities')).data;
  },
  async current(contractId: string): Promise<SmartCaInitiateResponse | null> {
    return (await api.get<SmartCaInitiateResponse | null>(`/contracts/${contractId}/smartca/current`)).data;
  },
  async cancel(contractId: string, transactionId: string): Promise<SmartCaStatusResponse> {
    return (await api.post<SmartCaStatusResponse>(`/contracts/${contractId}/smartca/cancel/${transactionId}`)).data;
  },
  async documentInfo(contractId: string): Promise<SigningDocumentInfo> {
    return (await api.get<SigningDocumentInfo>(`/contracts/${contractId}/smartca/document/info`)).data;
  },
  async downloadDocument(contractId: string, readingCopy = false) {
    return requestBlob(`/contracts/${contractId}/smartca/document${readingCopy ? '?readingCopy=true' : ''}`);
  },
  /**
   * Khởi tạo giao dịch ký số hợp đồng qua VNPT SmartCA
   */
  async initiate(contractId: string, request?: SmartCaInitiateRequest): Promise<SmartCaInitiateResponse> {
    const res = await api.post<SmartCaInitiateResponse>(`/contracts/${contractId}/smartca/initiate`, request || {});
    return res.data;
  },

  /**
   * Chỉ xác nhận mô phỏng khi máy chủ cho phép. Ký thật xác nhận trên ứng dụng SmartCA.
   */
  async confirm(contractId: string, request: SmartCaConfirmRequest): Promise<SmartCaStatusResponse> {
    const res = await api.post<SmartCaStatusResponse>(`/contracts/${contractId}/smartca/confirm`, request);
    return res.data;
  },

  /**
   * Tra cứu trạng thái giao dịch ký số SmartCA
   */
  async getStatus(contractId: string, transactionId: string): Promise<SmartCaStatusResponse> {
    const res = await api.get<SmartCaStatusResponse>(`/contracts/${contractId}/smartca/status/${transactionId}`);
    return res.data;
  },

  /**
   * Lấy danh sách chứng thư số cá nhân
   */
  async getCertificates(): Promise<SmartCaCertificateInfo[]> {
    const res = await api.get<SmartCaCertificateInfo[]>('/smartca/certificates');
    return res.data;
  },
};
