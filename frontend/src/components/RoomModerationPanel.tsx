import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useRemote } from '../hooks/useRemote';
import { api } from '../services/api';
import { adminService } from '../services/adminService';
import { labels, date, message } from '../services/adminFormat';
import type { RoomModeration } from '../types/moderation';
import type { RoomStatus } from '../types/room';
import './RoomModeration.css';
import FraudEvidenceReport from './FraudEvidenceReport';
import { getFraudPresentation } from '../utils/fraudEvidence';

function historyAssessment(item: RoomModeration['history'][number]) {
  if (item.aiStatus !== 'CHECKED' || !item.assessment) return 'Chưa có kết quả';
  const { title, points, outdated } = getFraudPresentation(item.assessment);
  return [title, points !== null && `${points}/100`, outdated && 'phiên bản cũ'].filter(Boolean).join(' · ');
}

export default function RoomModerationPanel({ roomId, admin = false, onDecision, onEdit, onResubmit, refreshKey = 0 }: {
  roomId: string; admin?: boolean; onDecision?: () => void; onEdit?: () => void; onResubmit?: () => void; refreshKey?: number;
}) {
  const [revision, setRevision] = useState(0);
  const { data, loading, error: loadError } = useRemote<RoomModeration>(`/rooms/${roomId}/moderation`, revision + refreshKey);
  const [reason, setReason] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function decide(status: RoomStatus) {
    if (!data || busy || reason.trim().length < 5) return;
    setBusy(true); setError('');
    try {
      await adminService.roomStatus(roomId, status, reason.trim(), data.version);
      setReason(''); setRevision(x => x + 1); onDecision?.();
    } catch (err) { setError(message(err)); } finally { setBusy(false); }
  }
  async function recheck() {
    if (!data || busy) return;
    setBusy(true); setError('');
    try { await api.post(`/rooms/${roomId}/moderation/recheck`, { version: data.version }); setRevision(x => x + 1); }
    catch (err) { setError(message(err)); } finally { setBusy(false); }
  }
  if (!admin) {
    const result = data?.publisherResult;
    return <section className={`moderation-panel publisher-result result-${data?.status.toLowerCase() || 'loading'}`} aria-label="Thông báo kiểm duyệt">
      {loading && <p role="status">Đang tải kết quả kiểm duyệt…</p>}
      {loadError && <p role="alert" className="moderation-error">{loadError} <button onClick={() => setRevision(x => x + 1)}>Thử lại</button></p>}
      {data && <>
        <span className="publisher-result-label">KẾT QUẢ TIN ĐĂNG</span>
        <h3>{result?.title || labels[data.status]}</h3>
        {result && <>
          <p>{result.message}</p>
          {result.updatedAt && <p className="publisher-result-date">Cập nhật: {date(result.updatedAt)}</p>}
          {result.reason && <div className="publisher-result-reason"><strong>{data.status === 'APPROVED' ? 'Ghi nhận của quản trị viên' : 'Nội dung cần lưu ý'}</strong><p>{result.reason}</p></div>}
          {!result.reason && data.status === 'REJECTED' && <p>Chưa có lý do chi tiết được lưu cho quyết định này.</p>}
          <p className="publisher-result-next"><strong>Bước tiếp theo</strong><br />{result.nextStep}</p>
          <div className="moderation-actions">
            {result.canEdit && onEdit && <button className={['REJECTED', 'HIDDEN'].includes(data.status) ? 'btn btn-primary' : 'btn'} onClick={onEdit}>Sửa tin và gửi duyệt lại</button>}
            {result.canResubmit && onResubmit && <button onClick={onResubmit}>Gửi kiểm duyệt lại</button>}
            {['APPROVED', 'RESERVED', 'RENTED'].includes(data.status) && <Link className="btn" to={`/rooms/${roomId}`}>Xem tin đăng</Link>}
            {['RESERVED', 'RENTED'].includes(data.status) && <Link className="btn" to="/contracts">Xem hợp đồng</Link>}
          </div>
        </>}
      </>}
    </section>;
  }
  return <section className="moderation-panel" aria-label="Kết quả kiểm duyệt">
    <h3>Kết quả kiểm duyệt</h3>
    {loading && <p role="status">Đang tải kết quả…</p>}
    {(loadError || error) && <p role="alert" className="moderation-error">{loadError || error} <button disabled={busy} onClick={() => { setError(''); setRevision(x => x + 1); }}>Tải lại kết quả</button></p>}
    {data && <>
      <p>Trạng thái tin: <strong>{labels[data.status]}</strong> · Phiên bản {data.version}</p>
      {data.aiStatus === 'CHECKED' && data.assessment ? <>
        <FraudEvidenceReport assessment={data.assessment} />
        {data.aiCheckedAt && <small>AI đánh giá lúc {date(data.aiCheckedAt)}.</small>}
      </> : <p className="moderation-ai">{data.aiStatus === 'UNAVAILABLE' ? 'AI tạm thời chưa đánh giá được tin này.' : 'Tin này chưa có đánh giá AI.'} Quản trị viên cần kiểm tra nội dung thủ công.</p>}
      {admin && !['RESERVED', 'RENTED'].includes(data.status) && <div className="moderation-controls">
        <button disabled={busy} onClick={() => void recheck()}>{busy ? 'Đang xử lý…' : 'Đánh giá lại bằng AI'}</button>
        <label>Lý do quyết định (bắt buộc, 5–2000 ký tự)
          <textarea rows={3} minLength={5} maxLength={2000} disabled={busy} value={reason} onChange={e => setReason(e.target.value)} placeholder="Ghi nhận nội dung đã xác minh hoặc điều cần chủ trọ sửa…" />
        </label>
        <p>Đối chiếu địa chỉ, ảnh, giá và thông tin chủ trọ trước khi quyết định. AI không tự duyệt hoặc từ chối tin.</p>
        <div className="moderation-actions">
          {data.status !== 'APPROVED' && <button className="btn btn-primary" disabled={busy || reason.trim().length < 5} onClick={() => void decide('APPROVED')}>Duyệt tin</button>}
          {data.status === 'PENDING' && <button disabled={busy || reason.trim().length < 5} onClick={() => void decide('REJECTED')}>Từ chối, yêu cầu sửa</button>}
          {['APPROVED', 'PENDING'].includes(data.status) && <button disabled={busy || reason.trim().length < 5} onClick={() => void decide('HIDDEN')}>Ẩn tin</button>}
        </div>
      </div>}
      <details className="moderation-internal-history"><summary>Nhật ký kiểm duyệt nội bộ</summary>
      {!data.history.length && <p>Chưa có lịch sử kiểm duyệt được lưu cho tin này.</p>}
      <ol className="moderation-history">{data.history.map(item => <li key={item.id}>
        <strong>{item.actorName}</strong> · {date(item.createdAt)} · Phiên bản {item.version}<br />
        {item.fromStatus ? `${labels[item.fromStatus]} → ` : ''}{labels[item.toStatus]}<p>{item.reason}</p>
        <small>AI tại thời điểm xử lý: {historyAssessment(item)}</small>
      </li>)}</ol></details>
    </>}
  </section>;
}
