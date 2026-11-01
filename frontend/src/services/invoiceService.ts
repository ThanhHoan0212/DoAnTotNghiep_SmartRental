import { api } from './api';
import type {
  InvoiceSummary,
  InvoiceDetail,
  InvoiceAttachment,
  CreateInvoicePayload,
  UpdateInvoicePayload,
  ConfirmPaymentPayload,
  PreviousMeterIndexes,
  VnpayInvoicePaymentResponse,
  InvoiceStatus,
} from '../types/invoice';
import type { PageResponse } from './roomService';

export type { InvoiceDetail, InvoiceSummary, InvoiceStatus } from '../types/invoice';

export const invoiceService = {
  async createInvoice(payload: CreateInvoicePayload): Promise<InvoiceDetail> {
    const res = await api.post<InvoiceDetail>('/invoices', payload);
    return res.data;
  },

  async updateInvoice(id: string, payload: UpdateInvoicePayload): Promise<InvoiceDetail> {
    const res = await api.put<InvoiceDetail>(`/invoices/${id}`, payload);
    return res.data;
  },

  async issueInvoice(id: string): Promise<InvoiceDetail> {
    const res = await api.post<InvoiceDetail>(`/invoices/${id}/issue`);
    return res.data;
  },

  async cancelInvoice(id: string, reason?: string): Promise<InvoiceDetail> {
    const res = await api.post<InvoiceDetail>(`/invoices/${id}/cancel`, { reason });
    return res.data;
  },

  async confirmManualPayment(id: string, payload: ConfirmPaymentPayload): Promise<InvoiceDetail> {
    const res = await api.post<InvoiceDetail>(`/invoices/${id}/confirm-manual-payment`, payload);
    return res.data;
  },

  async getInvoiceDetail(id: string): Promise<InvoiceDetail> {
    const res = await api.get<InvoiceDetail>(`/invoices/${id}`);
    return res.data;
  },

  async getMyInvoices(
    page = 0,
    size = 10,
    contractId?: string,
    status?: InvoiceStatus,
    month?: number,
    year?: number
  ): Promise<PageResponse<InvoiceSummary>> {
    let url = `/invoices/mine?page=${page}&size=${size}`;
    if (contractId) url += `&contractId=${contractId}`;
    if (status) url += `&status=${status}`;
    if (month) url += `&month=${month}`;
    if (year) url += `&year=${year}`;
    const res = await api.get<PageResponse<InvoiceSummary>>(url);
    return res.data;
  },

  async getAllInvoicesAdmin(
    page = 0,
    size = 10,
    contractId?: string,
    status?: InvoiceStatus,
    month?: number,
    year?: number
  ): Promise<PageResponse<InvoiceSummary>> {
    let url = `/invoices/admin/all?page=${page}&size=${size}`;
    if (contractId) url += `&contractId=${contractId}`;
    if (status) url += `&status=${status}`;
    if (month) url += `&month=${month}`;
    if (year) url += `&year=${year}`;
    const res = await api.get<PageResponse<InvoiceSummary>>(url);
    return res.data;
  },

  async getInvoicesByContract(contractId: string): Promise<InvoiceSummary[]> {
    const res = await api.get<InvoiceSummary[]>(`/contracts/${contractId}/invoices`);
    return res.data;
  },

  async getPreviousMeterIndexes(contractId: string): Promise<PreviousMeterIndexes> {
    const res = await api.get<PreviousMeterIndexes>(`/contracts/${contractId}/invoices/previous-indexes`);
    return res.data;
  },

  async createVnpayPayment(id: string): Promise<VnpayInvoicePaymentResponse> {
    const res = await api.post<VnpayInvoicePaymentResponse>(`/invoices/${id}/vnpay`);
    return res.data;
  },

  async confirmVnpayPaymentSandbox(id: string, paymentReference?: string): Promise<InvoiceDetail> {
    const res = await api.post<InvoiceDetail>(`/invoices/${id}/vnpay/sandbox-confirm`, { paymentReference });
    return res.data;
  },

  async confirmVnpayPaymentSandboxByReference(reference: string): Promise<InvoiceDetail> {
    const res = await api.post<InvoiceDetail>(`/invoices/vnpay/sandbox-confirm-ref/${reference}`);
    return res.data;
  },

  async processVnpayReturn(fields: Record<string, string>): Promise<InvoiceDetail> {
    const res = await api.post<InvoiceDetail>('/invoices/vnpay/return', fields);
    return res.data;
  },

  async getInvoiceByPaymentReference(reference: string): Promise<InvoiceDetail> {
    const res = await api.get<InvoiceDetail>(`/invoices/vnpay/status/${reference}`);
    return res.data;
  },

  async uploadAttachment(id: string, file: File, attachmentType = 'METER_IMAGE'): Promise<InvoiceAttachment> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('attachmentType', attachmentType);

    const token = localStorage.getItem('accessToken');
    const response = await fetch(`/api/v1/invoices/${id}/attachments`, {
      method: 'POST',
      headers: {
        Authorization: token ? `Bearer ${token}` : '',
      },
      body: formData,
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.message || 'Không thể tải lên hình ảnh công tơ.');
    }
    const json = await response.json();
    return json.data;
  },
};
