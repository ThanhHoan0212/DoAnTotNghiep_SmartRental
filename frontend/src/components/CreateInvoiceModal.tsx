import React, { useState, useEffect } from 'react';
import {
  X,
  FilePlus,
  Zap,
  Droplet,
  Wifi,
  Calendar,
  AlertCircle,
  CheckCircle,
} from 'lucide-react';
import type { CreateInvoicePayload, InvoiceDetail, WaterCalculationType } from '../types/invoice';
import type { Contract } from '../types/contract';
import { invoiceService } from '../services/invoiceService';
import './CreateInvoiceModal.css';
import ImageUploader from './ImageUploader';

interface CreateInvoiceModalProps {
  contracts: Contract[];
  initialContractId?: string;
  editInvoice?: InvoiceDetail | null;
  onClose: () => void;
  onSuccess: (created: InvoiceDetail) => void;
}

export const CreateInvoiceModal: React.FC<CreateInvoiceModalProps> = ({
  contracts,
  initialContractId,
  editInvoice,
  onClose,
  onSuccess,
}) => {
  const currentDate = new Date();
  const currentMonth = currentDate.getMonth() + 1;
  const currentYear = currentDate.getFullYear();

  // Active contracts only
  const activeContracts = contracts.filter((c) => c.status === 'ACTIVE');

  const [selectedContractId, setSelectedContractId] = useState<string>(
    editInvoice?.contractId || initialContractId || activeContracts[0]?.id || ''
  );

  const [billingMonth, setBillingMonth] = useState<number>(editInvoice?.billingMonth || currentMonth);
  const [billingYear, setBillingYear] = useState<number>(editInvoice?.billingYear || currentYear);
  const [periodStartDate, setPeriodStartDate] = useState<string>(editInvoice?.periodStartDate || '');
  const [periodEndDate, setPeriodEndDate] = useState<string>(editInvoice?.periodEndDate || '');

  // Default due date: 5th of next month
  const defaultDueDate = new Date(currentYear, currentMonth, 5).toISOString().split('T')[0];
  const [dueDate, setDueDate] = useState<string>(editInvoice?.dueDate || defaultDueDate);

  // 1. Tiền phòng
  const [roomRentAmount, setRoomRentAmount] = useState<number>(editInvoice?.roomRentAmount || 0);

  // 2. Điện
  const [electricityOldIndex, setElectricityOldIndex] = useState<number | ''>(editInvoice?.electricityOldIndex ?? '');
  const [electricityNewIndex, setElectricityNewIndex] = useState<number | ''>(editInvoice?.electricityNewIndex ?? '');
  const [electricityUnitPrice, setElectricityUnitPrice] = useState<number>(editInvoice?.electricityUnitPrice ?? 3500);
  const [electricityMeterImageUrl, setElectricityMeterImageUrl] = useState<string>(editInvoice?.electricityMeterImageUrl || '');

  // 3. Nước
  const [waterCalculationType, setWaterCalculationType] = useState<WaterCalculationType>(
    editInvoice?.waterCalculationType || 'BY_METER'
  );
  const [waterOldIndex, setWaterOldIndex] = useState<number | ''>(editInvoice?.waterOldIndex ?? '');
  const [waterNewIndex, setWaterNewIndex] = useState<number | ''>(editInvoice?.waterNewIndex ?? '');
  const [waterUsage, setWaterUsage] = useState<number | ''>(editInvoice?.waterUsage ?? '');
  const [waterUnitPrice, setWaterUnitPrice] = useState<number>(editInvoice?.waterUnitPrice ?? 25000);
  const [waterMeterImageUrl, setWaterMeterImageUrl] = useState<string>(editInvoice?.waterMeterImageUrl || '');

  // 4. Dịch vụ
  const [internetAmount, setInternetAmount] = useState<number>(editInvoice?.internetAmount || 0);
  const [garbageAmount, setGarbageAmount] = useState<number>(editInvoice?.garbageAmount || 0);
  const [parkingCount, setParkingCount] = useState<number>(editInvoice?.parkingCount || 0);
  const [parkingUnitPrice, setParkingUnitPrice] = useState<number>(100000);
  const [serviceAmount, setServiceAmount] = useState<number>(editInvoice?.serviceAmount || 0);
  const [otherAmount, setOtherAmount] = useState<number>(editInvoice?.otherAmount || 0);
  const [otherDescription, setOtherDescription] = useState<string>(editInvoice?.otherDescription || '');

  // 5. Giảm trừ
  const [discountAmount, setDiscountAmount] = useState<number>(editInvoice?.discountAmount || 0);
  const [discountReason, setDiscountReason] = useState<string>(editInvoice?.discountReason || '');

  const [notes, setNotes] = useState<string>(editInvoice?.notes || '');
  const [uploadingElectricity, setUploadingElectricity] = useState(false);
  const [uploadingWater, setUploadingWater] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Auto-fetch previous indexes when contract changes
  useEffect(() => {
    if (!selectedContractId || editInvoice) return;

    const chosen = activeContracts.find((c) => c.id === selectedContractId);
    if (chosen && chosen.monthlyRent) {
      setRoomRentAmount(chosen.monthlyRent);
    }

    // Fetch previous meter indexes
    invoiceService
      .getPreviousMeterIndexes(selectedContractId)
      .then((prev) => {
        if (prev.electricityIndex != null) setElectricityOldIndex(prev.electricityIndex);
        if (prev.electricityUnitPrice != null) setElectricityUnitPrice(prev.electricityUnitPrice);
        if (prev.waterIndex != null) setWaterOldIndex(prev.waterIndex);
        if (prev.waterUnitPrice != null) setWaterUnitPrice(prev.waterUnitPrice);
        if (prev.waterCalculationType) setWaterCalculationType(prev.waterCalculationType);
        if (prev.internetAmount != null) setInternetAmount(prev.internetAmount);
        if (prev.garbageAmount != null) setGarbageAmount(prev.garbageAmount);
        if (prev.serviceAmount != null) setServiceAmount(prev.serviceAmount);
      })
      .catch((err) => console.log('Previous indexes not available:', err));
  }, [selectedContractId]);

  // Calculations
  const electricityUsage =
    electricityOldIndex !== '' && electricityNewIndex !== '' && Number(electricityNewIndex) >= Number(electricityOldIndex)
      ? Number(electricityNewIndex) - Number(electricityOldIndex)
      : 0;
  const electricityAmount = electricityUsage * (electricityUnitPrice || 0);

  let waterCalcUsage = 0;
  let waterAmount = 0;
  if (waterCalculationType === 'BY_METER') {
    waterCalcUsage =
      waterOldIndex !== '' && waterNewIndex !== '' && Number(waterNewIndex) >= Number(waterOldIndex)
        ? Number(waterNewIndex) - Number(waterOldIndex)
        : 0;
    waterAmount = waterCalcUsage * (waterUnitPrice || 0);
  } else if (waterCalculationType === 'PER_PERSON') {
    waterCalcUsage = waterUsage !== '' ? Number(waterUsage) : 1;
    waterAmount = waterCalcUsage * (waterUnitPrice || 0);
  } else {
    waterAmount = waterUnitPrice || 0;
  }

  const parkingAmount = parkingCount * parkingUnitPrice;
  const totalAmount = Math.max(
    0,
    roomRentAmount +
      electricityAmount +
      waterAmount +
      internetAmount +
      garbageAmount +
      parkingAmount +
      serviceAmount +
      otherAmount -
      discountAmount
  );

  const handleSubmit = async (isIssued: boolean) => {
    if (loading || uploadingElectricity || uploadingWater) return;
    if (!selectedContractId) {
      setError('Vui lòng chọn hợp đồng thuê phòng.');
      return;
    }
    if (!dueDate) {
      setError('Vui lòng chọn hạn chót nộp tiền.');
      return;
    }
    if (electricityOldIndex !== '' && electricityNewIndex !== '' && Number(electricityNewIndex) < Number(electricityOldIndex)) {
      setError('Chỉ số điện mới không được nhỏ hơn chỉ số cũ.');
      return;
    }
    if (waterCalculationType === 'BY_METER' && waterOldIndex !== '' && waterNewIndex !== '' && Number(waterNewIndex) < Number(waterOldIndex)) {
      setError('Chỉ số nước mới không được nhỏ hơn chỉ số cũ.');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const payload: CreateInvoicePayload = {
        contractId: selectedContractId,
        billingMonth,
        billingYear,
        periodStartDate: periodStartDate || undefined,
        periodEndDate: periodEndDate || undefined,
        dueDate,
        roomRentAmount,
        electricityOldIndex: electricityOldIndex !== '' ? Number(electricityOldIndex) : undefined,
        electricityNewIndex: electricityNewIndex !== '' ? Number(electricityNewIndex) : undefined,
        electricityUnitPrice,
        electricityMeterImageUrl,
        waterCalculationType,
        waterOldIndex: waterOldIndex !== '' ? Number(waterOldIndex) : undefined,
        waterNewIndex: waterNewIndex !== '' ? Number(waterNewIndex) : undefined,
        waterUsage: waterCalculationType === 'PER_PERSON' && waterUsage !== '' ? Number(waterUsage) : undefined,
        waterUnitPrice,
        waterMeterImageUrl,
        internetAmount,
        garbageAmount,
        parkingCount,
        parkingAmount,
        serviceAmount,
        otherAmount,
        otherDescription: otherDescription || undefined,
        discountAmount,
        discountReason: discountReason || undefined,
        notes: notes || undefined,
        isIssued,
      };

      let result: InvoiceDetail;
      if (editInvoice) {
        result = await invoiceService.updateInvoice(editInvoice.id, payload);
      } else {
        result = await invoiceService.createInvoice(payload);
      }
      onSuccess(result);
    } catch (err: any) {
      setError(err.message || 'Không thể lưu hóa đơn. Vui lòng kiểm tra lại dữ liệu.');
    } finally {
      setLoading(false);
    }
  };

  const formatVND = (num: number) => num.toLocaleString('vi-VN') + ' ₫';

  return (
    <div className="cinv-modal-overlay" onClick={onClose}>
      <div className="cinv-modal-content" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="cinv-modal-header">
          <div className="cinv-modal-header-left">
            <div className="cinv-modal-header-icon">
              <FilePlus size={22} />
            </div>
            <div>
              <h3 className="cinv-modal-title">
                {editInvoice ? 'Chỉnh sửa hóa đơn tiền trọ' : 'Lập hóa đơn tiền trọ & dịch vụ mới'}
              </h3>
              <div className="cinv-modal-subtitle">
                Hệ thống tự động tính tiền phòng, chỉ số điện, nước và dịch vụ hàng tháng
              </div>
            </div>
          </div>
          <button className="cinv-modal-close" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        {/* Error message */}
        {error && (
          <div style={{ margin: '14px 24px 0 24px', padding: '10px 14px', background: '#fee2e2', color: '#b91c1c', borderRadius: 8, fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        {/* Body */}
        <div className="cinv-modal-body">
          {/* Section 1: Thông tin chung */}
          <div className="cinv-section">
            <h4 className="cinv-section-title">
              <Calendar size={18} color="#2563eb" /> Thông tin hợp đồng & Kỳ hóa đơn
            </h4>
            <div className="cinv-form-row">
              <div className="cinv-form-group" style={{ gridColumn: 'span 2' }}>
                <label>Hợp đồng phòng trọ (*):</label>
                <select
                  className="cinv-select"
                  value={selectedContractId}
                  onChange={(e) => (setSelectedContractId(e.target.value), setElectricityMeterImageUrl(''), setWaterMeterImageUrl(''))}
                  disabled={!!editInvoice || uploadingElectricity || uploadingWater}
                >
                  {activeContracts.length === 0 ? (
                    <option value="">Không có hợp đồng đang hoạt động</option>
                  ) : (
                    activeContracts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.roomTitle} (Mã HĐ: {c.contractCode}) - Khách: {c.tenantName} - {formatVND(c.monthlyRent)}/tháng
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            <div className="cinv-form-row">
              <div className="cinv-form-group">
                <label>Kỳ hóa đơn (Tháng):</label>
                <select
                  className="cinv-select"
                  value={billingMonth}
                  onChange={(e) => setBillingMonth(Number(e.target.value))}
                  disabled={!!editInvoice || uploadingElectricity || uploadingWater}
                >
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                    <option key={m} value={m}>Tháng {m}</option>
                  ))}
                </select>
              </div>

              <div className="cinv-form-group">
                <label>Năm:</label>
                <input
                  type="number"
                  className="cinv-input"
                  value={billingYear}
                  onChange={(e) => setBillingYear(Number(e.target.value))}
                  disabled={!!editInvoice || uploadingElectricity || uploadingWater}
                />
              </div>

              <div className="cinv-form-group">
                <label>Hạn chót thanh toán (*):</label>
                <input
                  type="date"
                  className="cinv-input"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                />
              </div>
            </div>

            <div className="cinv-form-row">
              <div className="cinv-form-group">
                <label>Tiền thuê phòng cố định (VNĐ):</label>
                <input
                  type="number"
                  className="cinv-input"
                  value={roomRentAmount}
                  onChange={(e) => setRoomRentAmount(Number(e.target.value))}
                />
              </div>

              <div className="cinv-form-group">
                <label>Từ ngày (tùy chọn):</label>
                <input
                  type="date"
                  className="cinv-input"
                  value={periodStartDate}
                  onChange={(e) => setPeriodStartDate(e.target.value)}
                />
              </div>

              <div className="cinv-form-group">
                <label>Đến ngày (tùy chọn):</label>
                <input
                  type="date"
                  className="cinv-input"
                  value={periodEndDate}
                  onChange={(e) => setPeriodEndDate(e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* Section 2: Tiền điện */}
          <div className="cinv-section">
            <h4 className="cinv-section-title">
              <Zap size={18} color="#eab308" /> Chỉ số & Tiền điện
            </h4>
            <div className="cinv-form-row">
              <div className="cinv-form-group">
                <label>Chỉ số cũ (kWh):</label>
                <input
                  type="number"
                  className="cinv-input"
                  placeholder="Ví dụ: 120"
                  value={electricityOldIndex}
                  onChange={(e) => setElectricityOldIndex(e.target.value === '' ? '' : Number(e.target.value))}
                />
              </div>

              <div className="cinv-form-group">
                <label>Chỉ số mới (kWh):</label>
                <input
                  type="number"
                  className="cinv-input"
                  placeholder="Ví dụ: 185"
                  value={electricityNewIndex}
                  onChange={(e) => setElectricityNewIndex(e.target.value === '' ? '' : Number(e.target.value))}
                />
              </div>

              <div className="cinv-form-group">
                <label>Đơn giá điện (đ/kWh):</label>
                <input
                  type="number"
                  className="cinv-input"
                  value={electricityUnitPrice}
                  onChange={(e) => setElectricityUnitPrice(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="cinv-calc-preview">
              <span>Tiêu thụ: <strong>{electricityUsage} kWh</strong> × {formatVND(electricityUnitPrice)}</span>
              <span>Thành tiền điện: <strong>{formatVND(electricityAmount)}</strong></span>
            </div>

            <ImageUploader key={`electricityMeterImageUrl-${selectedContractId}`} label="Ảnh đồng hồ điện" purpose="METER" contractId={selectedContractId}
              value={electricityMeterImageUrl ? [electricityMeterImageUrl] : []} onChange={urls => setElectricityMeterImageUrl(urls[0] || '')}
              disabled={loading || !selectedContractId} onBusyChange={setUploadingElectricity} />
          </div>

          {/* Section 3: Tiền nước */}
          <div className="cinv-section">
            <h4 className="cinv-section-title">
              <Droplet size={18} color="#0284c7" /> Chỉ số & Tiền nước
            </h4>
            <div className="cinv-form-row">
              <div className="cinv-form-group">
                <label>Phương thức tính nước:</label>
                <select
                  className="cinv-select"
                  value={waterCalculationType}
                  onChange={(e) => setWaterCalculationType(e.target.value as WaterCalculationType)}
                >
                  <option value="BY_METER">Theo đồng hồ nước (m³)</option>
                  <option value="PER_PERSON">Theo số người ở (đầu người)</option>
                  <option value="FIXED_ROOM">Khoán cố định theo phòng</option>
                </select>
              </div>

              {waterCalculationType === 'BY_METER' && (
                <>
                  <div className="cinv-form-group">
                    <label>Chỉ số nước cũ (m³):</label>
                    <input
                      type="number"
                      className="cinv-input"
                      placeholder="Số cũ"
                      value={waterOldIndex}
                      onChange={(e) => setWaterOldIndex(e.target.value === '' ? '' : Number(e.target.value))}
                    />
                  </div>
                  <div className="cinv-form-group">
                    <label>Chỉ số nước mới (m³):</label>
                    <input
                      type="number"
                      className="cinv-input"
                      placeholder="Số mới"
                      value={waterNewIndex}
                      onChange={(e) => setWaterNewIndex(e.target.value === '' ? '' : Number(e.target.value))}
                    />
                  </div>
                </>
              )}

              {waterCalculationType === 'PER_PERSON' && (
                <div className="cinv-form-group">
                  <label>Số người ở:</label>
                  <input
                    type="number"
                    className="cinv-input"
                    placeholder="Số người"
                    value={waterUsage}
                    onChange={(e) => setWaterUsage(e.target.value === '' ? '' : Number(e.target.value))}
                  />
                </div>
              )}

              <div className="cinv-form-group">
                <label>Đơn giá nước (VNĐ):</label>
                <input
                  type="number"
                  className="cinv-input"
                  value={waterUnitPrice}
                  onChange={(e) => setWaterUnitPrice(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="cinv-calc-preview">
              <span>
                {waterCalculationType === 'BY_METER' ? `Tiêu thụ: ${waterCalcUsage} m³` : waterCalculationType === 'PER_PERSON' ? `${waterCalcUsage} người` : 'Khoán phòng'}
                {' '}× {formatVND(waterUnitPrice)}
              </span>
              <span>Thành tiền nước: <strong>{formatVND(waterAmount)}</strong></span>
            </div>

            <ImageUploader key={`waterMeterImageUrl-${selectedContractId}`} label="Ảnh đồng hồ nước" purpose="METER" contractId={selectedContractId}
              value={waterMeterImageUrl ? [waterMeterImageUrl] : []} onChange={urls => setWaterMeterImageUrl(urls[0] || '')}
              disabled={loading || !selectedContractId} onBusyChange={setUploadingWater} />
          </div>

          {/* Section 4: Dịch vụ & Phụ phí */}
          <div className="cinv-section">
            <h4 className="cinv-section-title">
              <Wifi size={18} color="#6366f1" /> Dịch vụ & Phụ phí
            </h4>
            <div className="cinv-form-row">
              <div className="cinv-form-group">
                <label>Internet / Wifi (VNĐ):</label>
                <input
                  type="number"
                  className="cinv-input"
                  value={internetAmount}
                  onChange={(e) => setInternetAmount(Number(e.target.value))}
                />
              </div>

              <div className="cinv-form-group">
                <label>Vệ sinh & Rác (VNĐ):</label>
                <input
                  type="number"
                  className="cinv-input"
                  value={garbageAmount}
                  onChange={(e) => setGarbageAmount(Number(e.target.value))}
                />
              </div>

              <div className="cinv-form-group">
                <label>Số lượng xe gửi:</label>
                <input
                  type="number"
                  className="cinv-input"
                  value={parkingCount}
                  onChange={(e) => setParkingCount(Number(e.target.value))}
                />
              </div>

              <div className="cinv-form-group">
                <label>Tiền gửi xe (VNĐ):</label>
                <input
                  type="number"
                  className="cinv-input"
                  value={parkingAmount}
                  onChange={(e) => setParkingUnitPrice(parkingCount > 0 ? Number(e.target.value) / parkingCount : 0)}
                />
              </div>
            </div>

            <div className="cinv-form-row">
              <div className="cinv-form-group">
                <label>Phí dịch vụ chung / Quản lý (VNĐ):</label>
                <input
                  type="number"
                  className="cinv-input"
                  value={serviceAmount}
                  onChange={(e) => setServiceAmount(Number(e.target.value))}
                />
              </div>

              <div className="cinv-form-group">
                <label>Phát sinh khác (VNĐ):</label>
                <input
                  type="number"
                  className="cinv-input"
                  value={otherAmount}
                  onChange={(e) => setOtherAmount(Number(e.target.value))}
                />
              </div>

              <div className="cinv-form-group" style={{ gridColumn: 'span 2' }}>
                <label>Mô tả chi phí phát sinh (nếu có):</label>
                <input
                  type="text"
                  className="cinv-input"
                  placeholder="Ví dụ: Thay bóng đèn, phí gửi chìa khóa..."
                  value={otherDescription}
                  onChange={(e) => setOtherDescription(e.target.value)}
                />
              </div>
            </div>

            {/* Giảm trừ */}
            <div className="cinv-form-row" style={{ marginTop: 10, borderTop: '1px dashed #cbd5e1', paddingTop: 12 }}>
              <div className="cinv-form-group">
                <label style={{ color: '#16a34a' }}>Giảm trừ / Khuyến mãi (VNĐ):</label>
                <input
                  type="number"
                  className="cinv-input"
                  placeholder="0"
                  value={discountAmount}
                  onChange={(e) => setDiscountAmount(Number(e.target.value))}
                />
              </div>
              <div className="cinv-form-group" style={{ gridColumn: 'span 2' }}>
                <label>Lý do giảm trừ:</label>
                <input
                  type="text"
                  className="cinv-input"
                  placeholder="Ví dụ: Khuyến mãi tháng đầu, bớt tiền bảo trì..."
                  value={discountReason}
                  onChange={(e) => setDiscountReason(e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* Section 5: Ghi chú */}
          <div className="cinv-section" style={{ marginBottom: 10 }}>
            <label style={{ fontSize: '0.84rem', fontWeight: 600, display: 'block', marginBottom: 6 }}>
              Ghi chú gửi người thuê (tùy chọn):
            </label>
            <textarea
              className="cinv-textarea"
              rows={2}
              placeholder="Ví dụ: Vui lòng chuyển khoản đúng hạn trước mùng 5..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              style={{ width: '100%' }}
            />
          </div>

          {/* Live Total Card */}
          <div className="cinv-live-total-card">
            <div>
              <div className="cinv-live-total-label">TỔNG CỘNG TIỀN HÓA ĐƠN DỰ KIẾN:</div>
              <div style={{ fontSize: '0.8rem', color: '#94a3b8', marginTop: 2 }}>
                Bao gồm tiền phòng + điện + nước + dịch vụ - giảm trừ
              </div>
            </div>
            <div className="cinv-live-total-val">{formatVND(totalAmount)}</div>
          </div>
        </div>

        {/* Footer */}
        <div className="cinv-modal-footer">
          <button className="btn btn-secondary" onClick={onClose} disabled={loading || uploadingElectricity || uploadingWater}>
            Hủy bỏ
          </button>
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              className="btn btn-outline"
              onClick={() => handleSubmit(false)}
              disabled={loading || uploadingElectricity || uploadingWater}
            >
              {loading ? 'Đang lưu...' : 'Lưu bản nháp (DRAFT)'}
            </button>
            <button
              className="btn btn-primary"
              onClick={() => handleSubmit(true)}
              disabled={loading || uploadingElectricity || uploadingWater}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <CheckCircle size={16} />
              {loading ? 'Đang xử lý...' : 'Phát hành hóa đơn (ISSUED)'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
