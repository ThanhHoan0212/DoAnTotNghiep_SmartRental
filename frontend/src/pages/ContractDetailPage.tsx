import { canSignContract } from '../utils/contractWorkflow';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, Link, useSearchParams } from 'react-router-dom';
import {
  FileText,
  User,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ExternalLink,
  ShieldCheck,
  Building,
  Scale,
  Receipt,
  Download,
  RefreshCw,
  Printer,
  History,
  ArrowLeft,
  DollarSign,
  AlertCircle,
  CreditCard,
  FileCheck,
  Eye,
  Check,
  Copy,
} from 'lucide-react';

import { useAuth } from '../context/AuthContext';
import { useAppDialog } from '../context/appDialogContext';
import { contractService } from '../services/contractService';
import { invoiceService } from '../services/invoiceService';
import { contractDisputeService } from '../services/contractDisputeService';
import { paymentService } from '../services/paymentService';

import type {
  Contract,
  ContractStatus,
  ContractActivityLog,
  ContractFinancialSummary,
} from '../types/contract';
import type { InvoiceSummary, InvoiceDetail } from '../types/invoice';
import type { DisputeSummary } from '../types/dispute';

import ContractPdfModal from '../components/ContractPdfModal';
import ContractSignatures from '../components/ContractSignatures';
import ContractDocumentModal from '../components/ContractDocumentModal';
import SmartCaSignModal from '../components/SmartCaSignModal';
import ContractClosurePanel from '../components/ContractClosurePanel';
import ContractDisputeModal from '../components/ContractDisputeModal';
import { InvoiceDetailModal } from '../components/InvoiceDetailModal';

import './ContractDetailPage.css';

type TabKey =
  | 'overview'
  | 'payments'
  | 'closure'
  | 'disputes'
  | 'signatures'
  | 'activities'
  | 'documents';

