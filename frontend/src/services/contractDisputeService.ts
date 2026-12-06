import { api } from './api';
import type {
  DisputeSummary,
  DisputeDetail,
  DisputeAttachment,
  CreateDisputePayload,
  RespondDisputePayload,
  MediateDisputePayload,
  DisputeStatus,
  DisputeType,
} from '../types/dispute';
import type { PageResponse } from './roomService';

export const contractDisputeService = {
  async getDisputesByContract(contractId: string): Promise<DisputeSummary[]> {
    const res = await api.get<DisputeSummary[]>(`/contracts/${contractId}/disputes`);
    return res.data;
  },

  async getDisputeDetail(contractId: string, disputeId: string): Promise<DisputeDetail> {
    const res = await api.get<DisputeDetail>(`/contracts/${contractId}/disputes/${disputeId}`);
    return res.data;
  },

  async createDispute(contractId: string, payload: CreateDisputePayload): Promise<DisputeDetail> {
    const res = await api.post<DisputeDetail>(`/contracts/${contractId}/disputes`, payload);
    return res.data;
  },

  async postMessage(contractId: string, disputeId: string, payload: RespondDisputePayload): Promise<DisputeDetail> {
    const res = await api.post<DisputeDetail>(`/contracts/${contractId}/disputes/${disputeId}/messages`, payload);
    return res.data;
  },

  async uploadAttachment(contractId: string, disputeId: string, file: File, messageId?: string): Promise<DisputeAttachment> {
    const formData = new FormData();
    formData.append('file', file);
    if (messageId) formData.append('messageId', messageId);

    const token = localStorage.getItem('accessToken');
    const response = await fetch(`/api/v1/contracts/${contractId}/disputes/${disputeId}/attachments`, {
      method: 'POST',
      headers: {
        Authorization: token ? `Bearer ${token}` : '',
      },
      body: formData,
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.message || 'Không thể tải lên tập tin đính kèm.');
    }
    const json = await response.json();
    return json.data;
  },

  async requestMediation(contractId: string, disputeId: string, reason?: string): Promise<DisputeDetail> {
    const res = await api.post<DisputeDetail>(`/contracts/${contractId}/disputes/${disputeId}/request-mediation`, { reason });
    return res.data;
  },

  async cancelDispute(contractId: string, disputeId: string, reason?: string): Promise<DisputeDetail> {
    const res = await api.post<DisputeDetail>(`/contracts/${contractId}/disputes/${disputeId}/cancel`, { reason });
    return res.data;
  },

  async getMyDisputes(page = 0, size = 10, status?: DisputeStatus): Promise<PageResponse<DisputeSummary>> {
    const res = await api.get<PageResponse<DisputeSummary>>(`/disputes/mine?page=${page}&size=${size}${status ? `&status=${status}` : ''}`);
    return res.data;
  },

  async getAllDisputesAdmin(page = 0, size = 10, status?: DisputeStatus, type?: DisputeType): Promise<PageResponse<DisputeSummary>> {
    let url = `/disputes/admin?page=${page}&size=${size}`;
    if (status) url += `&status=${status}`;
    if (type) url += `&type=${type}`;
    const res = await api.get<PageResponse<DisputeSummary>>(url);
    return res.data;
  },

  async adminMediate(contractId: string, disputeId: string, payload: MediateDisputePayload): Promise<DisputeDetail> {
    const res = await api.post<DisputeDetail>(`/disputes/admin/${contractId}/${disputeId}/mediate`, payload);
    return res.data;
  },
};
