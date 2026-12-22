import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Empty, LoadState, Modal, Pager } from '../../components/AdminShared';
import { useRemote } from '../../hooks/useRemote';
import { useAppDialog } from '../../context/appDialogContext';
import { date, labels, message, money, rentalTime } from '../../services/adminFormat';
import RoomModerationPanel from '../../components/RoomModerationPanel';
import RoomEditForm from '../../components/RoomEditForm';
import { roomService } from '../../services/roomService';
import { api } from '../../services/api';
import type { PageResponse } from '../../services/roomService';
import type { RoomDetail, RoomSummary } from '../../types/room';

function RentalTime({ room, detailed = false }: { room: RoomSummary | RoomDetail; detailed?: boolean }) {
  if (room.status !== 'RENTED') return null;
  const period = room.rentalPeriod;
  if (!period) return <div className="admin-rental-time">Chưa có thông tin kỳ thuê</div>;
  const { duration, start, end } = rentalTime(period);
  return <div className="admin-rental-time">
    <strong>{duration}</strong>
    <span><time dateTime={period.startDate}>{start}</time> – <time dateTime={period.agreedEndDate ?? period.endDate}>{end}</time></span>
    {period.agreedEndDate && <span>Kết thúc sớm theo thỏa thuận</span>}
    {detailed && period.activatedAt && <span>Hợp đồng kích hoạt lúc <time dateTime={period.activatedAt}>{date(period.activatedAt)}</time> (giờ Việt Nam)</span>}
  </div>;
}

export default function AdminRooms() {
  const { confirmAction } = useAppDialog();
  const [page, setPage] = useState(0), [status, setStatus] = useState('PENDING'), [district, setDistrict] = useState('');
  const [districtInput, setDistrictInput] = useState(''), [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [success, setSuccess] = useState('');
  const [editMode, setEditMode] = useState(false);
  const [editing, setEditing] = useState<RoomDetail | null>(null);
  const { data, loading, error: loadError } = useRemote<PageResponse<RoomSummary>>(`/rooms/admin/all?${new URLSearchParams({ page: String(page), size: '10', ...(status ? { status } : {}), ...(district ? { district } : {}) })}`, revision);
  async function act(action: () => Promise<unknown>, text: string) {
    setBusy(true); setError(''); setSuccess('');
    try { await action(); setSuccess(text); setEditing(null); setRevision(x => x + 1); }
    catch (err) { setError(message(err)); } finally { setBusy(false); }
  }
  async function edit(id: string) {
    setBusy(true); setError(''); setEditMode(false);
    try { setEditing((await api.get<RoomDetail>(`/admin/rooms/${id}`)).data); } catch (err) { setError(message(err)); } finally { setBusy(false); }
  }
  return <>
    <div className="admin-page-title"><div><h1>Quản lý phòng cho thuê</h1><p>Kiểm duyệt và cập nhật tin đăng trong toàn hệ thống.</p></div></div>
    <form className="admin-filters" onSubmit={e => { e.preventDefault(); setDistrict(districtInput.trim()); setPage(0); }}>
      <label>Trạng thái<select value={status} onChange={e => { setStatus(e.target.value); setPage(0); }}><option value="">Tất cả trạng thái</option>{['PENDING','APPROVED','REJECTED','HIDDEN','RESERVED','RENTED'].map(s => <option key={s} value={s}>{labels[s]}</option>)}</select></label>
      <label>Quận / huyện<input value={districtInput} onChange={e => setDistrictInput(e.target.value)} placeholder="Nhập quận / huyện" /></label><button type="submit">Lọc tin đăng</button>
    </form>
    {error && !editing && <div className="admin-alert" role="alert">{error}</div>}{success && <p className="admin-success" role="status">{success}</p>}
    <LoadState loading={loading} error={loadError} retry={() => setRevision(x => x + 1)} />
    {data && <div className="admin-panel"><div className="admin-table-wrap"><table><thead><tr><th>Phòng cho thuê</th><th>Giá / diện tích</th><th>Trạng thái{data.content.some(room => room.status === 'RENTED') && ' / Thời gian thuê'}</th><th>Ngày đăng</th><th>Thao tác</th></tr></thead><tbody>
      {data.content.map(room => <tr key={room.id}><td><Link className="admin-title-link" to={`/rooms/${room.id}`}>{room.title}</Link><small>{room.address} · {room.district}</small></td><td><strong>{money(room.price)}</strong><small>{room.area} m² · {room.viewCount} lượt xem</small></td>
      <td><Badge value={room.status} /><RentalTime room={room} /></td>
      <td>{date(room.createdAt)}</td><td><div className="admin-row-actions">
        <button disabled={busy} onClick={() => void edit(room.id)}>Xem hồ sơ / kiểm duyệt</button>
        {!['RESERVED','RENTED'].includes(room.status) && <button className="admin-danger" disabled={busy} onClick={async () => {
          if (!await confirmAction({
            title: 'Xóa tin đăng?',
            message: `Tin “${room.title}” sẽ bị xóa nếu phòng chưa phát sinh hợp đồng.`,
            tone: 'danger',
            confirmLabel: 'Xóa tin đăng',
          })) return;
          await act(async () => {
            await roomService.deleteRoom(room.id);
            if (data.content.length === 1 && page > 0) setPage(page - 1);
          }, 'Đã xóa tin đăng.');
        }}>Xóa</button>}
      </div></td></tr>)}
    </tbody></table></div>{!data.content.length && <Empty />}<Pager data={data} change={setPage} /></div>}
    <p className="admin-note">Phòng đang giữ chỗ hoặc đã cho thuê được quản lý trạng thái thông qua hợp đồng.</p>
    {editing && <Modal title={editMode ? 'Chỉnh sửa và gửi duyệt lại' : 'Hồ sơ kiểm duyệt phòng'} close={() => { if (!busy) setEditing(null); }}>
      <h3>{editing.title}</h3>
      <RentalTime room={editing} detailed />
      <p>Chủ nhà: <strong>{editing.landlord.fullName}</strong> · {editing.landlord.email} · {editing.landlord.isIdentityVerified ? 'Đã xác minh danh tính' : 'Chưa xác minh danh tính'}</p>
      <p>{editing.address}, {editing.ward}, {editing.district}, {editing.city}</p>
      <p>{money(editing.price)} · {editing.area} m²</p>
      <div className="moderation-actions">{editing.images.map(image => <a key={image.id} href={image.imageUrl} target="_blank" rel="noreferrer"><img className="admin-room-image" src={image.imageUrl} alt="Ảnh phòng cần kiểm tra" /></a>)}</div>
      <p style={{ whiteSpace: 'pre-wrap' }}>{editing.description || 'Chưa có mô tả'}</p>
      <p>Tiện ích: {editing.amenities.map(a => a.name).join(', ') || 'Chưa cung cấp'}</p>
      {editMode ? <RoomEditForm key={editing.id} room={editing} onSaved={() => { setEditing(null); setSuccess('Đã lưu và đưa tin về hàng chờ duyệt.'); setRevision(x => x + 1); }} /> : <>
        {!['RESERVED', 'RENTED'].includes(editing.status) && <button onClick={() => setEditMode(true)}>Chỉnh sửa nội dung và gửi duyệt lại</button>}
        <RoomModerationPanel key={editing.id} roomId={editing.id} admin onDecision={() => { setEditing(null); setSuccess('Đã lưu quyết định và thông báo cho chủ trọ.'); setRevision(x => x + 1); }} />
      </>}
    </Modal>}
  </>;
}