export default function ContractDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { confirmAction, showNotice } = useAppDialog();

  // Tab State
  const tabParam = searchParams.get('tab') as TabKey | null;
  const [activeTab, setActiveTab] = useState<TabKey>(tabParam || 'overview');

  const switchTab = (tab: TabKey) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  // Main Data States
  const [contract, setContract] = useState<Contract | null>(null);
  const [financialSummary, setFinancialSummary] = useState<ContractFinancialSummary | null>(null);
  const [activities, setActivities] = useState<ContractActivityLog[]>([]);
  const [invoices, setInvoices] = useState<InvoiceSummary[]>([]);
  const [disputes, setDisputes] = useState<DisputeSummary[]>([]);

  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [panelBusy, setPanelBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // Modals
  const [showPdfModal, setShowPdfModal] = useState(false);
  const [docModalType, setDocModalType] = useState<
    'CONTRACT' | 'HANDOVER' | 'TERMINATION' | 'DISPUTE_RESOLUTION' | null
  >(null);
  const [showSmartCaModal, setShowSmartCaModal] = useState(false);
  const [showDisputeModal, setShowDisputeModal] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceDetail | null>(null);

  // Filter for activities tab
  const [activityFilter, setActivityFilter] = useState<string>('ALL');

  // Load All Contract Data
  const loadData = useCallback(async (isSilent = false) => {
    if (!id) return;
    if (!isSilent) setLoading(true);
    else setRefreshing(true);
    setError(null);

    try {
      // 1. Fetch Contract Detail
      const contractData = await contractService.getContractDetail(id);
      setContract(contractData);

      // 2. Fetch parallel auxiliary data
      const [finRes, actRes, invRes, dispRes] = await Promise.allSettled([
        contractService.getFinancialSummary(id),
        contractService.getContractActivities(id),
        invoiceService.getInvoicesByContract(id),
        contractDisputeService.getDisputesByContract(id),
      ]);

      setFinancialSummary(finRes.status === 'fulfilled' ? finRes.value : null);
      if (actRes.status === 'fulfilled') setActivities(actRes.value);
      if (invRes.status === 'fulfilled') setInvoices(invRes.value);
      if (dispRes.status === 'fulfilled') setDisputes(dispRes.value);
    } catch (err: unknown) {
      console.error('Lỗi khi tải chi tiết hợp đồng:', err);
      setError(err instanceof Error ? err.message : 'Không thể tải chi tiết hợp đồng');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [id]);

  useEffect(() => {
    const initial = window.setTimeout(() => void loadData(), 0);
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => { window.clearTimeout(initial); window.clearInterval(tick); };
  }, [loadData]);

  // Check roles
  const isLandlord = user?.id === contract?.landlordId;
  const isTenant = user?.id === contract?.tenantId;
  const isAdmin = user?.role === 'ADMIN';
  const hasAccess = isLandlord || isTenant || isAdmin;

  // Formatting helpers
  const formatMoney = (val?: number) => {
    if (val === undefined || val === null) return '0 đ';
    return `${val.toLocaleString('vi-VN')} đ`;
  };

  const formatDate = (val?: string) => {
    if (!val) return '—';
    try {
      return new Date(val).toLocaleDateString('vi-VN');
    } catch {
      return val;
    }
  };

  const formatDateTime = (val?: string) => {
    if (!val) return '—';
    try {
      return new Date(val).toLocaleString('vi-VN');
    } catch {
      return val;
    }
  };

  const copyContractCode = () => {
    if (!contract) return;
    const code = contract.contractCode || contract.contractNumber || contract.id;
    navigator.clipboard.writeText(code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  // Status Badge Helper
  const renderStatusBadge = (status?: ContractStatus) => {
    switch (status) {
      case 'PENDING':
        return <span className="status-badge status-pending"><Clock size={13} /> Chờ duyệt</span>;
      case 'AWAITING_DEPOSIT':
        return <span className="status-badge status-pending"><Clock size={13} /> Chờ đặt cọc</span>;
      case 'AWAITING_SIGNATURES':
        return <span className="status-badge status-pending"><ShieldCheck size={13} /> Chờ ký số hai bên</span>;
      case 'SIGNING_EXPIRED':
        return <span className="status-badge status-expired">Quá hạn ký · chờ xử lý cọc</span>;
      case 'ACTIVE':
        return <span className="status-badge status-active"><CheckCircle2 size={13} /> Đang có hiệu lực</span>;
      case 'REJECTED':
        return <span className="status-badge status-rejected"><XCircle size={13} /> Bị từ chối</span>;
      case 'EXPIRED':
        return <span className="status-badge status-expired"><Clock size={13} /> Đã hết hạn</span>;
      case 'TERMINATED':
        return <span className="status-badge status-terminated"><AlertTriangle size={13} /> Đã chấm dứt / Thanh lý</span>;
      case 'CANCELLED':
        return <span className="status-badge status-cancelled"><XCircle size={13} /> Đã hủy bỏ</span>;
      default:
        return <span className="status-badge">{status || '—'}</span>;
    }
  };

  // Payment Status Badge Helper
  const renderDepositBadge = () => {
    if (!contract) return null;
    if (contract.depositPaidAt) {
      return <span className="status-badge status-active"><CheckCircle2 size={13} /> Đã thanh toán cọc</span>;
    }
    if (contract.status === 'AWAITING_DEPOSIT') {
      const isOverdue = contract.depositDeadline && new Date(contract.depositDeadline).getTime() <= now;
      if (isOverdue) {
        return <span className="status-badge status-rejected"><AlertTriangle size={13} /> Quá hạn đặt cọc</span>;
      }
      return <span className="status-badge status-pending"><Clock size={13} /> Chờ thanh toán cọc</span>;
    }
    if (contract.status === 'PENDING') {
      return <span className="status-badge status-expired">Chưa mở đặt cọc</span>;
    }
    return <span className="status-badge status-expired">Không áp dụng cọc</span>;
  };

  // Handle Pay Deposit via VNPay
  const handlePayDeposit = async () => {
    if (!contract) return;
    if (!await confirmAction({
      title: 'Thanh toán tiền cọc',
      message: 'Bạn sẽ được chuyển sang cổng VNPAY để kiểm tra thông tin và thực hiện thanh toán.',
      detail: { label: 'Số tiền đặt cọc', value: formatMoney(contract.depositAmount) },
      tone: 'payment',
      confirmLabel: 'Tiếp tục đến VNPAY',
    })) return;
    try {
      const payment = await paymentService.create(contract.id);
      window.location.assign(payment.paymentUrl);
    } catch (err: unknown) {
      await showNotice({ title: 'Chưa mở được VNPAY', message: err instanceof Error ? err.message : 'Vui lòng thử lại.', tone: 'error' });
    }
  };

  // Handle View / Pay Invoice
  const handleOpenInvoiceDetail = async (invoiceId: string) => {
    try {
      const detail = await invoiceService.getInvoiceDetail(invoiceId);
      setSelectedInvoice(detail);
    } catch (err: unknown) {
      await showNotice({ title: 'Chưa tải được hóa đơn', message: err instanceof Error ? err.message : 'Vui lòng thử lại.', tone: 'error' });
    }
  };

  // Filtered Activities
  const filteredActivities = useMemo(() => {
    if (activityFilter === 'ALL') return activities;
    return activities.filter((act) => act.actionType === activityFilter);
  }, [activities, activityFilter]);

  if (loading) {
    return (
      <div className="contract-detail-page">
        <div className="container">
          <div className="loading-box">
            <RefreshCw size={36} className="spin-icon" color="#167c5a" />
            <p>Đang tải chi tiết hợp đồng...</p>
          </div>
        </div>
      </div>
    );
  }

  if (error || !contract) {
    return (
      <div className="contract-detail-page">
        <div className="container">
          <div className="contract-detail-nav">
            <Link to="/contracts" className="back-link">
              <ArrowLeft size={16} /> Quay lại danh sách
            </Link>
          </div>
          <div className="tab-pane" style={{ textAlign: 'center', padding: '60px 20px' }}>
            <AlertCircle size={48} color="#ef4444" style={{ marginBottom: '16px' }} />
            <h2 style={{ margin: '0 0 10px', color: '#0f172a' }}>Không thể hiển thị hợp đồng</h2>
            <p style={{ color: '#64748b', maxWidth: '500px', margin: '0 auto 24px' }}>
              {error || 'Hợp đồng không tồn tại hoặc bạn không có quyền truy cập.'}
            </p>
            <Link to="/contracts" className="btn btn-primary">
              Quay lại danh sách hợp đồng
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!hasAccess) {
    return (
      <div className="contract-detail-page">
        <div className="container">
          <div className="contract-detail-nav">
            <Link to="/contracts" className="back-link">
              <ArrowLeft size={16} /> Quay lại danh sách
            </Link>
          </div>
          <div className="tab-pane" style={{ textAlign: 'center', padding: '60px 20px' }}>
            <AlertCircle size={48} color="#f59e0b" style={{ marginBottom: '16px' }} />
            <h2 style={{ margin: '0 0 10px', color: '#0f172a' }}>Từ chối quyền truy cập</h2>
            <p style={{ color: '#64748b', maxWidth: '500px', margin: '0 auto 24px' }}>
              Bạn không phải là Chủ nhà, Người thuê hoặc Quản trị viên của hợp đồng này.
            </p>
            <Link to="/contracts" className="btn btn-outline">
              Về trang hợp đồng của bạn
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const contractCode = contract.contractCode || contract.contractNumber || `HD-${contract.id.slice(0, 8)}`;
  const roomId = contract.roomId || contract.room?.id;
  const roomTitle = contract.roomTitle || contract.room?.title || 'Phòng trọ';
  const fullAddress = [
    contract.roomAddress || contract.room?.address,
    contract.roomDistrict || contract.room?.district,
  ]
    .filter(Boolean)
    .join(', ');

  const pendingClosure = contract.closureRequests?.find((r) => r.status === 'PENDING');
  const activeClosure = contract.closureRequests?.find((r) => r.status === 'ACCEPTED');

  return (
    <div className="contract-detail-page">
      <div className="container">
        {/* Navigation Bar */}
        <div className="contract-detail-nav">
          <Link to="/contracts" className="back-link">
            <ArrowLeft size={16} /> Quay lại danh sách hợp đồng
          </Link>
          <div className="nav-actions">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => void loadData(true)}
              disabled={refreshing}
              title="Làm mới dữ liệu từ máy chủ"
            >
              <RefreshCw size={14} className={refreshing ? 'spin-icon' : ''} />
              {refreshing ? 'Đang làm mới...' : 'Làm mới'}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setShowPdfModal(true)}
              title="Xem văn bản khổ A4"
            >
              <FileText size={14} /> {contract.documentContent ? 'Xem hợp đồng' : 'Xem dự thảo'}
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setShowPdfModal(true)}
              title="Tải xuống tệp PDF hợp đồng"
            >
              <Download size={14} /> Tải PDF
            </button>
          </div>
        </div>

        {/* Hero Summary Card */}
        <div className="contract-hero-card">
          <div className="hero-top-row">
            <div className="hero-title-group">
              <h1>
                <span>Hợp đồng</span>
                <span className="contract-code-tag" title="Mã định danh hợp đồng">
                  {contractCode}
                </span>
                <button
                  type="button"
                  onClick={copyContractCode}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: copiedCode ? '#16a34a' : '#64748b',
                    padding: '4px',
                  }}
                  title="Sao chép mã hợp đồng"
                >
                  {copiedCode ? <Check size={18} /> : <Copy size={18} />}
                </button>
                {renderStatusBadge(contract.status)}
                {renderDepositBadge()}
              </h1>
              <p className="hero-subtitle">
                <span>
                  <strong>Phòng:</strong> {roomTitle}
                </span>
                <span>•</span>
                <span>
                  <strong>{contract.formalizedAt ? 'Tạo hợp đồng' : 'Khởi tạo'}</strong> {formatDateTime(contract.formalizedAt ?? contract.createdAt)}
                </span>
                {contract.activatedAt && (
                  <>
                    <span>•</span>
                    <span style={{ color: '#16a34a' }}>
                      <strong>Có hiệu lực từ:</strong> {formatDate(contract.activatedAt)}
                    </span>
                  </>
                )}
              </p>
            </div>

            {/* Quick Actions Header */}
            <div className="hero-actions">
              {contract.status === 'AWAITING_DEPOSIT' && isTenant && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handlePayDeposit}
                  style={{ background: '#0284c7', borderColor: '#0284c7' }}
                >
                  <CreditCard size={15} /> Thanh toán cọc VNPay
                </button>
              )}

              {canSignContract(contract, user?.id, now) && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setShowSmartCaModal(true)}
                    style={{ background: 'linear-gradient(135deg, #0056b3 0%, #0077e6 100%)' }}
                  >
                    <ShieldCheck size={15} /> Ký số VNPT SmartCA ngay
                  </button>
                )}
            </div>
          </div>

          {contract.status === 'AWAITING_SIGNATURES' && contract.signatureDeadline && <p>Hạn ký hợp đồng: {formatDateTime(contract.signatureDeadline)}. Sau hạn này phòng được mở lại, tiền cọc cần được hai bên thỏa thuận xử lý.</p>}
          {contract.status === 'SIGNING_EXPIRED' && <p role="status">Hợp đồng đã quá hạn ký. Mở mục Hủy / chấm dứt để thỏa thuận xử lý tiền cọc; chưa ghi nhận hoàn tiền.</p>}
          {/* Key Metrics Grid */}
          <div className="hero-metrics-grid">
            <div className="metric-box">
              <span className="metric-label">Tiền thuê hàng tháng</span>
              <span className="metric-value">{formatMoney(contract.monthlyRent)}</span>
              <span className="metric-sub">Thanh toán định kỳ</span>
            </div>

            <div className="metric-box">
              <span className="metric-label">Tiền đặt cọc</span>
              <span className="metric-value">{formatMoney(contract.depositAmount)}</span>
              <span className="metric-sub">
                {contract.depositPaidAt ? '✓ Đã thanh toán xác thực' : 'Chờ đặt cọc'}
              </span>
            </div>

            <div className="metric-box">
              <span className="metric-label">Thời hạn thuê</span>
              <span className="metric-value">
                {formatDate(contract.startDate)} - {formatDate(contract.endDate)}
              </span>
              <span className="metric-sub">
                {contract.agreedEndDate
                  ? `Chấm dứt ngày: ${formatDate(contract.agreedEndDate)}`
                  : 'Theo thỏa thuận hợp đồng'}
              </span>
            </div>

            <div className="metric-box">
              <span className="metric-label">Dư nợ hiện tại</span>
              <span
                className="metric-value"
                style={{
                  color: (financialSummary?.totalDebt || 0) > 0 ? '#ea580c' : '#16a34a',
                }}
              >
                {financialSummary ? formatMoney(financialSummary.totalDebt) : 'Chưa tải được'}
              </span>
              <span className="metric-sub">
                {!financialSummary ? 'Chọn Làm mới để tải lại công nợ' : financialSummary.totalDebt > 0 ? 'Có khoản chờ thanh toán' : 'Không có nợ đọng'}
              </span>
            </div>
          </div>
        </div>

        {/* Notices */}
        {pendingClosure && (
          <div className="alert-box warning">
            <AlertTriangle size={20} />
            <div>
              <strong>Có yêu cầu chấm dứt / hủy hợp đồng đang chờ xác nhận:</strong>{' '}
              {pendingClosure.requestedBy === user?.id
                ? 'Bạn đã gửi yêu cầu, đang chờ bên còn lại phản hồi.'
                : 'Bên còn lại đã gửi yêu cầu. Vui lòng chuyển sang tab "Chấm dứt & Thanh lý" để xem và phản hồi.'}
            </div>
          </div>
        )}

        {activeClosure && (
          <div className="alert-box info">
            <CheckCircle2 size={20} />
            <div>
              <strong>Hợp đồng đã có thỏa thuận chấm dứt:</strong> Ngày thống nhất kết thúc là{' '}
              <strong>{formatDate(contract.agreedEndDate)}</strong>.
            </div>
          </div>
        )}

        {/* Tabs Bar */}
        <div className="contract-tabs-nav">
          <button
            type="button"
            className={`tab-btn ${activeTab === 'overview' ? 'active' : ''}`}
            onClick={() => switchTab('overview')}
          >
            <FileText size={16} /> Tổng quan hợp đồng
          </button>

          <button
            type="button"
            className={`tab-btn ${activeTab === 'payments' ? 'active' : ''}`}
            onClick={() => switchTab('payments')}
          >
            <Receipt size={16} /> Lịch sử thanh toán & Hóa đơn
            {invoices.length > 0 && <span className="tab-badge">{invoices.length}</span>}
          </button>

          <button
            type="button"
            className={`tab-btn ${activeTab === 'closure' ? 'active' : ''}`}
            onClick={() => switchTab('closure')}
          >
            <AlertTriangle size={16} /> Chấm dứt & Thanh lý
            {contract.closureRequests && contract.closureRequests.length > 0 && (
              <span className="tab-badge">{contract.closureRequests.length}</span>
            )}
          </button>

          <button
            type="button"
            className={`tab-btn ${activeTab === 'disputes' ? 'active' : ''}`}
            onClick={() => switchTab('disputes')}
          >
            <Scale size={16} /> Khiếu nại & Tranh chấp
            {disputes.length > 0 && <span className="tab-badge">{disputes.length}</span>}
          </button>

          <button
            type="button"
            className={`tab-btn ${activeTab === 'signatures' ? 'active' : ''}`}
            onClick={() => switchTab('signatures')}
          >
            <ShieldCheck size={16} /> Lịch sử ký kết & SmartCA
          </button>

          <button
            type="button"
            className={`tab-btn ${activeTab === 'activities' ? 'active' : ''}`}
            onClick={() => switchTab('activities')}
          >
            <History size={16} /> Nhật ký hoạt động
            {activities.length > 0 && <span className="tab-badge">{activities.length}</span>}
          </button>

          <button
            type="button"
            className={`tab-btn ${activeTab === 'documents' ? 'active' : ''}`}
            onClick={() => switchTab('documents')}
          >
            <Download size={16} /> Tài liệu & Xuất PDF
          </button>
        </div>

        {/* ============================================================== */}
        {/* TAB 1: TỔNG QUAN HỢP ĐỒNG (Requirement II)                      */}
        {/* ============================================================== */}
        {activeTab === 'overview' && (
          <div className="tab-pane">
            {/* Hai bên ký kết */}
            <div className="details-two-col">
              {/* Bên A: Cho thuê */}
              <div className="info-section-card">
                <h3 className="section-header-title">
                  <User size={18} color="#167c5a" /> Bên cho thuê (Bên A - Chủ nhà)
                </h3>
                <div className="info-rows-list">
                  <div className="info-row">
                    <span className="label">Họ và tên:</span>
                    <span className="val">
                      {contract.landlordName || contract.landlord?.fullName || 'Chủ trọ'}
                    </span>
                  </div>
                  <div className="info-row">
                    <span className="label">Số điện thoại:</span>
                    <span className="val">
                      {contract.landlordPhone || contract.landlord?.phoneNumber || '—'}
                    </span>
                  </div>
                  <div className="info-row">
                    <span className="label">Email:</span>
                    <span className="val">
                      {contract.landlordEmail || contract.landlord?.email || '—'}
                    </span>
                  </div>
                  <div className="info-row">
                    <span className="label">Tình trạng ký:</span>
                    <span className="val">
                      {contract.landlordSignedAt ? (
                        <span style={{ color: '#16a34a', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <CheckCircle2 size={14} /> {contract.landlordSignatureSandbox === true ? 'Đã ký thử nghiệm' : 'Đã ghi nhận chữ ký'} ({formatDateTime(contract.landlordSignedAt)})
                        </span>
                      ) : (
                        <span style={{ color: '#ea580c' }}>Chưa ký hợp đồng</span>
                      )}
                    </span>
                  </div>
                </div>
              </div>

              {/* Bên B: Người thuê */}
              <div className="info-section-card">
                <h3 className="section-header-title">
                  <User size={18} color="#0284c7" /> Bên thuê (Bên B - Khách thuê)
                </h3>
                <div className="info-rows-list">
                  <div className="info-row">
                    <span className="label">Họ và tên:</span>
                    <span className="val">
                      {contract.tenantName || contract.tenant?.fullName || 'Người thuê'}
                    </span>
                  </div>
                  <div className="info-row">
                    <span className="label">Số điện thoại:</span>
                    <span className="val">
                      {contract.tenantPhone || contract.tenant?.phoneNumber || '—'}
                    </span>
                  </div>
                  <div className="info-row">
                    <span className="label">Email:</span>
                    <span className="val">
                      {contract.tenantEmail || contract.tenant?.email || '—'}
                    </span>
                  </div>
                  <div className="info-row">
                    <span className="label">Tình trạng ký:</span>
                    <span className="val">
                      {contract.tenantSignedAt ? (
                        <span style={{ color: '#16a34a', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <CheckCircle2 size={14} /> {contract.tenantSignatureSandbox === true ? 'Đã ký thử nghiệm' : 'Đã ghi nhận chữ ký'} ({formatDateTime(contract.tenantSignedAt)})
                        </span>
                      ) : (
                        <span style={{ color: '#ea580c' }}>Chưa ký hợp đồng</span>
                      )}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Thông tin bất động sản */}
            <div className="info-section-card" style={{ marginBottom: '24px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <h3 className="section-header-title" style={{ margin: 0, padding: 0, border: 'none' }}>
                  <Building size={18} color="#167c5a" /> Bất động sản thuê & Địa chỉ
                </h3>
                {roomId && (
                  <Link
                    to={`/rooms/${roomId}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '13px',
                      color: '#167c5a',
                      fontWeight: 600,
                    }}
                  >
                    Xem chi tiết tin đăng <ExternalLink size={14} />
                  </Link>
                )}
              </div>
              <div className="info-rows-list">
                <div className="info-row">
                  <span className="label">Tên phòng / căn hộ:</span>
                  <span className="val">{roomTitle}</span>
                </div>
                <div className="info-row">
                  <span className="label">Địa chỉ đầy đủ:</span>
                  <span className="val">{fullAddress || 'Đang cập nhật'}</span>
                </div>
                <div className="info-row">
                  <span className="label">Mục đích sử dụng:</span>
                  <span className="val">Để ở và sinh hoạt cá nhân / gia đình</span>
                </div>
              </div>
            </div>

            {/* Thỏa thuận chi phí & Thời hạn */}
            <div className="info-section-card" style={{ marginBottom: '24px' }}>
              <h3 className="section-header-title">
                <DollarSign size={18} color="#16a34a" /> Thỏa thuận giá thuê, chi phí & kỳ hạn
              </h3>
              <div className="details-two-col" style={{ margin: 0 }}>
                <div className="info-rows-list">
                  <div className="info-row">
                    <span className="label">Giá thuê hàng tháng:</span>
                    <span className="val" style={{ color: '#167c5a', fontSize: '16px' }}>
                      {formatMoney(contract.monthlyRent)} / tháng
                    </span>
                  </div>
                  <div className="info-row">
                    <span className="label">Tiền đặt cọc bảo đảm:</span>
                    <span className="val">{formatMoney(contract.depositAmount)}</span>
                  </div>
                  <div className="info-row">
                    <span className="label">Hạn thanh toán định kỳ:</span>
                    <span className="val">Ngày {contract.paymentDueDay ?? 5} hàng tháng</span>
                  </div>
                </div>

                <div className="info-rows-list">
                  <div className="info-row">
                    <span className="label">Ngày bắt đầu thuê:</span>
                    <span className="val">{formatDate(contract.startDate)}</span>
                  </div>
                  <div className="info-row">
                    <span className="label">Ngày kết thúc hợp đồng:</span>
                    <span className="val">{formatDate(contract.endDate)}</span>
                  </div>
                  <div className="info-row">
                    <span className="label">Tổng thời gian thuê:</span>
                    <span className="val">
                      {Math.max(
                        1,
                        Math.round(
                          (new Date(contract.endDate).getTime() - new Date(contract.startDate).getTime()) /
                            (1000 * 60 * 60 * 24 * 30)
                        )
                      )}{' '}
                      tháng
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Điều khoản hợp đồng & Phụ lục */}
            <div className="info-section-card">
              <h3 className="section-header-title">
                <FileCheck size={18} color="#0284c7" /> {contract.documentContent ? 'Thỏa thuận bổ sung' : 'Đề xuất trong yêu cầu thuê'}
              </h3>
              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '10px',
                  padding: '16px 20px',
                  fontSize: '14px',
                  lineHeight: '1.6',
                  color: '#334155',
                  whiteSpace: 'pre-line',
                }}
              >
                {contract.terms?.trim() || 'Không có nội dung bổ sung trong yêu cầu thuê.'}
              </div>
              {(contract.tenantSignedAt || contract.landlordSignedAt) && <ContractSignatures contract={contract} />}
              <div style={{ marginTop: '16px', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setShowPdfModal(true)}
                >
                  <Eye size={15} /> {contract.documentContent ? 'Xem toàn bộ hợp đồng' : 'Xem dự thảo hợp đồng'}
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setDocModalType('HANDOVER')}
                >
                  <FileText size={15} /> Xem biên bản bàn giao phòng
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 2: LỊCH SỬ THANH TOÁN (Requirement III)                     */}
        {/* ============================================================== */}
        {activeTab === 'payments' && (
          <div className="tab-pane">
            {/* Financial Summary Cards */}
            <div className="financial-cards-grid">
              <div className="finance-card highlight-payable">
                <span className="finance-card-title">
                  <DollarSign size={16} color="#0284c7" /> Tổng số tiền phải thanh toán
                </span>
                <span className="finance-card-amount">
                  {financialSummary ? formatMoney(financialSummary.totalPayable) : 'Chưa tải được'}
                </span>
                <span className="finance-card-note">Bao gồm cọc và toàn bộ hóa đơn đã phát hành</span>
              </div>

              <div className="finance-card highlight-paid">
                <span className="finance-card-title">
                  <CheckCircle2 size={16} color="#16a34a" /> Tổng số tiền đã thanh toán
                </span>
                <span className="finance-card-amount" style={{ color: '#16a34a' }}>
                  {financialSummary ? formatMoney(financialSummary.totalPaid) : 'Chưa tải được'}
                </span>
                <span className="finance-card-note">Đã được xác nhận qua VNPAY / Thu tiền mặt</span>
              </div>

              <div className="finance-card highlight-debt">
                <span className="finance-card-title">
                  <AlertCircle size={16} color="#ea580c" /> Số tiền còn nợ / Chưa trả
                </span>
                <span className="finance-card-amount" style={{ color: '#ea580c' }}>
                  {financialSummary ? formatMoney(financialSummary.totalDebt) : 'Chưa tải được'}
                </span>
                <span className="finance-card-note">Dư nợ thực tế cần thanh toán</span>
              </div>

              <div className="finance-card highlight-deposit">
                <span className="finance-card-title">
                  <ShieldCheck size={16} color="#8b5cf6" /> Trạng thái tiền đặt cọc
                </span>
                <span className="finance-card-amount" style={{ fontSize: '18px' }}>
                  {contract.depositPaidAt ? 'ĐÃ NỘP CỌC' : 'CHỜ NỘP CỌC'}
                </span>
                <span className="finance-card-note">
                  {contract.depositPaidAt
                    ? `Thực nộp: ${formatDate(contract.depositPaidAt)}`
                    : contract.depositDeadline
                    ? `Hạn nộp: ${formatDate(contract.depositDeadline)}`
                    : 'Chưa xác nhận'}
                </span>
              </div>
            </div>

            {/* Chi tiết khoản đặt cọc */}
            <div className="info-section-card" style={{ marginBottom: '28px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                <h3 className="section-header-title" style={{ margin: 0, padding: 0, border: 'none' }}>
                  <ShieldCheck size={18} color="#16a34a" /> Khoản đặt cọc giữ chỗ và bảo đảm
                </h3>
                {contract.status === 'AWAITING_DEPOSIT' && isTenant && (
                  <button type="button" className="btn btn-primary btn-sm" onClick={handlePayDeposit}>
                    <CreditCard size={14} /> Thanh toán cọc ngay qua VNPAY
                  </button>
                )}
              </div>
              <div className="details-two-col" style={{ margin: 0 }}>
                <div className="info-rows-list">
                  <div className="info-row">
                    <span className="label">Số tiền đặt cọc:</span>
                    <span className="val">{formatMoney(contract.depositAmount)}</span>
                  </div>
                  <div className="info-row">
                    <span className="label">Tình trạng thanh toán:</span>
                    <span className="val">{renderDepositBadge()}</span>
                  </div>
                  <div className="info-row">
                    <span className="label">Thời hạn nộp cọc:</span>
                    <span className="val">{formatDateTime(contract.depositDeadline)}</span>
                  </div>
                </div>

                <div className="info-rows-list">
                  <div className="info-row">
                    <span className="label">Ngày thanh toán thực tế:</span>
                    <span className="val">{formatDateTime(contract.depositPaidAt)}</span>
                  </div>
                  <div className="info-row">
                    <span className="label">Mã giao dịch / Tham chiếu:</span>
                    <span className="val" style={{ fontFamily: 'monospace' }}>
                      {contract.paymentReference || '—'}
                    </span>
                  </div>
                  <div className="info-row">
                    <span className="label">Phương thức thanh toán:</span>
                    <span className="val">Cổng thanh toán điện tử VNPay (VNPAY-QR / Thẻ ATM)</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Danh sách các kỳ hóa đơn hàng tháng */}
            <div className="info-section-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                <div>
                  <h3 className="section-header-title" style={{ margin: 0, padding: 0, border: 'none' }}>
                    <Receipt size={18} color="#0284c7" /> Danh sách hóa đơn và kỳ thanh toán hàng tháng
                  </h3>
                  <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#64748b' }}>
                    Theo dõi đầy đủ các kỳ hóa đơn tiền phòng, tiền điện, nước và dịch vụ phát sinh.
                  </p>
                </div>
                {isLandlord && contract.status === 'ACTIVE' && (
                  <Link to={`/invoices?contractId=${contract.id}`} className="btn btn-outline btn-sm">
                    Quản lý phát hành hóa đơn
                  </Link>
                )}
              </div>

              {invoices.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px 20px', color: '#64748b', background: '#f8fafc', borderRadius: '10px' }}>
                  <Receipt size={36} color="#94a3b8" style={{ marginBottom: '10px' }} />
                  <p style={{ margin: 0, fontWeight: 500 }}>Chưa có hóa đơn nào được tạo cho hợp đồng này.</p>
                  <p style={{ margin: '4px 0 0', fontSize: '12px' }}>
                    Hóa đơn sẽ được tạo định kỳ hàng tháng theo thỏa thuận thuê phòng.
                  </p>
                </div>
              ) : (
                <div className="custom-table-wrapper">
                  <table className="custom-table">
                    <thead>
                      <tr>
                        <th>Mã hóa đơn</th>
                        <th>Kỳ thanh toán</th>
                        <th>Tổng tiền</th>
                        <th>Hạn thanh toán</th>
                        <th>Ngày nộp</th>
                        <th>Mã giao dịch VNPAY</th>
                        <th>Trạng thái</th>
                        <th>Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {invoices.map((inv) => (
                        <tr key={inv.id}>
                          <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{inv.invoiceCode}</td>
                          <td>
                            <strong>Tháng {inv.billingMonth}/{inv.billingYear}</strong>
                          </td>
                          <td style={{ fontWeight: 700, color: '#0f172a' }}>
                            {formatMoney(inv.totalAmount)}
                          </td>
                          <td>{formatDate(inv.dueDate)}</td>
                          <td>{formatDate(inv.paidAt)}</td>
                          <td style={{ fontFamily: 'monospace', fontSize: '12px', color: '#64748b' }}>
                            {inv.paymentMethodDisplayName || inv.paymentMethod || '—'}
                          </td>
                          <td>
                            <span
                              className={`status-badge ${
                                inv.status === 'PAID'
                                  ? 'status-active'
                                  : inv.status === 'OVERDUE'
                                  ? 'status-rejected'
                                  : 'status-pending'
                              }`}
                            >
                              {inv.statusDisplayName}
                            </span>
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: '6px' }}>
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                onClick={() => handleOpenInvoiceDetail(inv.id)}
                                title="Xem chi tiết hóa đơn"
                              >
                                <Eye size={13} /> Xem
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 3: QUẢN LÝ CHẤM DỨT HỢP ĐỒNG (Requirement IV)               */}
        {/* ============================================================== */}
        {activeTab === 'closure' && (
          <div className="tab-pane">
            <div className="alert-box info" style={{ marginBottom: '24px' }}>
              <AlertCircle size={20} />
              <div>
                <strong>Quy định pháp lý về hủy / chấm dứt hợp đồng:</strong>
                <p style={{ margin: '4px 0 0', fontSize: '13px' }}>
                  Hệ thống không tự ý chấm dứt hợp đồng chỉ vì một bên gửi yêu cầu. Cả hai bên cần thống nhất ngày kết thúc và phương án xử lý tiền cọc (hoàn toàn bộ, hoàn một phần hoặc không hoàn). Sau khi thống nhất, hợp đồng sẽ chấm dứt vào đúng ngày đã thỏa thuận.
                </p>
              </div>
            </div>

            <ContractClosurePanel
              contract={contract}
              userId={user?.id}
              busy={panelBusy}
              onBusy={setPanelBusy}
              onUpdated={(updated) => {
                setContract(updated);
                void loadData(true);
              }}
            />

            {/* Tài liệu Biên bản thanh lý */}
            {(contract.status === 'TERMINATED' || activeClosure) && (
              <div className="info-section-card" style={{ marginTop: '24px' }}>
                <h3 className="section-header-title">
                  <FileText size={18} color="#167c5a" /> Biên bản thanh lý và chấm dứt hợp đồng
                </h3>
                <p style={{ fontSize: '14px', color: '#64748b', margin: '0 0 16px' }}>
                  Biên bản ghi nhận ngày kết thúc, thỏa thuận tiền cọc và hiện trạng phòng giữa Chủ nhà và Người thuê.
                </p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setDocModalType('TERMINATION')}
                >
                  <Eye size={15} /> Xem & In Biên bản thanh lý hợp đồng
                </button>
              </div>
            )}
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 4: KHIẾU NẠI VÀ TRANH CHẤP (Requirement V)                  */}
        {/* ============================================================== */}
        {activeTab === 'disputes' && (
          <div className="tab-pane">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
              <div>
                <h3 style={{ margin: '0 0 4px', fontSize: '18px', color: '#0f172a', fontWeight: 700 }}>
                  Quản lý khiếu nại và giải quyết tranh chấp hợp đồng
                </h3>
                <p style={{ margin: 0, color: '#64748b', fontSize: '14px' }}>
                  Quy trình độc lập: Gửi khiếu nại → Trao đổi đối chất → Thương lượng → BQT hòa giải → Biên bản giải quyết.
                </p>
              </div>

              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setShowDisputeModal(true)}
              >
                <Scale size={16} /> Mở phòng tranh chấp & Gửi khiếu nại
              </button>
            </div>

            {disputes.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '50px 20px', background: '#f8fafc', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
                <Scale size={42} color="#94a3b8" style={{ marginBottom: '12px' }} />
                <h4 style={{ margin: '0 0 6px', color: '#0f172a' }}>Hợp đồng chưa phát sinh tranh chấp</h4>
                <p style={{ margin: '0 auto 18px', color: '#64748b', fontSize: '14px', maxWidth: '440px' }}>
                  Nếu có bất kỳ tranh chấp nào về tiền cọc, tiền thuê, điện nước hoặc vi phạm nghĩa vụ, các bên có thể gửi khiếu nại để giải quyết minh bạch.
                </p>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setShowDisputeModal(true)}
                >
                  Gửi khiếu nại ngay
                </button>
              </div>
            ) : (
              <div className="custom-table-wrapper">
                <table className="custom-table">
                  <thead>
                    <tr>
                      <th>Mã hồ sơ</th>
                      <th>Loại tranh chấp</th>
                      <th>Tiêu đề khiếu nại</th>
                      <th>Số tiền yêu cầu</th>
                      <th>Người tạo</th>
                      <th>Ngày gửi</th>
                      <th>Trạng thái</th>
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {disputes.map((disp) => (
                      <tr key={disp.id}>
                        <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{disp.disputeCode}</td>
                        <td>
                          <span className="status-badge" style={{ background: '#eff6ff', color: '#1e40af', border: '1px solid #bfdbfe' }}>
                            {disp.disputeType}
                          </span>
                        </td>
                        <td style={{ fontWeight: 600, color: '#0f172a' }}>{disp.title}</td>
                        <td style={{ fontWeight: 700 }}>
                          {disp.claimAmount ? formatMoney(disp.claimAmount) : '—'}
                        </td>
                        <td>{disp.creatorName}</td>
                        <td>{formatDate(disp.createdAt)}</td>
                        <td>
                          <span
                            className={`status-badge ${
                              disp.status === 'RESOLVED'
                                ? 'status-active'
                                : disp.status === 'UNRESOLVED'
                                ? 'status-rejected'
                                : 'status-pending'
                            }`}
                          >
                            {disp.status}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: '6px' }}>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => setShowDisputeModal(true)}
                            >
                              Phòng hòa giải
                            </button>
                            {(disp.status === 'RESOLVED' || disp.status === 'UNRESOLVED') && (
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                onClick={() => setDocModalType('DISPUTE_RESOLUTION')}
                                title="Xem biên bản hòa giải"
                              >
                                Biên bản
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 5: LỊCH SỬ KÝ KẾT (Requirement VI)                           */}
        {/* ============================================================== */}
        {activeTab === 'signatures' && (
          <div className="tab-pane">
            <h3 style={{ margin: '0 0 6px', fontSize: '18px', color: '#0f172a', fontWeight: 700 }}>
              Dòng thời gian ký kết hợp đồng điện tử
            </h3>
            <p style={{ margin: '0 0 24px', color: '#64748b', fontSize: '14px' }}>
              Theo dõi thời điểm xác nhận và nội dung hợp đồng được hai bên ký.
            </p>

            <div className="timeline-container">
              {/* Bước 1: Tạo hợp đồng */}
              <div className="timeline-step completed">
                <div className="timeline-icon-box">
                  <FileText size={18} />
                </div>
                <div className="timeline-content">
                  <div className="timeline-title-row">
                    <span className="timeline-title">1. {contract.requestCode ? 'Gửi yêu cầu thuê phòng' : 'Khởi tạo hợp đồng thuê phòng'}</span>
                    <span className="timeline-time">{formatDateTime(contract.createdAt)}</span>
                  </div>
                  <p className="timeline-desc">
                    Thỏa thuận đặt phòng giữa người thuê{' '}
                    <strong>{contract.tenantName || 'Người thuê'}</strong> và chủ phòng{' '}
                    <strong>{contract.landlordName || 'Chủ nhà'}</strong>.
                  </p>
                </div>
              </div>

              {/* Bước 2: Thanh toán cọc */}
              <div className={`timeline-step ${contract.depositPaidAt ? 'completed' : 'active'}`}>
                <div className="timeline-icon-box">
                  <CreditCard size={18} />
                </div>
                <div className="timeline-content">
                  <div className="timeline-title-row">
                    <span className="timeline-title">2. Xác nhận thanh toán tiền đặt cọc</span>
                    <span className="timeline-time">
                      {contract.depositPaidAt ? formatDateTime(contract.depositPaidAt) : 'Đang chờ nộp'}
                    </span>
                  </div>
                  <p className="timeline-desc">
                    {contract.depositPaidAt ? (
                      <>
                        Đã xác nhận thanh toán số tiền {formatMoney(contract.depositAmount)} qua cổng VNPAY. Mã tham chiếu: <code>{contract.paymentReference}</code>.
                        {contract.formalizedAt && <> Hợp đồng được tạo lúc {formatDateTime(contract.formalizedAt)}.</>}
                      </>
                    ) : (
                      'Người thuê thực hiện thanh toán tiền cọc để kích hoạt quyền ký số hợp đồng.'
                    )}
                  </p>
                </div>
              </div>

              {/* Bước 3: Người thuê ký số */}
              <div className={`timeline-step ${contract.tenantSignedAt ? 'completed' : contract.depositPaidAt ? 'active' : ''}`}>
                <div className="timeline-icon-box">
                  <ShieldCheck size={18} />
                </div>
                <div className="timeline-content">
                  <div className="timeline-title-row">
                    <span className="timeline-title">
                      3. Người thuê ký số điện tử (Bên B)
                    </span>
                    <span className="timeline-time">
                      {contract.tenantSignedAt ? formatDateTime(contract.tenantSignedAt) : 'Chưa ký'}
                    </span>
                  </div>
                  <p className="timeline-desc">
                    {contract.tenantSignedAt ? (
                      <span style={{ color: '#16a34a', fontWeight: 600 }}>
                        {contract.tenantSignatureSandbox === true ? 'Đã xác nhận ký thử nghiệm; đây không phải chữ ký số thật.' : 'Đã ghi nhận chữ ký của người thuê.'}
                      </span>
                    ) : (
                      'Bên thuê cần thực hiện ký số sau khi đã thanh toán tiền cọc thành công.'
                    )}
                  </p>
                  {isTenant && canSignContract(contract, user?.id, now) && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      style={{ marginTop: '10px' }}
                      onClick={() => setShowSmartCaModal(true)}
                    >
                      <ShieldCheck size={14} /> Ký số ngay
                    </button>
                  )}
                </div>
              </div>

              {/* Bước 4: Chủ nhà ký số */}
              <div className={`timeline-step ${contract.landlordSignedAt ? 'completed' : contract.depositPaidAt ? 'active' : ''}`}>
                <div className="timeline-icon-box">
                  <ShieldCheck size={18} />
                </div>
                <div className="timeline-content">
                  <div className="timeline-title-row">
                    <span className="timeline-title">
                      4. Bên cho thuê ký số điện tử (Bên A)
                    </span>
                    <span className="timeline-time">
                      {contract.landlordSignedAt ? formatDateTime(contract.landlordSignedAt) : 'Chưa ký'}
                    </span>
                  </div>
                  <p className="timeline-desc">
                    {contract.landlordSignedAt ? (
                      <span style={{ color: '#16a34a', fontWeight: 600 }}>
                        {contract.landlordSignatureSandbox === true ? 'Đã xác nhận ký thử nghiệm; đây không phải chữ ký số thật.' : 'Đã ghi nhận chữ ký của chủ nhà.'}
                      </span>
                    ) : (
                      'Chủ nhà kiểm tra các điều khoản và xác nhận ký hợp đồng.'
                    )}
                  </p>
                  {isLandlord && canSignContract(contract, user?.id, now) && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      style={{ marginTop: '10px' }}
                      onClick={() => setShowSmartCaModal(true)}
                    >
                      <ShieldCheck size={14} /> Ký số ngay
                    </button>
                  )}
                </div>
              </div>

              {/* Bước 5: Hợp đồng có hiệu lực */}
              <div className={`timeline-step ${contract.status === 'ACTIVE' ? 'completed' : ''}`}>
                <div className="timeline-icon-box">
                  <CheckCircle2 size={18} />
                </div>
                <div className="timeline-content">
                  <div className="timeline-title-row">
                    <span className="timeline-title">5. Hợp đồng chính thức có hiệu lực</span>
                    <span className="timeline-time">
                      {contract.activatedAt ? formatDateTime(contract.activatedAt) : 'Chờ hoàn tất ký'}
                    </span>
                  </div>
                  <p className="timeline-desc">
                    {contract.status === 'ACTIVE'
                      ? contract.tenantSignatureSandbox || contract.landlordSignatureSandbox ? 'Đây là hợp đồng được xác nhận bằng bước ký thử nghiệm, không phải ký số thật.' : 'Hai bên đã hoàn tất bước ký và có thể tiến hành bàn giao phòng theo thỏa thuận.'
                      : 'Hợp đồng sẽ tự động chuyển sang trạng thái ĐANG HIỆU LỰC ngay khi cả hai bên hoàn tất ký số.'}
                  </p>
                </div>
              </div>
            </div>

            {/* Thẻ chứng nhận pháp lý */}
            <div className="info-section-card" style={{ marginTop: '28px', background: '#f8fafc' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '8px' }}>
                <ShieldCheck size={24} color="#167c5a" />
                <h4 style={{ margin: 0, fontSize: '16px', color: '#0f172a' }}>
                  Thông tin xác nhận hợp đồng
                </h4>
              </div>
              <p style={{ margin: 0, fontSize: '13px', color: '#475569', lineHeight: '1.6' }}>
                Mỗi xác nhận ký được gắn với đúng bên tham gia, mã giao dịch và nội dung hợp đồng đã chốt. Chế độ thử nghiệm được ghi rõ và không tạo chữ ký số thật.
              </p>
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 6: NHẬT KÝ HOẠT ĐỘNG (Requirement VIII)                     */}
        {/* ============================================================== */}
        {activeTab === 'activities' && (
          <div className="tab-pane">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '12px' }}>
              <div>
                <h3 style={{ margin: '0 0 4px', fontSize: '18px', color: '#0f172a', fontWeight: 700 }}>
                  Lịch sử hợp đồng
                </h3>
                <p style={{ margin: 0, color: '#64748b', fontSize: '14px' }}>
                  Toàn bộ các thao tác tác động vào hợp đồng được ghi nhận tự động, bất biến và minh bạch.
                </p>
              </div>

              {/* Action Filter */}
              <div style={{ display: 'flex', gap: '8px' }}>
                {['ALL', 'CREATION', 'PAYMENT', 'SIGNING', 'CLOSURE', 'DISPUTE'].map((type) => (
                  <button
                    key={type}
                    type="button"
                    className={`btn btn-sm ${activityFilter === type ? 'btn-primary' : 'btn-outline'}`}
                    onClick={() => setActivityFilter(type)}
                  >
                    {type === 'ALL'
                      ? 'Tất cả'
                      : type === 'CREATION'
                      ? 'Tạo HĐ'
                      : type === 'PAYMENT'
                      ? 'Thanh toán'
                      : type === 'SIGNING'
                      ? 'Ký số'
                      : type === 'CLOSURE'
                      ? 'Chấm dứt'
                      : 'Tranh chấp'}
                  </button>
                ))}
              </div>
            </div>

            {filteredActivities.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px 20px', color: '#64748b', background: '#f8fafc', borderRadius: '10px' }}>
                <History size={36} color="#94a3b8" style={{ marginBottom: '8px' }} />
                <p style={{ margin: 0 }}>Chưa có nhật ký ghi nhận theo bộ lọc đã chọn.</p>
              </div>
            ) : (
              <div className="custom-table-wrapper">
                <table className="custom-table">
                  <thead>
                    <tr>
                      <th style={{ width: '180px' }}>Thời gian</th>
                      <th>Người thực hiện</th>
                      <th>Hành động</th>
                      <th>Chi tiết nội dung thay đổi</th>
                      <th>Ghi chú / Tham chiếu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredActivities.map((log) => (
                      <tr key={log.id}>
                        <td style={{ whiteSpace: 'nowrap', fontSize: '13px', color: '#475569' }}>
                          {formatDateTime(log.createdAt)}
                        </td>
                        <td>
                          <strong>{log.actorName}</strong>
                          <div style={{ fontSize: '11px', color: '#64748b' }}>
                            {log.actorRole === 'LANDLORD'
                              ? 'Chủ nhà'
                              : log.actorRole === 'TENANT'
                              ? 'Người thuê'
                              : log.actorRole === 'ADMIN'
                              ? 'Quản trị viên'
                              : 'Hệ thống'}
                          </div>
                        </td>
                        <td>
                          <span
                            className="status-badge"
                            style={{
                              background:
                                log.actionType === 'PAYMENT'
                                  ? '#dcfce7'
                                  : log.actionType === 'SIGNING'
                                  ? '#e0f2fe'
                                  : log.actionType === 'CLOSURE'
                                  ? '#ffedd5'
                                  : '#f1f5f9',
                              color:
                                log.actionType === 'PAYMENT'
                                  ? '#166534'
                                  : log.actionType === 'SIGNING'
                                  ? '#0369a1'
                                  : log.actionType === 'CLOSURE'
                                  ? '#9a3412'
                                  : '#334155',
                              fontSize: '12px',
                            }}
                          >
                            {log.title}
                          </span>
                        </td>
                        <td style={{ maxWidth: '360px', lineHeight: '1.4' }}>{log.description}</td>
                        <td style={{ fontSize: '12px', color: '#64748b', fontFamily: 'monospace' }}>
                          {log.metadataJson ? (
                            <span>{log.metadataJson}</span>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 7: QUẢN LÝ TÀI LIỆU VÀ XUẤT PDF (Requirement IX)            */}
        {/* ============================================================== */}
        {activeTab === 'documents' && (
          <div className="tab-pane">
            <h3 style={{ margin: '0 0 6px', fontSize: '18px', color: '#0f172a', fontWeight: 700 }}>
              Kho tài liệu pháp lý và chứng từ hợp đồng
            </h3>
            <p style={{ margin: '0 0 24px', color: '#64748b', fontSize: '14px' }}>
              Tất cả tài liệu được chuẩn hóa theo định dạng A4, chuẩn font tiếng Việt UTF-8 và sẵn sàng in hoặc tải về dưới định dạng PDF.
            </p>

            <div className="documents-grid">
              {/* Document 1: Rental Contract */}
              <div className="document-item-card">
                <div>
                  <div className="doc-card-header">
                    <div className="doc-icon-wrap pdf-red">
                      <FileText size={24} />
                    </div>
                    <div className="doc-card-info">
                      <h4>Hợp đồng thuê phòng trọ</h4>
                      <p>
                        {contract.documentContent
                          ? 'Xem nội dung đã chốt, thông tin hai bên và tình trạng ký của từng người.'
                          : 'Đọc dự thảo và đối chiếu tiền thuê, tiền cọc, phí dịch vụ cùng thỏa thuận bổ sung trước khi thanh toán.'}
                      </p>
                    </div>
                  </div>
                </div>
                <div className="doc-card-actions">
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => setShowPdfModal(true)}
                  >
                    <Eye size={14} /> Xem A4
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => setShowPdfModal(true)}
                  >
                    <Download size={14} /> Tải PDF
                  </button>
                </div>
              </div>

              {/* Document 2: Handover Protocol */}
              <div className="document-item-card">
                <div>
                  <div className="doc-card-header">
                    <div className="doc-icon-wrap">
                      <FileCheck size={24} />
                    </div>
                    <div className="doc-card-info">
                      <h4>Biên bản bàn giao phòng & tài sản</h4>
                      <p>
                        Ghi nhận tình trạng hiện vật, chỉ số công tơ điện nước đầu vào và chìa khóa trao tay khi người thuê nhận phòng.
                      </p>
                    </div>
                  </div>
                </div>
                <div className="doc-card-actions">
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => setDocModalType('HANDOVER')}
                  >
                    <Eye size={14} /> Xem biên bản
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => setDocModalType('HANDOVER')}
                  >
                    <Printer size={14} /> In / Tải PDF
                  </button>
                </div>
              </div>

              {/* Document 3: Termination Protocol */}
              <div className="document-item-card">
                <div>
                  <div className="doc-card-header">
                    <div className="doc-icon-wrap amber">
                      <AlertTriangle size={24} />
                    </div>
                    <div className="doc-card-info">
                      <h4>Biên bản thanh lý hợp đồng thuê</h4>
                      <p>
                        Văn bản thỏa thuận chấm dứt hợp đồng, quyết toán tiền thuê, cọc bảo đảm và cam kết không tranh chấp sau này.
                      </p>
                    </div>
                  </div>
                </div>
                <div className="doc-card-actions">
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => setDocModalType('TERMINATION')}
                  >
                    <Eye size={14} /> Xem biên bản
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => setDocModalType('TERMINATION')}
                  >
                    <Printer size={14} /> In / Tải PDF
                  </button>
                </div>
              </div>

              {/* Document 4: Dispute Resolution Protocol */}
              <div className="document-item-card">
                <div>
                  <div className="doc-card-header">
                    <div className="doc-icon-wrap blue">
                      <Scale size={24} />
                    </div>
                    <div className="doc-card-info">
                      <h4>Biên bản hòa giải tranh chấp</h4>
                      <p>
                        Ghi nhận kết quả đối chất, phương án bồi thường / hoàn trả tài chính có sự xác nhận của Ban quản trị hệ thống.
                      </p>
                    </div>
                  </div>
                </div>
                <div className="doc-card-actions">
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => setDocModalType('DISPUTE_RESOLUTION')}
                  >
                    <Eye size={14} /> Xem biên bản
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => setDocModalType('DISPUTE_RESOLUTION')}
                  >
                    <Printer size={14} /> In / Tải PDF
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ============================================================== */}
      {/* MODALS INTEGRATION                                             */}
      {/* ============================================================== */}

      {/* 1. Modal xem PDF hợp đồng gốc khổ A4 */}
      {showPdfModal && contract && (
        <ContractPdfModal
          contract={contract}
          onClose={() => setShowPdfModal(false)}
        />
      )}

      {/* 2. Modal xem các loại biên bản (Bàn giao, Thanh lý, Hòa giải) */}
      {docModalType && contract && (
        <ContractDocumentModal
          contract={contract}
          docType={docModalType}
          onClose={() => setDocModalType(null)}
        />
      )}

      {/* 3. Modal ký số VNPT SmartCA */}
      {showSmartCaModal && contract && (
        <SmartCaSignModal
          contract={contract}
          userRole={isLandlord ? 'LANDLORD' : 'TENANT'}
          onClose={() => setShowSmartCaModal(false)}
          onSuccess={(updated) => {
            setContract(updated);
            setShowSmartCaModal(false);
            void loadData(true);
          }}
        />
      )}

      {/* 4. Modal phòng tranh chấp & khiếu nại */}
      {showDisputeModal && contract && (
        <ContractDisputeModal
          contract={contract}
          onClose={() => setShowDisputeModal(false)}
          onUpdated={() => {
            void loadData(true);
          }}
        />
      )}

      {/* 5. Modal chi tiết hóa đơn */}
      {selectedInvoice && (
        <InvoiceDetailModal
          invoice={selectedInvoice}
          currentUserRole={user?.role}
          currentUserId={user?.id}
          onClose={() => setSelectedInvoice(null)}
          onRefresh={(updated) => {
            setSelectedInvoice(current => current?.id === updated.id ? updated : current);
            void loadData(true);
          }}
        />
      )}
    </div>
  );
}
