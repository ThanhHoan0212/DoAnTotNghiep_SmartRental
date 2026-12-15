import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Scale,
  MessageSquareWarning,
  ExternalLink,
  ShieldCheck,
  Eye,
  RefreshCw,
  FileText,
} from 'lucide-react';
import { Badge, Empty, LoadState, Modal, Pager } from '../../components/AdminShared';
import { useRemote } from '../../hooks/useRemote';
import { date, labels, message } from '../../services/adminFormat';
import { adminService } from '../../services/adminService';
import { contractDisputeService } from '../../services/contractDisputeService';
import type { Complaint, ComplaintStatus } from '../../services/adminService';
import type {
  DisputeSummary,
  DisputeDetail,
  DisputeStatus,
  DisputeResolutionType,
} from '../../types/dispute';
import type { PageResponse } from '../../services/roomService';
import { contractService } from '../../services/contractService';
import type { Contract } from '../../types/contract';
import ContractDocumentModal from '../../components/ContractDocumentModal';
import './AdminComplaints.css';

const disputeTypeLabels: Record<string, string> = {
  DEPOSIT: 'Tiền đặt cọc',
  RENT: 'Tiền thuê nhà',
  UTILITIES_SERVICES: 'Điện nước & dịch vụ',
  PROPERTY_DAMAGE: 'Hư hỏng tài sản',
  CONTRACT_BREACH: 'Vi phạm hợp đồng',
  COMMITMENT_VIOLATION: 'Không đúng cam kết',
  HANDOVER_RETURN: 'Bàn giao trả nhà',
  OTHER: 'Tranh chấp khác',
};

const disputeStatusBadges: Record<DisputeStatus, { label: string; color: string; bg: string }> = {
  OPEN: { label: 'Mới tạo · Chờ đối chất', color: '#64748b', bg: '#f1f5f9' },
  RESPONDED: { label: 'Đã có phản hồi', color: '#0284c7', bg: '#e0f2fe' },
  NEGOTIATING: { label: 'Đang tự thương lượng', color: '#d97706', bg: '#fef3c7' },
  MEDIATION_REQUESTED: { label: 'CẦN BQT HÒA GIẢI', color: '#dc2626', bg: '#fee2e2' },
  IN_MEDIATION: { label: 'BQT đang hòa giải', color: '#7c3aed', bg: '#ede9fe' },
  RESOLVED: { label: 'Hòa giải thành công', color: '#16a34a', bg: '#dcfce7' },
  UNRESOLVED: { label: 'Hòa giải không thành', color: '#b91c1c', bg: '#fee2e2' },
  CANCELLED: { label: 'Đã rút yêu cầu', color: '#475569', bg: '#f1f5f9' },
};

