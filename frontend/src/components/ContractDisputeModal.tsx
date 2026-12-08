import { useState, useEffect, type FormEvent } from 'react';
import {
  Scale,
  X,
  Plus,
  AlertTriangle,
  CheckCircle2,
  FileText,
  DollarSign,
  Send,
  Link as LinkIcon,
  HelpCircle,
  ShieldAlert,
  Loader2,
  Download,
  MessageSquare
} from 'lucide-react';
import type { Contract } from '../types/contract';
import type {
  DisputeSummary,
  DisputeDetail,
  DisputeType,
  DisputeStatus,
  DisputeMessageType,
  DisputeResolutionType,
} from '../types/dispute';
import { contractDisputeService } from '../services/contractDisputeService';
import { useAuth } from '../context/AuthContext';
import './ContractDisputeModal.css';
import ImageUploader from './ImageUploader';
import UploadedImage from './UploadedImage';
import { isPrivateImage } from '../services/imageService';

interface ContractDisputeModalProps {
  contract: Contract;
  onClose: () => void;
  onUpdated?: () => void;
}

const disputeTypeLabels: Record<DisputeType, string> = {
  DEPOSIT: 'Tranh chấp tiền đặt cọc',
  RENT: 'Tranh chấp tiền thuê nhà',
  UTILITIES_SERVICES: 'Tranh chấp tiền điện, nước và dịch vụ',
  PROPERTY_DAMAGE: 'Hư hỏng tài sản',
  CONTRACT_BREACH: 'Vi phạm nghĩa vụ hợp đồng',
  COMMITMENT_VIOLATION: 'Không thực hiện đúng cam kết',
  HANDOVER_RETURN: 'Tranh chấp khi bàn giao và trả nhà',
  OTHER: 'Tranh chấp phát sinh khác',
};

const disputeStatusLabels: Record<DisputeStatus, string> = {
  OPEN: 'Mới tạo · Chờ phản hồi',
  RESPONDED: 'Đã phản hồi / đối chất',
  NEGOTIATING: 'Đang tự thương lượng',
  MEDIATION_REQUESTED: 'Đã yêu cầu BQT hòa giải',
  IN_MEDIATION: 'BQT đang chủ trì hòa giải',
  RESOLVED: 'Hòa giải thành công',
  UNRESOLVED: 'Hòa giải không thành · Lập biên bản',
  CANCELLED: 'Đã rút yêu cầu',
};

