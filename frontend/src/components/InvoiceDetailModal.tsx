import React, { useState } from 'react';
import {
  X,
  Printer,
  CreditCard,
  CheckCircle,
  AlertCircle,
  FileText,
  Zap,
  Droplet,
  Wifi,
  Trash2,
  Car,
  Send,
  Ban,
  Camera,
} from 'lucide-react';
import type { InvoiceDetail, ConfirmPaymentPayload } from '../types/invoice';
import { invoiceService } from '../services/invoiceService';
import { useAppDialog } from '../context/appDialogContext';
import './InvoiceDetailModal.css';
import UploadedImage from './UploadedImage';

interface InvoiceDetailModalProps {
  invoice: InvoiceDetail;
  currentUserRole?: string;
  currentUserId?: string;
  onClose: () => void;
  onRefresh: () => void;
  onEdit?: (invoice: InvoiceDetail) => void;
}

export const InvoiceDetailModal: React.FC<InvoiceDetailModalProps> = ({
  invoice,
  currentUserRole,
  currentUserId,
  onClose,
  onRefresh,
  onEdit,
}) => {
  const { confirmAction, requestText } = useAppDialog();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showConfirmCashModal, setShowConfirmCashModal] = useState(false);
  const [cashNotes, setCashNotes] = useState('');
  const [cashMethod, setCashMethod] = useState<'CASH' | 'BANK_TRANSFER'>('CASH');
  const [selectedPhoto, setSelectedPhoto] = useState<string | null>(null);

  const isLandlord = currentUserRole === 'LANDLORD' || currentUserId === invoice.landlordId || currentUserRole === 'ADMIN';
  const isTenant = currentUserRole === 'TENANT' || currentUserId === invoice.tenantId;

  const formatVND = (amt?: number) => {
    if (amt == null) return '0 ₫';
    return amt.toLocaleString('vi-VN') + ' ₫';
  };

  const handlePrint = () => {
    window.print();
  };

  // Phát hành hóa đơn (DRAFT -> ISSUED)
  const handleIssue = async () => {
    try {
      setLoading(true);
      setError(null);
      await invoiceService.issueInvoice(invoice.id);
      onRefresh();
    } catch (err: any) {
      setError(err.message || 'Không thể phát hành hóa đơn.');
    } finally {
      setLoading(false);
    }
  };

  // Hủy hóa đơn
  const handleCancel = async () => {
    const reason = await requestText({
      title: 'Hủy hóa đơn?',
      message: `Hóa đơn ${invoice.invoiceCode} sẽ chuyển sang trạng thái đã hủy.`,
      tone: 'danger',
      inputLabel: 'Lý do hủy (không bắt buộc)',
      placeholder: 'Nhập lý do hủy hóa đơn',
      confirmLabel: 'Hủy hóa đơn',
    });
    if (reason === null) return;
    try {
      setLoading(true);
      setError(null);
      await invoiceService.cancelInvoice(invoice.id, reason);
      onRefresh();
    } catch (err: any) {
      setError(err.message || 'Không thể hủy hóa đơn.');
    } finally {
      setLoading(false);
    }
  };

  // Xác nhận thu tiền mặt / chuyển khoản (Chủ nhà)
  const handleConfirmCashSubmit = async () => {
    try {
      setLoading(true);
      setError(null);
      const payload: ConfirmPaymentPayload = {
        paymentMethod: cashMethod,
        paidAmount: invoice.totalAmount,
        paymentNotes: cashNotes || undefined,
      };
      await invoiceService.confirmManualPayment(invoice.id, payload);
      setShowConfirmCashModal(false);
      onRefresh();
    } catch (err: any) {
      setError(err.message || 'Không thể xác nhận thanh toán.');
    } finally {
      setLoading(false);
    }
  };

  // Thanh toán qua VNPAY (Người thuê)
  const handlePayVnpay = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await invoiceService.createVnpayPayment(invoice.id);
      if (res.paymentUrl) {
        window.location.href = res.paymentUrl;
      }
    } catch (err: any) {
      setError(err.message || 'Không thể tạo liên kết VNPAY.');
      setLoading(false);
    }
  };

  // Demo Sandbox Confirm (Giả lập thanh toán thành công trong dev)
  const handleSandboxConfirm = async () => {
    if (!await confirmAction({
      title: 'Xác nhận thanh toán thử',
      message: 'Thao tác này ghi nhận hóa đơn đã thanh toán trong môi trường VNPAY Sandbox.',
      detail: { label: 'Số tiền mô phỏng', value: `${invoice.totalAmount.toLocaleString('vi-VN')} ₫` },
      tone: 'payment',
      confirmLabel: 'Xác nhận mô phỏng',
    })) return;
    try {
      setLoading(true);
      setError(null);
      await invoiceService.confirmVnpayPaymentSandbox(invoice.id);
      onRefresh();
    } catch (err: any) {
      setError(err.message || 'Lỗi xác nhận Sandbox.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="invoice-modal-overlay" onClick={onClose}>
      <div className="invoice-modal-content" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="invoice-modal-header">
          <div className="invoice-modal-header-left">
            <div className="invoice-modal-header-icon">
              <FileText size={22} />
            </div>
            <div>
              <h3 className="invoice-modal-title">Hóa đơn tiền thuê & dịch vụ phòng</h3>
              <div className="invoice-modal-subtitle">
                Mã HĐ: <strong>{invoice.invoiceCode}</strong> • Kỳ: Tháng {invoice.billingMonth}/{invoice.billingYear}
              </div>
            </div>
          </div>
          <button className="invoice-modal-close" onClick={onClose} title="Đóng">
            <X size={20} />
          </button>
        </div>

        {/* Error notification */}
        {error && (
          <div style={{ margin: '12px 24px 0 24px', padding: '10px 14px', background: '#fee2e2', color: '#b91c1c', borderRadius: 8, fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        {/* Body (Printable Bill Paper) */}
        <div className="invoice-modal-body">
          <div className="invoice-paper">
            {/* Top Brand & Status */}
            <div className="invoice-paper-top">
              <div>
                <div className="invoice-brand-title">PHIẾU BÁO TIỀN PHÒNG & DỊCH VỤ</div>
                <div className="invoice-brand-sub">Hệ thống Quản lý Thuê trọ Thông minh SmartRental</div>
                <div style={{ marginTop: 6, fontSize: '0.84rem', color: '#475569' }}>
                  Hợp đồng thuê: <strong>{invoice.contractCode}</strong>
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span className={`invoice-badge-status invoice-badge-${invoice.status}`}>
                  {invoice.statusDisplayName}
                </span>
                <div style={{ marginTop: 8, fontSize: '0.82rem', color: '#64748b' }}>
                  Hạn nộp: <strong style={{ color: invoice.status === 'OVERDUE' ? '#dc2626' : '#1e293b' }}>{invoice.dueDate}</strong>
                </div>
              </div>
            </div>

            {/* Room & Parties Info */}
            <div className="invoice-info-grid">
              <div className="invoice-info-block">
                <h4>Thông tin phòng & Bên thuê</h4>
                <p><strong>Phòng:</strong> {invoice.roomTitle}</p>
                <p><strong>Địa chỉ:</strong> {invoice.roomAddress}</p>
                <p><strong>Người thuê:</strong> {invoice.tenantName} ({invoice.tenantPhone || invoice.tenantEmail})</p>
              </div>
              <div className="invoice-info-block">
                <h4>Thông tin Bên cho thuê</h4>
                <p><strong>Chủ nhà:</strong> {invoice.landlordName}</p>
                <p><strong>Số điện thoại:</strong> {invoice.landlordPhone || 'Chưa cập nhật'}</p>
                <p><strong>Kỳ thu phí:</strong> Tháng {invoice.billingMonth}/{invoice.billingYear}
                  {invoice.periodStartDate && invoice.periodEndDate ? ` (${invoice.periodStartDate} → ${invoice.periodEndDate})` : ''}
                </p>
              </div>
            </div>

            {/* Items Table */}
            <table className="invoice-items-table">
              <thead>
                <tr>
                  <th style={{ width: '40px' }}>STT</th>
                  <th>Khoản mục chi phí</th>
                  <th style={{ width: '130px' }}>Chỉ số / Số lượng</th>
                  <th style={{ width: '110px' }} className="invoice-td-number">Đơn giá</th>
                  <th style={{ width: '130px' }} className="invoice-td-number">Thành tiền</th>
                </tr>
              </thead>
              <tbody>
                {/* 1. Tiền phòng */}
                <tr>
                  <td>1</td>
                  <td>
                    <strong>Tiền thuê phòng tháng {invoice.billingMonth}/{invoice.billingYear}</strong>
                  </td>
                  <td>1 tháng</td>
                  <td className="invoice-td-number">{formatVND(invoice.roomRentAmount)}</td>
                  <td className="invoice-td-number"><strong>{formatVND(invoice.roomRentAmount)}</strong></td>
                </tr>

                {/* 2. Tiền điện */}
                <tr>
                  <td>2</td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Zap size={16} color="#eab308" />
                      <strong>Tiền điện sinh hoạt</strong>
                    </div>
                    {invoice.electricityOldIndex != null && invoice.electricityNewIndex != null && (
                      <div className="invoice-meter-detail">
                        Số cũ: {invoice.electricityOldIndex} • Số mới: {invoice.electricityNewIndex}
                      </div>
                    )}
                    {invoice.electricityMeterImageUrl && (
                      <div
                        className="invoice-meter-photo-link"
                        onClick={() => setSelectedPhoto(invoice.electricityMeterImageUrl || null)}
                      >
                        <Camera size={13} /> Xem ảnh đồng hồ điện
                      </div>
                    )}
                  </td>
                  <td>
                    {invoice.electricityUsage != null ? `${invoice.electricityUsage} kWh` : '-'}
                  </td>
                  <td className="invoice-td-number">{formatVND(invoice.electricityUnitPrice)}</td>
                  <td className="invoice-td-number"><strong>{formatVND(invoice.electricityAmount)}</strong></td>
                </tr>

                {/* 3. Tiền nước */}
                <tr>
                  <td>3</td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Droplet size={16} color="#0284c7" />
                      <strong>Tiền nước sinh hoạt</strong>
                    </div>
                    <div className="invoice-meter-detail">
                      Cách tính: {invoice.waterCalculationTypeDisplayName}
                      {invoice.waterCalculationType === 'BY_METER' && invoice.waterOldIndex != null && (
                        <span> (Cũ: {invoice.waterOldIndex} • Mới: {invoice.waterNewIndex})</span>
                      )}
                    </div>
                    {invoice.waterMeterImageUrl && (
                      <div
                        className="invoice-meter-photo-link"
                        onClick={() => setSelectedPhoto(invoice.waterMeterImageUrl || null)}
                      >
                        <Camera size={13} /> Xem ảnh đồng hồ nước
                      </div>
                    )}
                  </td>
                  <td>
                    {invoice.waterCalculationType === 'BY_METER' && invoice.waterUsage != null
                      ? `${invoice.waterUsage} m³`
                      : invoice.waterCalculationType === 'PER_PERSON'
                      ? `${invoice.waterUsage || 1} người`
                      : 'Khoán phòng'}
                  </td>
                  <td className="invoice-td-number">{formatVND(invoice.waterUnitPrice)}</td>
                  <td className="invoice-td-number"><strong>{formatVND(invoice.waterAmount)}</strong></td>
                </tr>

                {/* 4. Internet */}
                {invoice.internetAmount > 0 && (
                  <tr>
                    <td>4</td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Wifi size={16} color="#6366f1" />
                        <span>Internet / Wifi tốc độ cao</span>
                      </div>
                    </td>
                    <td>Gói tháng</td>
                    <td className="invoice-td-number">{formatVND(invoice.internetAmount)}</td>
                    <td className="invoice-td-number"><strong>{formatVND(invoice.internetAmount)}</strong></td>
                  </tr>
                )}

                {/* 5. Rác */}
                {invoice.garbageAmount > 0 && (
                  <tr>
                    <td>5</td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Trash2 size={16} color="#64748b" />
                        <span>Vệ sinh & Thu gom rác</span>
                      </div>
                    </td>
                    <td>Theo phòng</td>
                    <td className="invoice-td-number">{formatVND(invoice.garbageAmount)}</td>
                    <td className="invoice-td-number"><strong>{formatVND(invoice.garbageAmount)}</strong></td>
                  </tr>
                )}

                {/* 6. Gửi xe */}
                {invoice.parkingAmount > 0 && (
                  <tr>
                    <td>6</td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Car size={16} color="#059669" />
                        <span>Phí giữ xe ({invoice.parkingCount} xe)</span>
                      </div>
                    </td>
                    <td>{invoice.parkingCount} xe</td>
                    <td className="invoice-td-number">-</td>
                    <td className="invoice-td-number"><strong>{formatVND(invoice.parkingAmount)}</strong></td>
                  </tr>
                )}

                {/* 7. Phí dịch vụ chung */}
                {invoice.serviceAmount > 0 && (
                  <tr>
                    <td>7</td>
                    <td>Phí dịch vụ & Quản lý tòa nhà (Thang máy, đèn hành lang)</td>
                    <td>Theo tháng</td>
                    <td className="invoice-td-number">{formatVND(invoice.serviceAmount)}</td>
                    <td className="invoice-td-number"><strong>{formatVND(invoice.serviceAmount)}</strong></td>
                  </tr>
                )}

                {/* 8. Chi phí khác */}
                {invoice.otherAmount > 0 && (
                  <tr>
                    <td>8</td>
                    <td>
                      <span>Chi phí phát sinh khác</span>
                      {invoice.otherDescription && (
                        <div className="invoice-meter-detail">{invoice.otherDescription}</div>
                      )}
                    </td>
                    <td>-</td>
                    <td className="invoice-td-number">-</td>
                    <td className="invoice-td-number"><strong>{formatVND(invoice.otherAmount)}</strong></td>
                  </tr>
                )}
              </tbody>
            </table>

            {/* Totals Summary */}
            <div className="invoice-summary-box">
              {invoice.discountAmount > 0 && (
                <div className="invoice-summary-row discount">
                  <span>Giảm trừ / Khuyến mãi ({invoice.discountReason || 'Ưu đãi'}):</span>
                  <span>- {formatVND(invoice.discountAmount)}</span>
                </div>
              )}
              <div className="invoice-summary-row total">
                <span>TỔNG CỘNG THANH TOÁN:</span>
                <span className="invoice-total-amount">{formatVND(invoice.totalAmount)}</span>
              </div>
            </div>

            {/* Notes if any */}
            {invoice.notes && (
              <div style={{ marginTop: 16, padding: '10px 14px', background: '#f8fafc', borderRadius: 8, fontSize: '0.85rem', color: '#475569' }}>
                <strong>Ghi chú:</strong> {invoice.notes}
              </div>
            )}

            {/* Paid Stamp / Confirmation details */}
            {invoice.status === 'PAID' && (
              <div className="invoice-paid-stamp">
                <CheckCircle size={24} />
                <div>
                  <strong>ĐÃ THANH TOÁN THÀNH CÔNG</strong>
                  <div style={{ fontSize: '0.8rem', marginTop: 2 }}>
                    Phương thức: {invoice.paymentMethodDisplayName || invoice.paymentMethod}
                    {invoice.paidAt && ` • Lúc: ${new Date(invoice.paidAt).toLocaleString('vi-VN')}`}
                    {invoice.paidAmount && ` • Đã thu: ${formatVND(invoice.paidAmount)}`}
                    {invoice.paymentNotes && ` • Ghi chú: ${invoice.paymentNotes}`}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer Actions */}
        <div className="invoice-modal-footer">
          <div className="invoice-footer-left">
            <button className="btn btn-outline" onClick={handlePrint} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Printer size={16} /> In hóa đơn
            </button>

            {isLandlord && invoice.status === 'DRAFT' && onEdit && (
              <button className="btn btn-outline" onClick={() => onEdit(invoice)}>
                Chỉnh sửa
              </button>
            )}

            {isLandlord && invoice.status !== 'PAID' && invoice.status !== 'CANCELLED' && (
              <button
                className="btn btn-outline"
                style={{ color: '#dc2626', borderColor: '#fca5a5' }}
                onClick={handleCancel}
                disabled={loading}
              >
                <Ban size={15} /> Hủy hóa đơn
              </button>
            )}
          </div>

          <div className="invoice-footer-right">
            {/* If Landlord and DRAFT: Issue button */}
            {isLandlord && invoice.status === 'DRAFT' && (
              <button className="btn btn-primary" onClick={handleIssue} disabled={loading} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Send size={16} /> Phát hành hóa đơn
              </button>
            )}

            {/* If Landlord and ISSUED: Confirm cash/bank button */}
            {isLandlord && (invoice.status === 'ISSUED' || invoice.status === 'OVERDUE') && (
              <button
                className="btn btn-success"
                onClick={() => setShowConfirmCashModal(true)}
                disabled={loading}
                style={{ background: '#10b981', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: 8, display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}
              >
                <CheckCircle size={16} /> Xác nhận đã thu tiền
              </button>
            )}

            {/* If Tenant and ISSUED: Pay via VNPAY */}
            {isTenant && (invoice.status === 'ISSUED' || invoice.status === 'OVERDUE') && (
              <>
                <button
                  className="btn btn-primary"
                  onClick={handlePayVnpay}
                  disabled={loading}
                  style={{ background: '#0284c7', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                >
                  <CreditCard size={16} /> Thanh toán qua VNPAY
                </button>

                <button
                  className="btn btn-outline"
                  onClick={handleSandboxConfirm}
                  disabled={loading}
                  title="Mô phỏng thanh toán trực tiếp qua môi trường thử nghiệm"
                  style={{ fontSize: '0.82rem', borderColor: '#93c5fd', color: '#1d4ed8' }}
                >
                  Thử nghiệm (Sandbox)
                </button>
              </>
            )}

            <button className="btn btn-secondary" onClick={onClose}>
              Đóng
            </button>
          </div>
        </div>

        {/* Sub-modal: Confirm Manual Payment (Cash / Bank Transfer) */}
        {showConfirmCashModal && (
          <div className="invoice-modal-overlay" style={{ zIndex: 1100 }}>
            <div style={{ background: '#fff', padding: 24, borderRadius: 14, width: '100%', maxWidth: 440, boxShadow: '0 20px 25px -5px rgba(0,0,0,0.2)' }}>
              <h3 style={{ margin: '0 0 12px 0', fontSize: '1.1rem', color: '#0f172a' }}>Xác nhận thu tiền hóa đơn</h3>
              <p style={{ fontSize: '0.88rem', color: '#64748b', marginBottom: 16 }}>
                Xác nhận đã nhận đủ số tiền <strong>{formatVND(invoice.totalAmount)}</strong> cho hóa đơn {invoice.invoiceCode}.
              </p>

              <div style={{ marginBottom: 14 }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 6 }}>Hình thức thanh toán:</label>
                <select
                  value={cashMethod}
                  onChange={(e) => setCashMethod(e.target.value as any)}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid #cbd5e1' }}
                >
                  <option value="CASH">Tiền mặt tại phòng</option>
                  <option value="BANK_TRANSFER">Chuyển khoản trực tiếp vào tài khoản chủ nhà</option>
                </select>
              </div>

              <div style={{ marginBottom: 16 }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 6 }}>Ghi chú xác nhận (tùy chọn):</label>
                <textarea
                  value={cashNotes}
                  onChange={(e) => setCashNotes(e.target.value)}
                  placeholder="Ví dụ: Đã nhận tiền mặt chiều ngày 01/11..."
                  rows={3}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.88rem' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button className="btn btn-secondary" onClick={() => setShowConfirmCashModal(false)} disabled={loading}>
                  Hủy
                </button>
                <button className="btn btn-primary" onClick={handleConfirmCashSubmit} disabled={loading}>
                  {loading ? 'Đang lưu...' : 'Xác nhận thu tiền'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Photo preview modal */}
        {selectedPhoto && (
          <div className="invoice-modal-overlay" style={{ zIndex: 1200 }} onClick={() => setSelectedPhoto(null)}>
            <div style={{ maxWidth: 600, maxHeight: '80vh', position: 'relative' }} onClick={(e) => e.stopPropagation()}>
              <UploadedImage src={selectedPhoto} alt="Chỉ số đồng hồ" style={{ width: '100%', maxHeight: '80vh', objectFit: 'contain', borderRadius: 8 }} />
              <button
                onClick={() => setSelectedPhoto(null)}
                style={{ position: 'absolute', top: 10, right: 10, background: '#000', color: '#fff', border: 'none', borderRadius: '50%', width: 32, height: 32, cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