export default function AdminComplaints() {
  // Main Tab: 'mediation' (Yêu cầu BQT hòa giải) | 'general' (Phản ánh & khiếu nại chung)
  const [activeTab, setActiveTab] = useState<'mediation' | 'general'>('mediation');

  // --- STATE FOR BQT MEDIATION TAB ---
  const [disputePage, setDisputePage] = useState(0);
  const [disputeFilter, setDisputeFilter] = useState<DisputeStatus | ''>('MEDIATION_REQUESTED');
  const [disputeRevision, setDisputeRevision] = useState(0);
  const disputeKey = JSON.stringify([disputePage, disputeFilter, disputeRevision]);
  const [disputeResult, setDisputeResult] = useState<{
    key: string; data?: PageResponse<DisputeSummary>; error?: string;
  }>();
  const disputesLoading = activeTab === 'mediation' && disputeResult?.key !== disputeKey;
  const disputesData = disputesLoading ? null : disputeResult?.data;
  const disputesError = disputesLoading ? '' : disputeResult?.error;
  const loadDisputes = () => setDisputeRevision(value => value + 1);

  // Selected dispute for admin mediation modal
  const [selectedDispute, setSelectedDispute] = useState<DisputeSummary | null>(null);
  const [disputeDetail, setDisputeDetail] = useState<DisputeDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Form hòa giải BQT
  const [adminStatus, setAdminStatus] = useState<DisputeStatus>('IN_MEDIATION');
  const [adminResolutionType, setAdminResolutionType] = useState<DisputeResolutionType>('MEDIATED_SUCCESS');
  const [adminNote, setAdminNote] = useState('');
  const [adminAgreement, setAdminAgreement] = useState('');
  const [adminSettlementAmount, setAdminSettlementAmount] = useState('');
  const [mediationSubmitting, setMediationSubmitting] = useState(false);
  const [mediationSuccess, setMediationSuccess] = useState('');
  const [mediationError, setMediationError] = useState('');

  // Modal xem biên bản hòa giải
  const [showDocumentModal, setShowDocumentModal] = useState(false);
  const [contractForDoc, setContractForDoc] = useState<Contract | null>(null);

  // --- STATE FOR GENERAL SUPPORT COMPLAINTS TAB ---
  const [compPage, setCompPage] = useState(0);
  const [compFilter, setCompFilter] = useState('');
  const [compRevision, setCompRevision] = useState(0);
  const [selectedComp, setSelectedComp] = useState<Complaint | null>(null);
  const [compResponse, setCompResponse] = useState('');
  const [compStatus, setCompStatus] = useState<ComplaintStatus>('IN_PROGRESS');
  const [compBusy, setCompBusy] = useState(false);
  const [compError, setCompError] = useState('');
  const [compSuccess, setCompSuccess] = useState('');

  const { data: compData, loading: compLoading, error: compLoadError } = useRemote<PageResponse<Complaint>>(
    `/admin/complaints?${new URLSearchParams({
      page: String(compPage),
      size: '10',
      ...(compFilter ? { status: compFilter } : {}),
    })}`,
    compRevision
  );

  useEffect(() => {
    if (activeTab !== 'mediation') return;
    let active = true;
    contractDisputeService.getAllDisputesAdmin(disputePage, 10, disputeFilter || undefined)
      .then(data => { if (active) setDisputeResult({ key: disputeKey, data }); })
      .catch((err: unknown) => {
        if (active) setDisputeResult({ key: disputeKey,
          error: err instanceof Error ? err.message : 'Không thể tải danh sách hòa giải tranh chấp.' });
      });
    return () => { active = false; };
  }, [activeTab, disputePage, disputeFilter, disputeKey]);

  // Open Mediation Modal
  const handleOpenMediation = async (item: DisputeSummary) => {
    setSelectedDispute(item);
    setDetailLoading(true);
    setMediationError('');
    setMediationSuccess('');
    setAdminNote('');
    setAdminAgreement('');
    setAdminSettlementAmount(item.claimAmount ? String(item.claimAmount) : '');
    setAdminStatus(item.status === 'MEDIATION_REQUESTED' ? 'IN_MEDIATION' : item.status);
    setAdminResolutionType('MEDIATED_SUCCESS');

    try {
      const [detail, contract] = await Promise.all([
        contractDisputeService.getDisputeDetail(item.contractId, item.id),
        contractService.getContractDetail(item.contractId).catch(() => null),
      ]);
      setDisputeDetail(detail);
      setContractForDoc(contract);
      if (detail.settlementRecord) setAdminNote(detail.settlementRecord);
      if (detail.settlementAgreement) setAdminAgreement(detail.settlementAgreement);
      if (detail.settlementAmount) setAdminSettlementAmount(String(detail.settlementAmount));
      if (detail.resolutionType) setAdminResolutionType(detail.resolutionType);
    } catch (err: unknown) {
      setMediationError(err instanceof Error ? err.message : 'Không thể tải chi tiết vụ tranh chấp.');
    } finally {
      setDetailLoading(false);
    }
  };

  // Submit Admin Mediation
  const handleSubmitMediation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDispute) return;
    if (!adminNote.trim()) {
      setMediationError('Vui lòng nhập biên bản / nội dung ý kiến hòa giải của Ban quản trị.');
      return;
    }

    setMediationSubmitting(true);
    setMediationError('');
    setMediationSuccess('');

    try {
      const parsedAmount = adminSettlementAmount ? parseFloat(adminSettlementAmount) : undefined;
      await contractDisputeService.adminMediate(selectedDispute.contractId, selectedDispute.id, {
        status: adminStatus,
        resolutionType: adminStatus === 'RESOLVED' ? adminResolutionType : undefined,
        noteOrMinutes: adminNote.trim(),
        settlementAgreement: adminStatus === 'RESOLVED' ? adminAgreement.trim() || undefined : undefined,
        settlementAmount: adminStatus === 'RESOLVED' ? parsedAmount : undefined,
      });

      setMediationSuccess('Đã cập nhật kết quả hòa giải và ban hành tới các bên liên quan!');
      setTimeout(() => {
        setSelectedDispute(null);
        void loadDisputes();
      }, 1200);
    } catch (err: unknown) {
      setMediationError(err instanceof Error ? err.message : 'Không thể lưu kết quả hòa giải.');
    } finally {
      setMediationSubmitting(false);
    }
  };

  return (
    <>
      <div className="admin-page-title">
        <div>
          <h1>Trung tâm xử lý khiếu nại & hòa giải BQT</h1>
          <p>
            Tiếp nhận hồ sơ tranh chấp hợp đồng cần Ban quản trị hòa giải và các phản ánh hỗ trợ người dùng.
          </p>
        </div>
      </div>

      {/* Tabs navigation */}
      <div className="admin-subtabs" style={{ display: 'flex', gap: '12px', marginBottom: '20px' }}>
        <button
          type="button"
          className={`btn-subtab ${activeTab === 'mediation' ? 'active' : ''}`}
          onClick={() => setActiveTab('mediation')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 18px',
            borderRadius: '10px',
            border: '1px solid #cbd5e1',
            background: activeTab === 'mediation' ? '#167c5a' : '#ffffff',
            color: activeTab === 'mediation' ? '#ffffff' : '#334155',
            fontWeight: 700,
            cursor: 'pointer',
            fontSize: '14px',
          }}
        >
          <Scale size={18} />
          Yêu cầu BQT hòa giải hợp đồng
          <span
            style={{
              padding: '2px 8px',
              borderRadius: '12px',
              fontSize: '11px',
              background: activeTab === 'mediation' ? 'rgba(255,255,255,0.25)' : '#fee2e2',
              color: activeTab === 'mediation' ? '#ffffff' : '#dc2626',
              fontWeight: 800,
            }}
          >
            Ưu tiên
          </span>
        </button>

        <button
          type="button"
          className={`btn-subtab ${activeTab === 'general' ? 'active' : ''}`}
          onClick={() => setActiveTab('general')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 18px',
            borderRadius: '10px',
            border: '1px solid #cbd5e1',
            background: activeTab === 'general' ? '#167c5a' : '#ffffff',
            color: activeTab === 'general' ? '#ffffff' : '#334155',
            fontWeight: 700,
            cursor: 'pointer',
            fontSize: '14px',
          }}
        >
          <MessageSquareWarning size={18} />
          Phản ánh & khiếu nại chung
        </button>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: YÊU CẦU BQT HÒA GIẢI HỢP ĐỒNG                                       */}
      {/* ========================================================================= */}
      {activeTab === 'mediation' && (
        <>
          <div className="admin-filters" style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
            <label style={{ fontWeight: 600, color: '#334155' }}>
              Lọc trạng thái:
              <select
                value={disputeFilter}
                onChange={(e) => {
                  setDisputeFilter(e.target.value as DisputeStatus | '');
                  setDisputePage(0);
                }}
                style={{ marginLeft: '8px', padding: '6px 12px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
              >
                <option value="MEDIATION_REQUESTED">🔴 CẦN BQT HÒA GIẢI (Mới gửi)</option>
                <option value="IN_MEDIATION">🟣 BQT đang chủ trì hòa giải</option>
                <option value="RESOLVED">🟢 Đã hòa giải thành công</option>
                <option value="UNRESOLVED">⚫ Hòa giải không thành</option>
                <option value="">-- Tất cả hồ sơ tranh chấp --</option>
              </select>
            </label>

            <button
              type="button"
              onClick={() => void loadDisputes()}
              className="btn btn-outline"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '6px 12px',
                borderRadius: '8px',
                border: '1px solid #cbd5e1',
                background: '#fff',
                cursor: 'pointer',
                fontSize: '13px',
                fontWeight: 600,
              }}
            >
              <RefreshCw size={14} className={disputesLoading ? 'spin-icon' : ''} /> Làm mới
            </button>
          </div>

          <LoadState loading={disputesLoading} error={disputesError || ''} retry={() => void loadDisputes()} />

          {disputesData && (
            <div className="admin-panel" style={{ marginTop: '16px' }}>
              <div className="admin-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Mã hồ sơ & Tiêu đề</th>
                      <th>Loại tranh chấp</th>
                      <th>Hợp đồng & Phòng</th>
                      <th>Bên gửi yêu cầu</th>
                      <th>Bên đối chất</th>
                      <th>Số tiền tranh chấp</th>
                      <th>Trạng thái</th>
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {disputesData.content.map((item) => {
                      const badge = disputeStatusBadges[item.status] || {
                        label: item.status,
                        color: '#475569',
                        bg: '#f1f5f9',
                      };
                      return (
                        <tr key={item.id}>
                          <td>
                            <strong style={{ fontFamily: 'monospace', color: '#0f172a' }}>{item.disputeCode}</strong>
                            <div style={{ fontWeight: 600, fontSize: '13px', marginTop: '2px' }}>{item.title}</div>
                            <small style={{ color: '#64748b' }}>Ngày tạo: {date(item.createdAt)}</small>
                          </td>
                          <td>
                            <span style={{ fontSize: '12px', fontWeight: 600, color: '#0284c7' }}>
                              {disputeTypeLabels[item.disputeType] || item.disputeType}
                            </span>
                          </td>
                          <td>
                            {item.contractId && (
                              <Link
                                className="admin-title-link"
                                to={`/contracts/${item.contractId}?tab=disputes`}
                                target="_blank"
                                rel="noreferrer"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}
                              >
                                {item.contractCode || item.contractId.slice(0, 8)} <ExternalLink size={12} />
                              </Link>
                            )}
                            <div style={{ fontSize: '12px', color: '#64748b' }}>{item.roomTitle}</div>
                          </td>
                          <td>
                            <strong>{item.creatorName}</strong>
                            <div style={{ fontSize: '11px', color: '#64748b' }}>{item.creatorRole}</div>
                          </td>
                          <td>
                            <strong>{item.respondentName}</strong>
                            <div style={{ fontSize: '11px', color: '#64748b' }}>{item.respondentRole}</div>
                          </td>
                          <td>
                            {item.claimAmount ? (
                              <strong style={{ color: '#ea580c' }}>
                                {item.claimAmount.toLocaleString('vi-VN')} đ
                              </strong>
                            ) : (
                              <span style={{ color: '#94a3b8' }}>—</span>
                            )}
                          </td>
                          <td>
                            <span
                              style={{
                                display: 'inline-block',
                                padding: '4px 10px',
                                borderRadius: '12px',
                                fontSize: '12px',
                                fontWeight: 700,
                                color: badge.color,
                                background: badge.bg,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {badge.label}
                            </span>
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                onClick={() => handleOpenMediation(item)}
                                style={{
                                  background: item.status === 'MEDIATION_REQUESTED' ? '#dc2626' : '#167c5a',
                                  color: '#fff',
                                  border: 'none',
                                  padding: '6px 12px',
                                  borderRadius: '6px',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  fontSize: '12px',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                }}
                              >
                                <Scale size={13} />
                                {item.status === 'MEDIATION_REQUESTED' ? 'Chủ trì hòa giải' : 'Cập nhật hòa giải'}
                              </button>

                              <Link
                                to={`/contracts/${item.contractId}?tab=disputes`}
                                style={{
                                  background: '#fff',
                                  color: '#334155',
                                  border: '1px solid #cbd5e1',
                                  padding: '6px 10px',
                                  borderRadius: '6px',
                                  fontWeight: 600,
                                  textDecoration: 'none',
                                  fontSize: '12px',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                }}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <Eye size={13} /> Xem HĐ
                              </Link>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {!disputesData.content.length && (
                <Empty>Không có hồ sơ hòa giải tranh chấp nào ở trạng thái này.</Empty>
              )}
              <Pager data={disputesData} change={setDisputePage} />
            </div>
          )}

          {/* Modal Admin chủ trì hòa giải */}
          {selectedDispute && (
            <Modal
              title={`Hòa giải tranh chấp hợp đồng: ${selectedDispute.disputeCode}`}
              close={() => {
                if (!mediationSubmitting) setSelectedDispute(null);
              }}
            >
              <div style={{ maxHeight: '78vh', overflowY: 'auto', paddingRight: '4px' }}>
                <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '10px', border: '1px solid #e2e8f0', marginBottom: '18px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px' }}>
                    <div>
                      <h3 style={{ margin: '0 0 6px', fontSize: '18px', color: '#0f172a' }}>{selectedDispute.title}</h3>
                      <div style={{ fontSize: '13px', color: '#64748b' }}>
                        Loại tranh chấp: <strong>{disputeTypeLabels[selectedDispute.disputeType] || selectedDispute.disputeType}</strong> · Hợp đồng:{' '}
                        <strong>{selectedDispute.contractCode}</strong> · Phòng: <strong>{selectedDispute.roomTitle}</strong>
                      </div>
                    </div>
                    {selectedDispute.claimAmount && (
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '12px', color: '#64748b' }}>Số tiền tranh chấp:</div>
                        <div style={{ fontSize: '18px', fontWeight: 800, color: '#dc2626' }}>
                          {selectedDispute.claimAmount.toLocaleString('vi-VN')} đ
                        </div>
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginTop: '14px', paddingTop: '12px', borderTop: '1px solid #e2e8f0' }}>
                    <div>
                      <span style={{ color: '#64748b', fontSize: '12px' }}>Bên yêu cầu (Bên gửi khiếu nại):</span>
                      <div style={{ fontWeight: 600 }}>{selectedDispute.creatorName} ({selectedDispute.creatorRole})</div>
                    </div>
                    <div>
                      <span style={{ color: '#64748b', fontSize: '12px' }}>Bên đối chất (Bên bị khiếu nại):</span>
                      <div style={{ fontWeight: 600 }}>{selectedDispute.respondentName} ({selectedDispute.respondentRole})</div>
                    </div>
                  </div>
                </div>

                {detailLoading && (
                  <div style={{ textAlign: 'center', padding: '20px', color: '#64748b' }}>
                    <RefreshCw size={24} className="spin-icon" /> Đang tải lịch sử đối chất giữa hai bên...
                  </div>
                )}

                {disputeDetail && (
                  <div style={{ marginBottom: '20px' }}>
                    <h4 style={{ margin: '0 0 10px', fontSize: '15px', color: '#0f172a' }}>
                      Nội dung khiếu nại ban đầu:
                    </h4>
                    <p style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px', fontSize: '14px', lineHeight: '1.5', margin: '0 0 16px' }}>
                      {disputeDetail.description}
                    </p>

                    {/* Timeline tin nhắn trao đổi giữa 2 bên */}
                    {disputeDetail.messages && disputeDetail.messages.length > 0 && (
                      <div style={{ marginBottom: '16px' }}>
                        <h4 style={{ margin: '0 0 10px', fontSize: '15px', color: '#0f172a' }}>
                          Lịch sử thương lượng & đối chất ({disputeDetail.messages.length} lượt trao đổi):
                        </h4>
                        <div style={{ maxHeight: '200px', overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '10px', background: '#fafafa' }}>
                          {disputeDetail.messages.map((m) => (
                            <div
                              key={m.id}
                              style={{
                                marginBottom: '10px',
                                padding: '8px 12px',
                                borderRadius: '8px',
                                background: m.senderRole === 'ADMIN' ? '#f0fdf4' : '#ffffff',
                                border: '1px solid #e2e8f0',
                                fontSize: '13px',
                              }}
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                                <strong style={{ color: m.senderRole === 'ADMIN' ? '#16a34a' : '#0f172a' }}>
                                  {m.senderName} ({m.senderRole}):
                                </strong>
                                <small style={{ color: '#94a3b8' }}>{date(m.createdAt)}</small>
                              </div>
                              <div style={{ whiteSpace: 'pre-line' }}>{m.content}</div>
                              {m.proposedAmount && (
                                <div style={{ color: '#0284c7', fontWeight: 600, marginTop: '4px' }}>
                                  Đề xuất tài chính: {m.proposedAmount.toLocaleString('vi-VN')} đ
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Form Ban Quản Trị hòa giải */}
                <form className="admin-form" onSubmit={handleSubmitMediation}>
                  <h4 style={{ margin: '0 0 12px', fontSize: '15px', color: '#167c5a', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <ShieldCheck size={18} /> Ban hành kết luận hòa giải của Ban quản trị:
                  </h4>

                  <label>
                    Trạng thái giải quyết
                    <select
                      value={adminStatus}
                      onChange={(e) => setAdminStatus(e.target.value as DisputeStatus)}
                      style={{ fontWeight: 600 }}
                    >
                      <option value="IN_MEDIATION">Tiếp nhận hồ sơ & BQT bắt đầu chủ trì hòa giải</option>
                      <option value="RESOLVED">Hòa giải thành công - Lập biên bản thỏa thuận các bên</option>
                      <option value="UNRESOLVED">Hòa giải không thành - Lập biên bản hướng dẫn Tòa án</option>
                    </select>
                  </label>

                  {adminStatus === 'RESOLVED' && (
                    <>
                      <label>
                        Phương thức đạt thỏa thuận
                        <select
                          value={adminResolutionType}
                          onChange={(e) => setAdminResolutionType(e.target.value as DisputeResolutionType)}
                        >
                          <option value="MEDIATED_SUCCESS">Hòa giải thành công qua trung gian BQT</option>
                          <option value="MUTUAL_AGREEMENT">Hai bên tự nguyện đạt thỏa thuận sau hòa giải</option>
                          <option value="COMPENSATION_AGREED">Thống nhất phương án đền bù thiệt hại</option>
                        </select>
                      </label>

                      <label>
                        Số tiền thống nhất thanh toán / bồi thường (VNĐ nếu có)
                        <input
                          type="number"
                          placeholder="Ví dụ: 2500000"
                          value={adminSettlementAmount}
                          onChange={(e) => setAdminSettlementAmount(e.target.value)}
                        />
                      </label>

                      <label>
                        Thỏa thuận cam kết thực hiện của hai bên
                        <textarea
                          rows={2}
                          placeholder="Ví dụ: Chủ nhà hoàn trả 2.500.000đ cọc cho người thuê trong 24h; người thuê bàn giao đủ 2 chìa khóa phòng."
                          value={adminAgreement}
                          onChange={(e) => setAdminAgreement(e.target.value)}
                        />
                      </label>
                    </>
                  )}

                  <label>
                    Nội dung ý kiến / Biên bản hòa giải của Ban quản trị (Bắt buộc)
                    <textarea
                      required
                      maxLength={5000}
                      rows={5}
                      value={adminNote}
                      onChange={(e) => setAdminNote(e.target.value)}
                      placeholder="Căn cứ hợp đồng và bằng chứng hai bên cung cấp, Ban quản trị đưa ra kết luận và giải pháp hòa giải như sau…"
                    />
                  </label>

                  {mediationError && <div className="admin-alert" role="alert">{mediationError}</div>}
                  {mediationSuccess && <div className="admin-success" role="status">{mediationSuccess}</div>}

                  <div style={{ display: 'flex', gap: '10px', marginTop: '16px' }}>
                    <button
                      type="submit"
                      disabled={mediationSubmitting}
                      className="admin-primary"
                      style={{ background: '#167c5a', flex: 1 }}
                    >
                      {mediationSubmitting ? 'Đang lưu kết quả…' : 'Lưu và ban hành kết quả hòa giải'}
                    </button>
                    {(selectedDispute.status === 'RESOLVED' || selectedDispute.status === 'UNRESOLVED') && (
                      <button
                        type="button"
                        className="btn btn-outline"
                        style={{ border: '1px solid #cbd5e1', padding: '8px 14px', borderRadius: '8px', fontWeight: 600, cursor: 'pointer' }}
                        onClick={() => setShowDocumentModal(true)}
                      >
                        <FileText size={15} style={{ marginRight: '4px', verticalAlign: 'middle' }} />
                        Xuất biên bản PDF
                      </button>
                    )}
                  </div>
                </form>
              </div>
            </Modal>
          )}

          {/* Modal xem / in biên bản hòa giải chuẩn pháp lý */}
          {showDocumentModal && disputeDetail && contractForDoc && (
            <ContractDocumentModal
              contract={contractForDoc}
              docType="DISPUTE_RESOLUTION"
              disputeData={disputeDetail}
              onClose={() => setShowDocumentModal(false)}
            />
          )}
        </>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: PHẢN ÁNH & KHIẾU NẠI CHUNG (support_complaints)                    */}
      {/* ========================================================================= */}
      {activeTab === 'general' && (
        <>
          <div className="admin-filters">
            <label>
              Trạng thái
              <select
                value={compFilter}
                onChange={(e) => {
                  setCompFilter(e.target.value);
                  setCompPage(0);
                }}
              >
                <option value="">Tất cả khiếu nại</option>
                {['OPEN', 'IN_PROGRESS', 'RESOLVED', 'REJECTED'].map((s) => (
                  <option key={s} value={s}>
                    {labels[s]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {compSuccess && (
            <p className="admin-success" role="status">
              {compSuccess}
            </p>
          )}

          <LoadState loading={compLoading} error={compLoadError} retry={() => setCompRevision((x) => x + 1)} />

          {compData && (
            <div className="admin-panel">
              <div className="admin-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Khiếu nại</th>
                      <th>Người gửi</th>
                      <th>Trạng thái</th>
                      <th>Tiếp nhận</th>
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {compData.content.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <strong>{item.subject}</strong>
                          <small>{labels[item.category]}</small>
                          <small>{item.roomId ? <Link className="admin-title-link" to={`/rooms/${item.roomId}`}>{item.roomTitle || 'Xem tin bị báo cáo'}</Link> : item.roomTitle}</small>
                          {item.contractCode && <small>Hợp đồng: {item.contractCode}</small>}
                        </td>
                        <td>
                          {item.reporterName}
                          <small>{item.reporterEmail}</small>
                        </td>
                        <td>
                          <Badge value={item.status} />
                        </td>
                        <td>{date(item.createdAt)}</td>
                        <td>
                          <button
                            onClick={() => {
                              setSelectedComp(item);
                              setCompResponse(item.response || '');
                              setCompStatus(item.status === 'OPEN' ? 'IN_PROGRESS' : item.status);
                              setCompError('');
                            }}
                          >
                            Xem và phản hồi
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!compData.content.length && <Empty>Chưa có khiếu nại trong trạng thái này.</Empty>}
              <Pager data={compData} change={setCompPage} />
            </div>
          )}

          {selectedComp && (
            <Modal
              title="Chi tiết khiếu nại"
              close={() => {
                if (!compBusy) setSelectedComp(null);
              }}
            >
              <h3>{selectedComp.subject}</h3>
              <p>
                {selectedComp.reporterName} · {selectedComp.reporterEmail}
              </p>
              <Badge value={selectedComp.category} />
              {selectedComp.contractId && (
                <p>
                  <Link className="admin-title-link" to={`/contracts/${selectedComp.contractId}`}>
                    Hợp đồng: {selectedComp.contractCode || selectedComp.contractId.slice(0, 8)}
                  </Link>
                </p>
              )}
              {selectedComp.roomId && (
                <p>
                  <Link className="admin-title-link" to={`/rooms/${selectedComp.roomId}`}>
                    Xem phòng: {selectedComp.roomTitle}
                  </Link>
                </p>
              )}
              <p className="admin-prose">{selectedComp.description}</p>
              <small>
                Gửi lúc {date(selectedComp.createdAt)} · Cập nhật {date(selectedComp.updatedAt)}
              </small>
              {selectedComp.handledBy && <p>Người xử lý gần nhất: {selectedComp.handledBy}</p>}
              <form
                className="admin-form"
                onSubmit={async (e) => {
                  e.preventDefault();
                  setCompBusy(true);
                  setCompError('');
                  try {
                    await adminService.handleComplaint(selectedComp, compStatus, compResponse);
                    setSelectedComp(null);
                    setCompRevision((x) => x + 1);
                    setCompSuccess(
                      'Đã gửi phản hồi. Người dùng xem kết quả trong phần hỗ trợ của hợp đồng tương ứng.'
                    );
                  } catch (err) {
                    setCompError(message(err));
                  } finally {
                    setCompBusy(false);
                  }
                }}
              >
                <label>
                  Kết quả xử lý
                  <select
                    value={compStatus}
                    onChange={(e) => setCompStatus(e.target.value as ComplaintStatus)}
                  >
                    {['IN_PROGRESS', 'RESOLVED', 'REJECTED'].map((s) => (
                      <option value={s} key={s}>
                        {labels[s]}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Phản hồi cho người gửi
                  <textarea
                    required
                    maxLength={5000}
                    rows={5}
                    value={compResponse}
                    onChange={(e) => setCompResponse(e.target.value)}
                    placeholder="Nêu rõ kết quả kiểm tra và hướng xử lý…"
                  />
                </label>
                {compError && <div className="admin-alert" role="alert">{compError}</div>}
                <button disabled={compBusy} className="admin-primary">
                  {compBusy ? 'Đang gửi…' : 'Lưu phản hồi'}
                </button>
              </form>
            </Modal>
          )}
        </>
      )}
    </>
  );
}
