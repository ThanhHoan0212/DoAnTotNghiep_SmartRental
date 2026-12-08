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
import { invoiceService } from '../services/invoiceService';
import { contractService } from '../services/contractService';
import type { Contract } from '../types/contract';
import { useAuth } from '../context/AuthContext';
import type { InvoiceSummary, InvoiceDetail, InvoiceStatus } from '../types/invoice';
import { InvoiceDetailModal } from '../components/InvoiceDetailModal';
import { CreateInvoiceModal } from '../components/CreateInvoiceModal';
import { notificationService } from '../services/notificationService';
import './InvoicesPage.css';

export const InvoicesPage: React.FC = () => {
  const { showNotice } = useAppDialog();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialContractId = searchParams.get('contractId') || '';

  useEffect(() => {
    notificationService.markTypeAsRead('INVOICE').then(() => {
      window.dispatchEvent(new Event('smartrental:notifications-updated'));
    }).catch(() => {});
  }, []);

  const [invoices, setInvoices] = useState<InvoiceSummary[]>([]);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [selectedContractId, setSelectedContractId] = useState<string>(initialContractId);
  const [selectedStatus, setSelectedStatus] = useState<InvoiceStatus | ''>('');
  const [selectedMonth, setSelectedMonth] = useState<number | ''>('');
  const [selectedYear, setSelectedYear] = useState<number | ''>('');

  // Modals
  const [activeInvoiceDetail, setActiveInvoiceDetail] = useState<InvoiceDetail | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<InvoiceDetail | null>(null);

  const isLandlord = user?.role === 'LANDLORD' || user?.role === 'ADMIN';

  const fetchInvoices = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await invoiceService.getMyInvoices(
        0,
        50,
        selectedContractId || undefined,
        selectedStatus || undefined,
        selectedMonth !== '' ? selectedMonth : undefined,
        selectedYear !== '' ? selectedYear : undefined
      );
      setInvoices(res.content || []);
    } catch (err: any) {
      setError(err.message || 'Không thể tải danh sách hóa đơn.');
    } finally {
      setLoading(false);
    }
  };

  const fetchContracts = async () => {
    try {
      if (user?.role === 'LANDLORD') {
        const res = await contractService.getMyLandlordContracts(0, 50, 'ACTIVE');
        setContracts(res.content || []);
      } else if (user?.role === 'ADMIN') {
        const res = await contractService.getAllContractsAdmin(0, 50, 'ACTIVE');
        setContracts(res.content || []);
      }
    } catch (err) {
      console.log('Error fetching active contracts:', err);
    }
  };

  useEffect(() => {
    fetchInvoices();
  }, [selectedContractId, selectedStatus, selectedMonth, selectedYear]);

  useEffect(() => {
    if (isLandlord) {
      fetchContracts();
    }
  }, [user]);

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

  // Calculations for Stats
  const totalInvoicesCount = invoices.length;
  const pendingInvoices = invoices.filter((i) => i.status === 'ISSUED');
  const paidInvoices = invoices.filter((i) => i.status === 'PAID');
  const overdueInvoices = invoices.filter((i) => i.status === 'OVERDUE');

  const pendingAmount = pendingInvoices.reduce((sum, i) => sum + i.totalAmount, 0);
  const paidAmount = paidInvoices.reduce((sum, i) => sum + i.totalAmount, 0);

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

      {/* Stats Cards */}
      <div className="invoices-stats-grid">
        <div className="invoices-stat-card">
          <div className="invoices-stat-icon pending">
            <Clock size={24} />
          </div>
          <div>
            <div className="invoices-stat-val">{formatVND(pendingAmount)}</div>
            <div className="invoices-stat-label">Chờ thanh toán ({pendingInvoices.length} hóa đơn)</div>
          </div>
        </div>

        <div className="invoices-stat-card">
          <div className="invoices-stat-icon paid">
            <CheckCircle size={24} />
          </div>
          <div>
            <div className="invoices-stat-val">{formatVND(paidAmount)}</div>
            <div className="invoices-stat-label">Đã thu / đã nộp ({paidInvoices.length} hóa đơn)</div>
          </div>
        </div>

        <div className="invoices-stat-card">
          <div className="invoices-stat-icon overdue">
            <AlertTriangle size={24} />
          </div>
          <div>
            <div className="invoices-stat-val">{overdueInvoices.length}</div>
            <div className="invoices-stat-label">Hóa đơn quá hạn đóng tiền</div>
          </div>
        </div>

        <div className="invoices-stat-card">
          <div className="invoices-stat-icon total">
            <FileText size={24} />
          </div>
          <div>
            <div className="invoices-stat-val">{totalInvoicesCount}</div>
            <div className="invoices-stat-label">Tổng số hóa đơn lưu vết</div>
          </div>
        </div>
      </div>

      {/* Filter bar */}
      <div className="invoices-filter-bar">
        <div className="invoices-tabs">
          <button
            className={`invoices-tab-btn ${selectedStatus === '' ? 'active' : ''}`}
            onClick={() => setSelectedStatus('')}
          >
            Tất cả
          </button>
          <button
            className={`invoices-tab-btn ${selectedStatus === 'ISSUED' ? 'active' : ''}`}
            onClick={() => setSelectedStatus('ISSUED')}
          >
            Chờ thanh toán ({pendingInvoices.length})
          </button>
          <button
            className={`invoices-tab-btn ${selectedStatus === 'PAID' ? 'active' : ''}`}
            onClick={() => setSelectedStatus('PAID')}
          >
            Đã thanh toán ({paidInvoices.length})
          </button>
          <button
            className={`invoices-tab-btn ${selectedStatus === 'OVERDUE' ? 'active' : ''}`}
            onClick={() => setSelectedStatus('OVERDUE')}
          >
            Quá hạn ({overdueInvoices.length})
          </button>
          {isLandlord && (
            <button
              className={`invoices-tab-btn ${selectedStatus === 'DRAFT' ? 'active' : ''}`}
              onClick={() => setSelectedStatus('DRAFT')}
            >
              Bản nháp
            </button>
          )}
          <button
            className={`invoices-tab-btn ${selectedStatus === 'CANCELLED' ? 'active' : ''}`}
            onClick={() => setSelectedStatus('CANCELLED')}
          >
            Đã hủy
          </button>
        </div>

        <div className="invoices-date-filters">
          {contracts.length > 0 && (
            <select
              className="invoices-date-select"
              value={selectedContractId}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedContractId(val);
                if (val) {
                  setSearchParams({ contractId: val });
                } else {
                  setSearchParams({});
                }
              }}
              style={{ minWidth: 200, maxWidth: 280 }}
            >
              <option value="">Tất cả hợp đồng / phòng</option>
              {contracts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.room?.title || c.contractCode} ({c.tenant?.fullName || 'Khách thuê'})
                </option>
              ))}
            </select>
          )}

          <select
            className="invoices-date-select"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value === '' ? '' : Number(e.target.value))}
          >
            <option value="">Tất cả các tháng</option>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>Tháng {m}</option>
            ))}
          </select>

          <select
            className="invoices-date-select"
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value === '' ? '' : Number(e.target.value))}
          >
            <option value="">Tất cả năm</option>
            <option value="2026">Năm 2026</option>
            <option value="2025">Năm 2025</option>
          </select>
        </div>
      </div>

      {/* Invoices List / Table */}
      <div className="invoices-table-card">
        {loading ? (
          <div style={{ textAlign: 'center', padding: '40px 20px', color: '#64748b' }}>
            Đang tải dữ liệu hóa đơn...
          </div>
        ) : invoices.length === 0 ? (
          <div className="invoices-empty-state">
            <div className="invoices-empty-icon">
              <FileText size={32} />
            </div>
            <h3 style={{ margin: '0 0 6px 0', color: '#1e293b' }}>Chưa có hóa đơn nào</h3>
            <p style={{ margin: 0, fontSize: '0.88rem' }}>
              {isLandlord
                ? 'Nhấn vào "+ Lập hóa đơn mới" ở góc phải để tạo phiếu thu tiền phòng đầu tiên.'
                : 'Hiện tại bạn chưa có hóa đơn tiền trọ nào cần thanh toán.'}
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

      {/* Detail Modal */}
      {activeInvoiceDetail && (
        <InvoiceDetailModal
          invoice={activeInvoiceDetail}
          currentUserRole={user?.role}
          currentUserId={user?.id}
          onClose={() => setActiveInvoiceDetail(null)}
          onRefresh={async () => {
            await fetchInvoices();
            if (activeInvoiceDetail) {
              const updated = await invoiceService.getInvoiceDetail(activeInvoiceDetail.id);
              setActiveInvoiceDetail(updated);
            }
          }}
          onEdit={handleEditInvoice}
        />
      )}

      {/* Create / Edit Modal */}
      {showCreateModal && (
        <CreateInvoiceModal
          contracts={contracts}
          editInvoice={editingInvoice}
          onClose={() => {
            setShowCreateModal(false);
            setEditingInvoice(null);
          }}
          onSuccess={async (created) => {
            setShowCreateModal(false);
            setEditingInvoice(null);
            await fetchInvoices();
            setActiveInvoiceDetail(created);
          }}
        />
      )}
    </div>
  );
};

export default InvoicesPage;
