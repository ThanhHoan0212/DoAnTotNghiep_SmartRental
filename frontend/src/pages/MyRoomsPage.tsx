import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useRemote } from '../hooks/useRemote';
import { Empty, LoadState, Modal, Pager } from '../components/AdminShared';
import RoomModerationPanel from '../components/RoomModerationPanel';
import RoomEditForm from '../components/RoomEditForm';
import { labels, money, message } from '../services/adminFormat';
import { roomService } from '../services/roomService';
import type { PageResponse } from '../services/roomService';
import type { RoomSummary, RoomDetail } from '../types/room';

export default function MyRoomsPage() {
  const [params, setParams] = useSearchParams();
  const [page, setPage] = useState(0), [status, setStatus] = useState(''), [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState<RoomDetail | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const { data, loading, error: loadError } = useRemote<PageResponse<RoomSummary>>(`/rooms/my-rooms?${new URLSearchParams({ page: String(page), size: '10', ...(status ? { status } : {}) })}`, revision);
  useEffect(() => {
    let timer: number | undefined;
    const refresh = () => {
      if (document.visibilityState === 'hidden') return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setRevision(x => x + 1), 100);
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => { window.clearTimeout(timer); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, []);
  async function act(id: string, action: 'edit' | 'hide' | 'submit') {
    if (busy) return; setBusy(true); setError('');
    try {
      if (action === 'edit') setEditing(await roomService.getRoomDetail(id));
      else { await roomService.updateRoom(id, { status: action === 'hide' ? 'HIDDEN' : 'PENDING' }); setRevision(x => x + 1); }
    } catch (err) { setError(message(err)); } finally { setBusy(false); }
  }
  const selected = params.get('room');
  return <main className="my-rooms">
    <header><div><h1>Tin đăng của tôi</h1><p>Theo dõi kết quả duyệt, sửa tin và gửi duyệt lại.</p></div><div className="moderation-actions"><button disabled={loading} onClick={() => setRevision(x => x + 1)}>Làm mới số liệu</button><Link className="btn btn-primary" to="/post-room">Đăng phòng mới</Link></div></header>
    <label>Lọc trạng thái <select value={status} onChange={e => { setStatus(e.target.value); setPage(0); }}><option value="">Tất cả</option>{['PENDING', 'APPROVED', 'REJECTED', 'HIDDEN', 'RESERVED', 'RENTED'].map(s => <option key={s} value={s}>{labels[s]}</option>)}</select></label>
    <LoadState loading={loading} error={loadError} retry={() => setRevision(x => x + 1)} />
    {error && <p role="alert" className="moderation-error">{error}</p>}
    {data && <>{!data.content.length && <Empty>Chưa có tin đăng phù hợp.</Empty>}{data.content.map(room => <article className="my-room-card" key={room.id}>
      <h2><Link to={`/rooms/${room.id}`}>{room.title}</Link></h2><p>{room.address} · {room.district}</p>
      <p>{money(room.price)} · {room.area} m² · <strong>{labels[room.status]}</strong> · {room.viewCount.toLocaleString('vi-VN')} lượt xem</p>
      <div className="my-room-actions"><button onClick={() => setParams({ room: room.id })}>Kết quả kiểm duyệt</button>
        {!['RESERVED', 'RENTED'].includes(room.status) && <button disabled={busy} onClick={() => void act(room.id, 'edit')}>Sửa và gửi duyệt lại</button>}
        {['APPROVED', 'PENDING'].includes(room.status) && <button disabled={busy} onClick={() => void act(room.id, 'hide')}>Ẩn tin</button>}
        {['HIDDEN', 'REJECTED'].includes(room.status) && <button disabled={busy} onClick={() => void act(room.id, 'submit')}>Gửi duyệt lại</button>}
      </div>
    </article>)}<Pager data={data} change={setPage} /></>}
    {selected && <Modal title="Kết quả kiểm duyệt tin của bạn" close={() => setParams({})}><RoomModerationPanel key={selected} roomId={selected} refreshKey={revision}
      onEdit={() => { setParams({}); void act(selected, 'edit'); }}
      onResubmit={() => { setParams({}); void act(selected, 'submit'); }} /></Modal>}
    {editing && <Modal title="Sửa tin và gửi kiểm duyệt" close={() => setEditing(null)}><RoomEditForm key={editing.id} room={editing} onSaved={() => { setEditing(null); setRevision(x => x + 1); }} /></Modal>}
  </main>;
}