export default function ContractDisputeModal({
  contract: c,
  onClose,
  onUpdated,
}: ContractDisputeModalProps) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';

  const [disputes, setDisputes] = useState<DisputeSummary[]>([]);
  const [selectedDisputeId, setSelectedDisputeId] = useState<string | null>(null);
  const [activeDispute, setActiveDispute] = useState<DisputeDetail | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Form tạo hồ sơ tranh chấp
  const [newType, setNewType] = useState<DisputeType>('DEPOSIT');
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newClaimAmount, setNewClaimAmount] = useState('');
  const [newResolution, setNewResolution] = useState('');
  const [linkToClosure, setLinkToClosure] = useState(false);
  const [newExternalUrl, setNewExternalUrl] = useState('');
  const [newFile, setNewFile] = useState<File | null>(null);

  // Form gửi phản hồi / thương lượng
  const [responseContent, setResponseContent] = useState('');
  const [responseMsgType, setResponseMsgType] = useState<DisputeMessageType>('STATEMENT');
  const [proposedAmount, setProposedAmount] = useState('');
  const [responseFile, setResponseFile] = useState<File | null>(null);
  const [responseExternalUrl, setResponseExternalUrl] = useState('');

  const [uploadingNewImage, setUploadingNewImage] = useState(false);
  const [uploadingResponseImage, setUploadingResponseImage] = useState(false);

  // Dialog yêu cầu hòa giải
  const [showMediationReq, setShowMediationReq] = useState(false);
  const [mediationReason, setMediationReason] = useState('');

  // Dialog rút đơn
  const [showCancelReq, setShowCancelReq] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  // Dialog Admin hòa giải
  const [showAdminMediate, setShowAdminMediate] = useState(false);
  const [adminStatus, setAdminStatus] = useState<DisputeStatus>('IN_MEDIATION');
  const [adminResolutionType, setAdminResolutionType] = useState<DisputeResolutionType>('MEDIATED_SUCCESS');
  const [adminNote, setAdminNote] = useState('');
  const [adminAgreement, setAdminAgreement] = useState('');
  const [adminSettlementAmount, setAdminSettlementAmount] = useState('');

  // Tìm yêu cầu chấm dứt đang mở (nếu có)
  const openClosure = c.closureRequests?.find(
    (r) => r.status === 'PENDING' || r.status === 'ACCEPTED'
  );

  const loadDisputes = async (selectId?: string) => {
    setLoading(true);
    setError(null);
    try {
      const list = await contractDisputeService.getDisputesByContract(c.id);
      setDisputes(list);
      if (list.length > 0) {
        const targetId = selectId || selectedDisputeId || list[0].id;
        setSelectedDisputeId(targetId);
        const detail = await contractDisputeService.getDisputeDetail(c.id, targetId);
        setActiveDispute(detail);
        setIsCreating(false);
      } else {
        setSelectedDisputeId(null);
        setActiveDispute(null);
        setIsCreating(true);
      }
    } catch (err: unknown) {
      console.error('Lỗi tải tranh chấp:', err);
      setError(err instanceof Error ? err.message : 'Không thể tải thông tin tranh chấp.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDisputes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.id]);

  const handleSelectDispute = async (id: string) => {
    setSelectedDisputeId(id);
    setIsCreating(false);
    setError(null);
    setSuccessMsg(null);
    try {
      const detail = await contractDisputeService.getDisputeDetail(c.id, id);
      setActiveDispute(detail);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Lỗi tải chi tiết tranh chấp.');
    }
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting || uploadingNewImage || !newTitle.trim() || !newDesc.trim()) return;

    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const urls = newExternalUrl.trim() ? [newExternalUrl.trim()] : undefined;
      const claimVal = newClaimAmount.trim() ? Number(newClaimAmount) : undefined;
      const closureId = linkToClosure && openClosure ? openClosure.requestId : undefined;

      const detail = await contractDisputeService.createDispute(c.id, {
        disputeType: newType,
        title: newTitle.trim(),
        description: newDesc.trim(),
        claimAmount: claimVal,
        expectedResolution: newResolution.trim() || undefined,
        closureRequestId: closureId,
        externalUrls: urls,
      });

      if (newFile) {
        await contractDisputeService.uploadAttachment(c.id, detail.id, newFile);
      }

      setSuccessMsg('Đã tạo hồ sơ tranh chấp thành công!');
      setNewTitle('');
      setNewDesc('');
      setNewClaimAmount('');
      setNewResolution('');
      setNewFile(null);
      setNewExternalUrl('');
      await loadDisputes(detail.id);
      onUpdated?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Không thể tạo hồ sơ tranh chấp.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendMessage = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting || uploadingResponseImage || !activeDispute || !responseContent.trim()) return;

    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const urls = responseExternalUrl.trim() ? [responseExternalUrl.trim()] : undefined;
      const propAmt = proposedAmount.trim() ? Number(proposedAmount) : undefined;

      const updated = await contractDisputeService.postMessage(c.id, activeDispute.id, {
        content: responseContent.trim(),
        messageType: responseMsgType,
        proposedAmount: propAmt,
        externalUrls: urls,
      });

      if (responseFile) {
        const lastMsg = updated.messages[updated.messages.length - 1];
        await contractDisputeService.uploadAttachment(
          c.id,
          activeDispute.id,
          responseFile,
          lastMsg?.id
        );
      }

      setResponseContent('');
      setProposedAmount('');
      setResponseFile(null);
      setResponseExternalUrl('');
      setSuccessMsg('Đã gửi phản hồi / đối chất thành công.');
      await handleSelectDispute(activeDispute.id);
      onUpdated?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Không thể gửi phản hồi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestMediation = async () => {
    if (!activeDispute) return;
    setSubmitting(true);
    setError(null);
    try {
      await contractDisputeService.requestMediation(
        c.id,
        activeDispute.id,
        mediationReason.trim() || undefined
      );
      setShowMediationReq(false);
      setMediationReason('');
      setSuccessMsg('Đã gửi yêu cầu Ban quản trị SmartRental hỗ trợ hòa giải.');
      await handleSelectDispute(activeDispute.id);
      onUpdated?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Không thể gửi yêu cầu hòa giải.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelDispute = async () => {
    if (!activeDispute) return;
    setSubmitting(true);
    setError(null);
    try {
      await contractDisputeService.cancelDispute(
        c.id,
        activeDispute.id,
        cancelReason.trim() || undefined
      );
      setShowCancelReq(false);
      setCancelReason('');
      setSuccessMsg('Đã rút yêu cầu tranh chấp.');
      await handleSelectDispute(activeDispute.id);
      onUpdated?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Không thể rút đơn tranh chấp.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminMediate = async () => {
    if (!activeDispute || !adminNote.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const amt = adminSettlementAmount.trim() ? Number(adminSettlementAmount) : undefined;
      await contractDisputeService.adminMediate(c.id, activeDispute.id, {
        status: adminStatus,
        resolutionType: adminResolutionType,
        noteOrMinutes: adminNote.trim(),
        settlementAgreement: adminAgreement.trim() || undefined,
        settlementAmount: amt,
      });
      setShowAdminMediate(false);
      setAdminNote('');
      setAdminAgreement('');
      setAdminSettlementAmount('');
      setSuccessMsg('Đã ghi nhận kết luận hòa giải từ Quản trị viên.');
      await handleSelectDispute(activeDispute.id);
      onUpdated?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật kết quả hòa giải.');
    } finally {
      setSubmitting(false);
    }
  };

  const code = c.contractCode || c.contractNumber || c.id.slice(0, 8);

  return (
    <div className="dispute-modal-overlay" onClick={onClose}>
      <div className="dispute-modal-container" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="dispute-modal-header">
          <div className="dispute-header-title-box">
            <Scale size={24} color="#38bdf8" />
            <div>
              <h3>Hồ sơ Tranh chấp Hợp đồng</h3>
              <p>Mã HĐ: <strong>{code}</strong> · {c.roomTitle || c.room?.title || 'Phòng trọ'}</p>
            </div>
          </div>
          <button className="dispute-close-btn" onClick={onClose} aria-label="Đóng">
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="dispute-modal-body">
          {/* Top navigation selector */}
          <div className="dispute-nav-bar">
            <div className="dispute-selector-list">
              {disputes.map((d) => (
                <button
                  key={d.id}
                  className={`dispute-selector-tab ${selectedDisputeId === d.id && !isCreating ? 'active' : ''}`}
                  onClick={() => handleSelectDispute(d.id)}
                >
                  <FileText size={14} />
                  <span>{d.disputeCode}</span>
                  <span className={`dispute-status-badge dispute-status-${d.status}`} style={{ fontSize: '10px', padding: '1px 6px' }}>
                    {disputeStatusLabels[d.status]}
                  </span>
                </button>
              ))}
            </div>

            <button
              className="dispute-new-btn"
              onClick={() => {
                setIsCreating(true);
                setError(null);
                setSuccessMsg(null);
              }}
            >
              <Plus size={15} />
              Tạo tranh chấp mới
            </button>
          </div>

          {error && (
            <div role="alert" style={{ background: '#fee2e2', color: '#b91c1c', padding: '10px 14px', borderRadius: '8px', marginBottom: '14px', fontSize: '13px' }}>
              {error}
            </div>
          )}
          {successMsg && (
            <div role="status" style={{ background: '#dcfce7', color: '#15803d', padding: '10px 14px', borderRadius: '8px', marginBottom: '14px', fontSize: '13px' }}>
              {successMsg}
            </div>
          )}

          {loading ? (
            <div style={{ textAlign: 'center', padding: '60px 20px', color: '#64748b' }}>
              <Loader2 size={24} className="spin-animation" style={{ margin: '0 auto 10px', display: 'block' }} />
              <span>Đang tải thông tin tranh chấp…</span>
            </div>
          ) : isCreating ? (
            <div className="dispute-actions-card" style={{ marginTop: 0 }}>
              <h4>Khởi tạo Hồ sơ Tranh chấp Mới</h4>
              <p style={{ fontSize: '12.5px', color: '#64748b', marginTop: '-6px', marginBottom: '16px' }}>
                Hồ sơ tranh chấp bảo toàn hợp đồng gốc và hoạt động độc lập với quy trình chấm dứt. Cả hai bên có thể đối chất, gửi chứng cứ và yêu cầu BQT hòa giải.
              </p>

              <form onSubmit={handleCreateSubmit}>
                <div className="dispute-form-group">
                  <label>Loại vấn đề tranh chấp *</label>
                  <select
                    value={newType}
                    onChange={(e) => setNewType(e.target.value as DisputeType)}
                    disabled={submitting || uploadingNewImage || uploadingResponseImage}
                  >
                    {Object.entries(disputeTypeLabels).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="dispute-form-group">
                  <label>Tiêu đề vụ việc *</label>
                  <input
                    type="text"
                    required
                    maxLength={255}
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Ví dụ: Tranh chấp tiền đặt cọc khi bàn giao phòng"
                    disabled={submitting || uploadingNewImage || uploadingResponseImage}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                  <div className="dispute-form-group">
                    <label>Số tiền yêu cầu bồi thường / hoàn lại (VNĐ)</label>
                    <input
                      type="number"
                      min="0"
                      step="10000"
                      value={newClaimAmount}
                      onChange={(e) => setNewClaimAmount(e.target.value)}
                      placeholder="Ví dụ: 2000000"
                      disabled={submitting || uploadingNewImage || uploadingResponseImage}
                    />
                  </div>

                  <div className="dispute-form-group">
                    <label>Yêu cầu / Hướng giải quyết mong muốn</label>
                    <input
                      type="text"
                      value={newResolution}
                      onChange={(e) => setNewResolution(e.target.value)}
                      placeholder="Ví dụ: Hoàn trả 100% cọc sau khi cấn trừ điện nước"
                      disabled={submitting || uploadingNewImage || uploadingResponseImage}
                    />
                  </div>
                </div>

                {openClosure && (
                  <div style={{ margin: '8px 0 16px', padding: '10px 14px', background: '#eff6ff', borderRadius: '6px', border: '1px solid #bfdbfe' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: 600, color: '#1d4ed8' }}>
                      <input
                        type="checkbox"
                        checked={linkToClosure}
                        onChange={(e) => setLinkToClosure(e.target.checked)}
                        disabled={submitting || uploadingNewImage || uploadingResponseImage}
                      />
                      Liên kết với Yêu cầu chấm dứt hợp đồng đang mở (Lý do: {openClosure.reason})
                    </label>
                    <p style={{ margin: '4px 0 0 24px', fontSize: '12px', color: '#64748b' }}>
                      Hai hồ sơ sẽ được liên kết để đối soát nhưng vẫn duy trì trạng thái và tiến trình xử lý riêng biệt.
                    </p>
                  </div>
                )}

                <div className="dispute-form-group">
                  <label>Mô tả chi tiết sự việc & Căn cứ điều khoản hợp đồng *</label>
                  <textarea
                    required
                    rows={4}
                    value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    placeholder="Mô tả cụ thể thời gian, diễn biến sự việc, tổn thất phát sinh, căn cứ vi phạm…"
                    disabled={submitting || uploadingNewImage || uploadingResponseImage}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                  <div className="dispute-form-group">
                    <label>Đính kèm tài liệu hoặc video</label>
                    <input
                      type="file"
                      accept="video/*,.pdf,.doc,.docx"
                      onChange={(e) => setNewFile(e.target.files?.[0] || null)}
                      disabled={submitting || uploadingNewImage || uploadingResponseImage}
                    />
                  </div>

                  <ImageUploader label="Ảnh minh chứng" purpose="EVIDENCE" contractId={c.id}
                        value={newExternalUrl ? [newExternalUrl] : []} onChange={urls => setNewExternalUrl(urls[0] || '')}
                        disabled={submitting} onBusyChange={setUploadingNewImage} />
                </div>

                <div className="dispute-action-btns-row">
                  {disputes.length > 0 && (
                    <button
                      type="button"
                      className="dispute-btn-secondary"
                      onClick={() => setIsCreating(false)}
                      disabled={submitting || uploadingNewImage || uploadingResponseImage}
                    >
                      Quay lại danh sách
                    </button>
                  )}
                  <button type="submit" className="dispute-btn-primary" disabled={submitting || uploadingNewImage || uploadingResponseImage}>
                    {submitting ? <Loader2 size={15} className="spin-animation" /> : <Send size={15} />}
                    Gửi hồ sơ tranh chấp
                  </button>
                </div>
              </form>
            </div>
          ) : activeDispute ? (
            <div>
              {/* Summary Card */}
              <div className="dispute-summary-card">
                <div className="dispute-card-top">
                  <div>
                    <h4 className="dispute-card-title">{activeDispute.title}</h4>
                    <div className="dispute-card-meta">
                      <span>Mã hồ sơ: <strong>{activeDispute.disputeCode}</strong></span>
                      <span>Loại: <strong>{disputeTypeLabels[activeDispute.disputeType]}</strong></span>
                      <span>Người tạo: <strong>{activeDispute.creatorName} ({activeDispute.creatorRole})</strong></span>
                      <span>Bên bị khiếu nại: <strong>{activeDispute.respondentName} ({activeDispute.respondentRole})</strong></span>
                    </div>
                  </div>
                  <span className={`dispute-status-badge dispute-status-${activeDispute.status}`}>
                    {disputeStatusLabels[activeDispute.status]}
                  </span>
                </div>

                {activeDispute.claimAmount && (
                  <div style={{ marginTop: '8px', fontSize: '13px', color: '#b45309', fontWeight: 600 }}>
                    Số tiền yêu cầu giải quyết: {activeDispute.claimAmount.toLocaleString('vi-VN')} VNĐ
                  </div>
                )}
                {activeDispute.expectedResolution && (
                  <div style={{ marginTop: '4px', fontSize: '12.5px', color: '#475569' }}>
                    <strong>Nguyện vọng giải quyết:</strong> {activeDispute.expectedResolution}
                  </div>
                )}

                {/* Banner liên kết hồ sơ chấm dứt nếu có */}
                {activeDispute.closureRequestId && (
                  <div className="dispute-closure-link-banner">
                    <LinkIcon size={16} />
                    <div>
                      <strong>Hồ sơ liên kết với Yêu cầu chấm dứt hợp đồng:</strong>
                      {activeDispute.closureRequestReason ? ` "${activeDispute.closureRequestReason}"` : ' Đã liên kết.'}
                      {activeDispute.closureRequestStatus && ` (Trạng thái chấm dứt: ${activeDispute.closureRequestStatus})`}
                      <span style={{ display: 'block', fontSize: '11.5px', color: '#2563eb' }}>
                        * Hai hồ sơ được xử lý song song và bảo đảm tính độc lập.
                      </span>
                    </div>
                  </div>
                )}

                {/* Kết quả hòa giải nếu đã hoàn tất */}
                {activeDispute.status === 'RESOLVED' && (
                  <div className="dispute-settlement-result-box">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, marginBottom: '4px' }}>
                      <CheckCircle2 size={16} color="#16a34a" />
                      <span>KẾT QUẢ HÒA GIẢI THÀNH CÔNG</span>
                    </div>
                    <div>{activeDispute.settlementRecord}</div>
                    {activeDispute.settlementAmount && (
                      <div style={{ marginTop: '6px', fontWeight: 600 }}>
                        Số tiền thống nhất thanh toán / bồi thường: {activeDispute.settlementAmount.toLocaleString('vi-VN')} VNĐ
                      </div>
                    )}
                    {activeDispute.mediatorName && (
                      <div style={{ marginTop: '4px', fontSize: '12px', color: '#166534' }}>
                        Hòa giải viên chủ trì: <strong>{activeDispute.mediatorName} (Ban quản trị SmartRental)</strong>
                      </div>
                    )}
                  </div>
                )}

                {activeDispute.status === 'UNRESOLVED' && (
                  <div className="dispute-unresolved-result-box">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, marginBottom: '4px' }}>
                      <AlertTriangle size={16} color="#dc2626" />
                      <span>BIÊN BẢN HÒA GIẢI KHÔNG THÀNH</span>
                    </div>
                    <div>{activeDispute.settlementRecord}</div>
                    <div style={{ marginTop: '6px', fontSize: '12px', color: '#991b1b' }}>
                      Căn cứ Điều 11 của Hợp đồng, Ban quản trị hướng dẫn các bên bảo toàn tài liệu, chứng cứ để khởi kiện ra Tòa án nhân dân có thẩm quyền.
                    </div>
                  </div>
                )}
              </div>

              {/* Dòng thời gian đối chất, phản hồi & chứng cứ */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', margin: '20px 0 12px' }}>
                <MessageSquare size={17} color="#475569" />
                <h4 style={{ margin: 0, fontSize: '15px', color: '#0f172a' }}>Diễn biến trao đổi & Tài liệu chứng cứ</h4>
              </div>

              <div className="dispute-timeline">
                {activeDispute.messages.map((m) => (
                  <div
                    key={m.id}
                    className={`dispute-message-item ${
                      m.messageType === 'PROPOSAL'
                        ? 'proposal'
                        : m.messageType === 'MEDIATION_NOTE' || m.messageType === 'MEDIATION_MINUTES'
                        ? 'mediation'
                        : m.messageType === 'SYSTEM_LOG'
                        ? 'system'
                        : ''
                    }`}
                  >
                    <div className="dispute-msg-header">
                      <div className="dispute-msg-sender">
                        <span>{m.senderName}</span>
                        <span className="dispute-msg-role-tag">{m.senderRole}</span>
                        {m.messageType === 'PROPOSAL' && (
                          <span style={{ fontSize: '11px', background: '#bae6fd', color: '#0284c7', padding: '1px 6px', borderRadius: '4px', fontWeight: 600 }}>
                            Đề xuất phương án
                          </span>
                        )}
                        {(m.messageType === 'MEDIATION_NOTE' || m.messageType === 'MEDIATION_MINUTES') && (
                          <span style={{ fontSize: '11px', background: '#f3e8ff', color: '#7e22ce', padding: '1px 6px', borderRadius: '4px', fontWeight: 600 }}>
                            Hòa giải viên BQT
                          </span>
                        )}
                      </div>
                      <span style={{ fontSize: '11.5px', color: '#64748b' }}>
                        {new Date(m.createdAt).toLocaleString('vi-VN')}
                      </span>
                    </div>

                    <div className="dispute-msg-content">{m.content}</div>

                    {m.proposedAmount && (
                      <div className="dispute-proposal-highlight">
                        <DollarSign size={15} />
                        <span>Đề xuất số tiền: <strong>{m.proposedAmount.toLocaleString('vi-VN')} VNĐ</strong></span>
                      </div>
                    )}

                    {/* Attachments of this message */}
                    {m.attachments && m.attachments.length > 0 && (
                      <div className="dispute-attachments-grid">
                        {m.attachments.map((att) => isPrivateImage(att.externalUrl || '') ? (
                          <UploadedImage key={att.id} src={att.externalUrl!} alt="Ảnh minh chứng" style={{ maxWidth: '100%', width: 240, maxHeight: 240, objectFit: 'contain' }} />
                        ) : (
                          <a
                            key={att.id}
                            href={att.downloadUrl || att.externalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="dispute-attachment-chip"
                          >
                            <Download size={13} />
                            <span>{att.fileName}</span>
                            {att.fileSize > 0 && (
                              <small style={{ color: '#64748b' }}>({Math.round(att.fileSize / 1024)} KB)</small>
                            )}
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Action Area for responding or mediation */}
              {activeDispute.status !== 'RESOLVED' && activeDispute.status !== 'CANCELLED' && (
                <div className="dispute-actions-card">
                  <h4>Gửi phản hồi / Đề xuất thương lượng mới</h4>

                  <form onSubmit={handleSendMessage}>
                    <div style={{ display: 'flex', gap: '16px', marginBottom: '10px' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', cursor: 'pointer' }}>
                        <input
                          type="radio"
                          name="msgType"
                          value="STATEMENT"
                          checked={responseMsgType === 'STATEMENT'}
                          onChange={() => setResponseMsgType('STATEMENT')}
                        />
                        Ý kiến đối chất / Trình bày chứng cứ
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', cursor: 'pointer' }}>
                        <input
                          type="radio"
                          name="msgType"
                          value="PROPOSAL"
                          checked={responseMsgType === 'PROPOSAL'}
                          onChange={() => setResponseMsgType('PROPOSAL')}
                        />
                        Đề xuất phương án hòa giải / bồi thường cụ thể
                      </label>
                    </div>

                    {responseMsgType === 'PROPOSAL' && (
                      <div className="dispute-form-group">
                        <label>Số tiền đề xuất bồi thường / thanh toán (VNĐ)</label>
                        <input
                          type="number"
                          min="0"
                          step="10000"
                          value={proposedAmount}
                          onChange={(e) => setProposedAmount(e.target.value)}
                          placeholder="Nhập số tiền đề xuất (nếu có)"
                          disabled={submitting || uploadingNewImage || uploadingResponseImage}
                        />
                      </div>
                    )}

                    <div className="dispute-form-group">
                      <label>Nội dung phản hồi *</label>
                      <textarea
                        required
                        rows={3}
                        value={responseContent}
                        onChange={(e) => setResponseContent(e.target.value)}
                        placeholder="Nhập lập luận, đối chất, hoặc hướng giải quyết cụ thể…"
                        disabled={submitting || uploadingNewImage || uploadingResponseImage}
                      />
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                      <div className="dispute-form-group">
                        <label>Đính kèm tài liệu hoặc video mới</label>
                        <input
                          type="file"
                          accept="video/*,.pdf,.doc,.docx"
                          onChange={(e) => setResponseFile(e.target.files?.[0] || null)}
                          disabled={submitting || uploadingNewImage || uploadingResponseImage}
                        />
                      </div>
                      <ImageUploader label="Ảnh minh chứng" purpose="EVIDENCE" contractId={c.id}
                        value={responseExternalUrl ? [responseExternalUrl] : []} onChange={urls => setResponseExternalUrl(urls[0] || '')}
                        disabled={submitting} onBusyChange={setUploadingResponseImage} />
                    </div>

                    <div className="dispute-action-btns-row">
                      <button type="submit" className="dispute-btn-primary" disabled={submitting || uploadingNewImage || uploadingResponseImage}>
                        {submitting ? <Loader2 size={15} className="spin-animation" /> : <Send size={15} />}
                        Gửi nội dung đối chất
                      </button>

                      {activeDispute.status !== 'MEDIATION_REQUESTED' && activeDispute.status !== 'IN_MEDIATION' && (
                        <button
                          type="button"
                          className="dispute-btn-warning"
                          onClick={() => setShowMediationReq(true)}
                          disabled={submitting || uploadingNewImage || uploadingResponseImage}
                        >
                          <HelpCircle size={15} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                          Yêu cầu BQT hỗ trợ hòa giải
                        </button>
                      )}

                      {isAdmin && (
                        <button
                          type="button"
                          className="dispute-btn-primary"
                          style={{ background: '#7e22ce', borderColor: '#7e22ce' }}
                          onClick={() => setShowAdminMediate(true)}
                          disabled={submitting || uploadingNewImage || uploadingResponseImage}
                        >
                          <ShieldAlert size={15} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                          Quản trị viên hòa giải
                        </button>
                      )}

                      {user?.id === activeDispute.creatorId && (
                        <button
                          type="button"
                          className="dispute-btn-secondary"
                          style={{ color: '#dc2626' }}
                          onClick={() => setShowCancelReq(true)}
                          disabled={submitting || uploadingNewImage || uploadingResponseImage}
                        >
                          Rút đơn khiếu nại
                        </button>
                      )}
                    </div>
                  </form>
                </div>
              )}
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '40px 20px', color: '#64748b' }}>
              Chưa có hồ sơ tranh chấp nào cho hợp đồng này.
            </div>
          )}
        </div>

        {/* Modal Yêu cầu BQT hòa giải */}
        {showMediationReq && (
          <div className="dispute-modal-overlay" style={{ zIndex: 1100 }}>
            <div className="dispute-modal-container" style={{ maxWidth: '500px' }} onClick={(e) => e.stopPropagation()}>
              <div className="dispute-modal-header" style={{ background: '#0369a1' }}>
                <h3 style={{ fontSize: '15px' }}>Yêu cầu Ban Quản Trị Hỗ Trợ Hòa Giải</h3>
                <button className="dispute-close-btn" onClick={() => setShowMediationReq(false)}><X size={18} /></button>
              </div>
              <div style={{ padding: '20px' }}>
                <p style={{ fontSize: '13px', color: '#334155', marginTop: 0 }}>
                  Ban quản trị SmartRental sẽ xem xét toàn bộ lịch sử hợp đồng, hóa đơn thanh toán VNPAY và chứng từ hai bên để tham gia làm trung gian hòa giải.
                </p>
                <div className="dispute-form-group">
                  <label>Lý do đề nghị BQT hỗ trợ:</label>
                  <textarea
                    rows={3}
                    value={mediationReason}
                    onChange={(e) => setMediationReason(e.target.value)}
                    placeholder="Ví dụ: Hai bên đã thương lượng 3 lần nhưng không thống nhất được khoản tiền bồi thường…"
                  />
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '14px' }}>
                  <button className="dispute-btn-secondary" onClick={() => setShowMediationReq(false)}>Hủy</button>
                  <button className="dispute-btn-warning" onClick={handleRequestMediation} disabled={submitting || uploadingNewImage || uploadingResponseImage}>
                    {submitting ? 'Đang gửi…' : 'Xác nhận yêu cầu'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Modal Rút đơn */}
        {showCancelReq && (
          <div className="dispute-modal-overlay" style={{ zIndex: 1100 }}>
            <div className="dispute-modal-container" style={{ maxWidth: '480px' }} onClick={(e) => e.stopPropagation()}>
              <div className="dispute-modal-header" style={{ background: '#b91c1c' }}>
                <h3 style={{ fontSize: '15px' }}>Rút Yêu Cầu Tranh Chấp</h3>
                <button className="dispute-close-btn" onClick={() => setShowCancelReq(false)}><X size={18} /></button>
              </div>
              <div style={{ padding: '20px' }}>
                <p style={{ fontSize: '13px', color: '#334155', marginTop: 0 }}>
                  Bạn có chắc chắn muốn rút hồ sơ tranh chấp này? Sau khi rút, hồ sơ sẽ được lưu trữ với trạng thái Đã rút yêu cầu.
                </p>
                <div className="dispute-form-group">
                  <label>Lý do rút đơn (tùy chọn):</label>
                  <input
                    type="text"
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="Ví dụ: Hai bên đã tự thỏa thuận thành công…"
                  />
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '14px' }}>
                  <button className="dispute-btn-secondary" onClick={() => setShowCancelReq(false)}>Hủy</button>
                  <button className="dispute-btn-danger" onClick={handleCancelDispute} disabled={submitting || uploadingNewImage || uploadingResponseImage}>
                    {submitting ? 'Đang xử lý…' : 'Xác nhận rút đơn'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Modal Quản trị viên Hòa giải */}
        {showAdminMediate && (
          <div className="dispute-modal-overlay" style={{ zIndex: 1100 }}>
            <div className="dispute-modal-container" style={{ maxWidth: '600px' }} onClick={(e) => e.stopPropagation()}>
              <div className="dispute-modal-header" style={{ background: '#6b21a8' }}>
                <h3 style={{ fontSize: '15px' }}>Biên Bản Hòa Giải Ban Quản Trị</h3>
                <button className="dispute-close-btn" onClick={() => setShowAdminMediate(false)}><X size={18} /></button>
              </div>
              <div style={{ padding: '20px' }}>
                <div className="dispute-form-group">
                  <label>Trạng thái kết luận:</label>
                  <select
                    value={adminStatus}
                    onChange={(e) => setAdminStatus(e.target.value as DisputeStatus)}
                  >
                    <option value="IN_MEDIATION">Đang chủ trì hòa giải (Gửi chỉ dẫn / yêu cầu tài liệu)</option>
                    <option value="RESOLVED">Hòa giải thành công (Lập biên bản thỏa thuận)</option>
                    <option value="UNRESOLVED">Hòa giải không thành (Lập biên bản hướng dẫn Tòa án)</option>
                  </select>
                </div>

                {adminStatus === 'RESOLVED' && (
                  <>
                    <div className="dispute-form-group">
                      <label>Phương án kết luận:</label>
                      <select
                        value={adminResolutionType}
                        onChange={(e) => setAdminResolutionType(e.target.value as DisputeResolutionType)}
                      >
                        <option value="MEDIATED_SUCCESS">Hòa giải thành công qua SmartRental</option>
                        <option value="MUTUAL_AGREEMENT">Hai bên tự thỏa thuận thành công</option>
                        <option value="DISMISSED">Bác bỏ khiếu nại (Không đủ căn cứ)</option>
                      </select>
                    </div>
                    <div className="dispute-form-group">
                      <label>Số tiền thống nhất thanh toán / bồi thường (VNĐ):</label>
                      <input
                        type="number"
                        min="0"
                        step="10000"
                        value={adminSettlementAmount}
                        onChange={(e) => setAdminSettlementAmount(e.target.value)}
                        placeholder="Số tiền thống nhất xử lý (nếu có)"
                      />
                    </div>
                    <div className="dispute-form-group">
                      <label>Nội dung thỏa thuận thực hiện:</label>
                      <input
                        type="text"
                        value={adminAgreement}
                        onChange={(e) => setAdminAgreement(e.target.value)}
                        placeholder="Ví dụ: Chủ nhà hoàn 2 triệu trong 24h qua chuyển khoản"
                      />
                    </div>
                  </>
                )}

                <div className="dispute-form-group">
                  <label>Nội dung Biên bản / Ý kiến phân giải của BQT *</label>
                  <textarea
                    rows={4}
                    required
                    value={adminNote}
                    onChange={(e) => setAdminNote(e.target.value)}
                    placeholder="Ghi nhận căn cứ pháp lý, kết quả phân giải và hướng dẫn hai bên…"
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '14px' }}>
                  <button className="dispute-btn-secondary" onClick={() => setShowAdminMediate(false)}>Đóng</button>
                  <button
                    className="dispute-btn-primary"
                    style={{ background: '#7e22ce', borderColor: '#7e22ce' }}
                    onClick={handleAdminMediate}
                    disabled={submitting || !adminNote.trim()}
                  >
                    {submitting ? 'Đang lưu…' : 'Lưu biên bản hòa giải'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
