import { useAppDialog } from '../context/appDialogContext';
import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  FileText,
  PlusCircle,
  Clock,
  CheckCircle,
  AlertTriangle,
  Eye,
} from 'lucide-react';
import { summarizeInvoices } from '../utils/invoiceBilling';
import { invoiceService, type InvoicePage } from '../services/invoiceService';
import { contractService } from '../services/contractService';
import type { Contract } from '../types/contract';
import { useAuth } from '../context/AuthContext';
import type { InvoiceDetail, InvoiceStatus } from '../types/invoice';
import { InvoiceDetailModal } from '../components/InvoiceDetailModal';
import { CreateInvoiceModal } from '../components/CreateInvoiceModal';
import { notificationService } from '../services/notificationService';
import './InvoicesPage.css';

export const InvoicesPage: React.FC = () => {
  const { showNotice } = useAppDialog();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedContractId = searchParams.get('contractId') || '';

  useEffect(() => {
    notificationService.markTypeAsRead('INVOICE').then(() => {
      window.dispatchEvent(new Event('smartrental:notifications-updated'));
    }).catch(() => {});
  }, []);

  const [contracts, setContracts] = useState<Contract[]>([]);
  const [contractError, setContractError] = useState(false);
  const [selectedStatus, setSelectedStatus] = useState<InvoiceStatus | ''>('');
  const [selectedMonth, setSelectedMonth] = useState<number | ''>('');
  const [selectedYear, setSelectedYear] = useState<number | ''>('');
  const [page, setPage] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: InvoicePage; error?: string }>();
  const role = user?.role;
  const isLandlord = role === 'LANDLORD' || role === 'ADMIN';
  const [activeInvoiceDetail, setActiveInvoiceDetail] = useState<InvoiceDetail | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<InvoiceDetail | null>(null);

  const key = JSON.stringify([user?.id, role, selectedContractId, selectedMonth, selectedYear, selectedStatus, page, refresh]);
  const loading = result?.key !== key;
  const data = loading ? undefined : result?.data;
  const error = loading ? undefined : result?.error;
  const invoices = data?.content ?? [];

  useEffect(() => {
    let current = true;
    invoiceService.getMyInvoices(
      page, 20, selectedContractId || undefined, selectedStatus || undefined,
      selectedMonth || undefined, selectedYear || undefined
    ).then(response => {
      if (!current) return;
      if (page > 0 && page >= response.totalPages) {
        setPage(Math.max(0, response.totalPages - 1));
        return;
      }
      setResult({ key, data: response });
    }).catch((err: unknown) => {
      if (current) setResult({ key, error: err instanceof Error ? err.message : 'Không thể tải danh sách hóa đơn.' });
    });
    return () => { current = false; };
  }, [key, page, selectedContractId, selectedStatus, selectedMonth, selectedYear]);

  useEffect(() => {
    if (!role) return;
    let current = true;
    const fetchPage = role === 'ADMIN' ? contractService.getAllContractsAdmin
      : role === 'LANDLORD' ? contractService.getMyLandlordContracts : contractService.getMyTenantContracts;
    async function loadContracts() {
      const items: Contract[] = [];
      for (let index = 0; current; index++) {
        const response = await fetchPage(index, 50, 'ACTIVE');
        items.push(...response.content);
        if (index + 1 >= response.totalPages || !response.content.length) break;
      }
      if (current) {
        setContracts(items);
        setContractError(false);
      }
    }
    loadContracts().catch(() => { if (current) setContractError(true); });
    return () => { current = false; };
  }, [role, user?.id]);

  const handleOpenDetail = async (id: string) => {
    try {
      const detail = await invoiceService.getInvoiceDetail(id);
      setActiveInvoiceDetail(detail);
    } catch (err: unknown) {
      void showNotice({ title: 'Chưa tải được hóa đơn', message: err instanceof Error ? err.message : 'Vui lòng thử lại.', tone: 'error' });
    }
  };

  const handleEditInvoice = (inv: InvoiceDetail) => {
    setActiveInvoiceDetail(null);
    setEditingInvoice(inv);
    setShowCreateModal(true);
  };

  const totals = data?.totals;
  const { count, pendingAmount, receivedAmount } = summarizeInvoices(totals);
  const tabs: [InvoiceStatus | '', string][] = [
    ['', 'Tất cả'], ['ISSUED', 'Chờ thanh toán'], ['PAID', 'Đã thanh toán'], ['OVERDUE', 'Quá hạn'],
  ];
  if (totals?.REVIEW || selectedStatus === 'REVIEW') tabs.push(['REVIEW', 'Cần đối soát']);
  if (isLandlord) tabs.push(['DRAFT', 'Bản nháp']);
  tabs.push(['CANCELLED', 'Đã hủy']);
  const latestYear = new Date().getFullYear() + 1;

  const formatVND = (num: number) => num.toLocaleString('vi-VN') + ' ₫';

  return (
    <div className="invoices-page-container">
      {/* Header */}
      <div className="invoices-header-banner">
        <div>
          <h1 className="invoices-page-title">Quản lý Hóa đơn & Tiền trọ định kỳ</h1>
          <p className="invoices-page-desc">
            Theo dõi, tính toán chỉ số điện nước, phí dịch vụ và thanh toán tiền phòng hàng tháng
          </p>
        </div>

        {isLandlord && (
          <button
            className="btn btn-primary"
            onClick={() => {
              setEditingInvoice(null);
              setShowCreateModal(true);
            }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 18px', borderRadius: 10, fontSize: '0.92rem' }}
          >
            <PlusCircle size={18} /> + Lập hóa đơn mới
          </button>
        )}
      </div>

      {error && (
        <div style={{ margin: '0 0 20px 0', padding: '12px 16px', background: '#fee2e2', color: '#b91c1c', borderRadius: 10, fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: 8 }}>
          <AlertTriangle size={18} />
          <span>{error}</span>
        </div>
      )}

      {totals?.REVIEW && (
        <div className="invoice-review" role="status">
          {totals.REVIEW.count} hóa đơn cần đối soát. Tổng đã thu chỉ cộng số tiền thực tế đã ghi nhận.
        </div>
      )}
      <div className="invoices-stats-grid">
        <div className="invoices-stat-card">
          <div className="invoices-stat-icon pending">
            <Clock size={24} />
          </div>
          <div>
            <div className="invoices-stat-val">{totals ? formatVND(pendingAmount) : '—'}</div>
            <div className="invoices-stat-label">Chờ thanh toán</div>
          </div>
        </div>

        <div className="invoices-stat-card">
          <div className="invoices-stat-icon paid">
            <CheckCircle size={24} />
          </div>
          <div>
            <div className="invoices-stat-val">{totals ? formatVND(receivedAmount) : '—'}</div>
            <div className="invoices-stat-label">{isLandlord ? 'Đã thu' : 'Đã nộp'}</div>
          </div>
        </div>

        <div className="invoices-stat-card">
          <div className="invoices-stat-icon overdue">
            <AlertTriangle size={24} />
          </div>
          <div>
            <div className="invoices-stat-val">{totals ? totals.OVERDUE?.count ?? 0 : '—'}</div>
            <div className="invoices-stat-label">Hóa đơn quá hạn đóng tiền</div>
          </div>
        </div>

        <div className="invoices-stat-card">
          <div className="invoices-stat-icon total">
            <FileText size={24} />
          </div>
          <div>
            <div className="invoices-stat-val">{totals ? count : '—'}</div>
            <div className="invoices-stat-label">Tổng số hóa đơn</div>
          </div>
        </div>
      </div>

      {/* Filter bar */}
      <div className="invoices-filter-bar">
        <div className="invoices-tabs">
          {tabs.map(([status, label]) => (
            <button
              type="button"
              key={status}
              className={selectedStatus === status ? 'invoices-tab-btn active' : 'invoices-tab-btn'}
              aria-pressed={selectedStatus === status}
              onClick={() => { setSelectedStatus(status); setPage(0); }}
            >
              {label}{totals && status && ` (${totals[status]?.count ?? 0})`}
            </button>
          ))}
        </div>

        {contractError && <span role="alert">Chưa tải được danh sách hợp đồng.</span>}
        <div className="invoices-date-filters">
          {(contracts.length > 0 || selectedContractId) && (
            <select
              className="invoices-date-select"
              aria-label="Lọc theo hợp đồng"
              value={selectedContractId}
              onChange={(e) => {
                const val = e.target.value;
                setPage(0);
                if (val) {
                  setSearchParams({ contractId: val });
                } else {
                  setSearchParams({});
                }
              }}
              style={{ minWidth: 200, maxWidth: 280 }}
            >
              <option value="">Tất cả hợp đồng / phòng</option>
              {selectedContractId && !contracts.some(c => c.id === selectedContractId) && (
                <option value={selectedContractId}>Hợp đồng đang xem</option>
              )}
              {contracts.map((c) => (
                <option key={c.id} value={c.id}>
                  {[c.roomTitle || c.room?.title, c.contractCode, isLandlord
                    ? c.tenantName || c.tenant?.fullName
                    : c.landlordName || c.landlord?.fullName].filter(Boolean).join(' · ')}
                </option>
              ))}
            </select>
          )}

          <select
            className="invoices-date-select"
            aria-label="Lọc theo tháng"
            value={selectedMonth}
            onChange={(e) => { setPage(0); setSelectedMonth(e.target.value ? Number(e.target.value) : ''); }}
          >
            <option value="">Tất cả các tháng</option>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>Tháng {m}</option>
            ))}
          </select>

          <select
            className="invoices-date-select"
            aria-label="Lọc theo năm"
            value={selectedYear}
            onChange={(e) => { setPage(0); setSelectedYear(e.target.value ? Number(e.target.value) : ''); }}
          >
            <option value="">Tất cả năm</option>
            {Array.from({ length: latestYear - 2019 }, (_, i) => latestYear - i).map(year => (
              <option key={year} value={year}>Năm {year}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Invoices List / Table */}
      <div className="invoices-table-card">
        {loading ? (
          <div style={{ textAlign: 'center', padding: '40px 20px', color: '#64748b' }}>
            Đang tải dữ liệu hóa đơn...
          </div>
        ) : error ? (
          <button className="btn btn-outline" onClick={() => setRefresh(n => n + 1)}>Thử tải lại</button>
        ) : invoices.length === 0 ? (
          <div className="invoices-empty-state">
            <div className="invoices-empty-icon">
              <FileText size={32} />
            </div>
            <h3 style={{ margin: '0 0 6px 0', color: '#1e293b' }}>Chưa có hóa đơn nào</h3>
            <p style={{ margin: 0, fontSize: '0.88rem' }}>
              Không tìm thấy hóa đơn phù hợp với bộ lọc hiện tại.
            </p>
          </div>
        ) : (
          <table className="invoices-table">
            <thead>
              <tr>
                <th>Mã hóa đơn</th>
                <th>Phòng & Hợp đồng</th>
                <th>Đối tác</th>
                <th>Kỳ thu phí</th>
                <th>Hạn nộp</th>
                <th>Tổng thanh toán</th>
                <th>Trạng thái</th>
                <th style={{ textAlign: 'right' }}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv) => (
                <tr key={inv.id}>
                  <td>
                    <span className="invoices-code-link" onClick={() => handleOpenDetail(inv.id)}>
                      {inv.invoiceCode}
                    </span>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{inv.roomTitle}</div>
                    <div style={{ fontSize: '0.8rem', color: '#64748b' }}>Mã HĐ: {inv.contractCode}</div>
                  </td>
                  <td>
                    <div>{isLandlord ? `Khách: ${inv.tenantName}` : `Chủ nhà: ${inv.landlordName}`}</div>
                  </td>
                  <td>
                    <strong>Tháng {inv.billingMonth}/{inv.billingYear}</strong>
                  </td>
                  <td>
                    <span style={{ color: inv.status === 'OVERDUE' ? '#dc2626' : 'inherit' }}>
                      {inv.dueDate}
                    </span>
                  </td>
                  <td>
                    <strong style={{ color: '#0f172a', fontSize: '0.98rem' }}>
                      {formatVND(inv.totalAmount)}
                    </strong>
                  </td>
                  <td>
                    <span className={`invoice-badge-status invoice-badge-${inv.status}`}>
                      {inv.statusDisplayName}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <button
                      className="btn btn-outline"
                      onClick={() => handleOpenDetail(inv.id)}
                      style={{ padding: '6px 12px', fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    >
                      <Eye size={14} /> Chi tiết
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {data && data.totalPages > 1 && (
        <nav aria-label="Phân trang hóa đơn" className="invoices-pagination">
          <button className="btn btn-outline" type="button" disabled={page === 0}
            onClick={() => setPage(page - 1)}>Trang trước</button>
          <span aria-live="polite">Trang {page + 1} / {data.totalPages} · {data.totalElements} hóa đơn</span>
          <button className="btn btn-outline" type="button" disabled={page + 1 >= data.totalPages}
            onClick={() => setPage(page + 1)}>Trang sau</button>
        </nav>
      )}

      {/* Detail Modal */}
      {activeInvoiceDetail && (
        <InvoiceDetailModal
          invoice={activeInvoiceDetail}
          currentUserRole={user?.role}
          currentUserId={user?.id}
          onClose={() => setActiveInvoiceDetail(null)}
          onRefresh={(updated) => {
            setActiveInvoiceDetail(current => current?.id === updated.id ? updated : current);
            setRefresh(n => n + 1);
          }}
          onEdit={handleEditInvoice}
        />
      )}

      {/* Create / Edit Modal */}
      {showCreateModal && (
        <CreateInvoiceModal
          contracts={contracts}
          initialContractId={contracts.find(c => c.id === selectedContractId)?.id}
          editInvoice={editingInvoice}
          onClose={() => {
            setShowCreateModal(false);
            setEditingInvoice(null);
          }}
          onSuccess={async (created) => {
            setShowCreateModal(false);
            setEditingInvoice(null);
            setPage(0);
            setRefresh(n => n + 1);
            setActiveInvoiceDetail(created);
          }}
        />
      )}
    </div>
  );
};

export default InvoicesPage;
