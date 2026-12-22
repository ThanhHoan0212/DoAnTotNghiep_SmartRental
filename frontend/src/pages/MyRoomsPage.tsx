import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowDownUp, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, CircleAlert,
  ClipboardCheck, Eye, EyeOff, FileText, HousePlus, ImageOff, LayoutGrid, List,
  MapPin, Maximize, Pencil, Plus, RefreshCw, Search, SearchX, Send, X,
} from 'lucide-react';
import { Modal } from '../components/AdminShared';
import RoomModerationPanel from '../components/RoomModerationPanel';
import RoomEditForm from '../components/RoomEditForm';
import { useAuth } from '../hooks/useAuth';
import { useAppDialog } from '../context/appDialogContext';
import { money, message } from '../services/adminFormat';
import { roomService } from '../services/roomService';
import type { RoomDetail, RoomSummary } from '../types/room';
import { formatRoomAddress } from '../utils/roomLocation';
import { loadMyRooms, roomLabels, selectMyRooms, type MyRoomFilter, type MyRoomOrder } from '../utils/myRooms';
import './MyRoomsPage.css';

const filters = { ALL: 'Tất cả', ...roomLabels };
const statuses = Object.keys(filters) as MyRoomFilter[];
const orders = { recent: 'Mới nhất', views: 'Nhiều lượt xem', low: 'Giá thấp đến cao', high: 'Giá cao đến thấp' };
const pageSize = 12;
const date = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' });
type Action = 'edit' | 'hide' | 'submit';

function Listing({ room, busy, act, review }: {
  room: RoomSummary;
  busy: boolean;
  act: (action: Action) => void;
  review: () => void;
}) {
  const [failedImage, setFailedImage] = useState<string>();
  const locked = room.status === 'RESERVED' || room.status === 'RENTED';
  const hideable = room.status === 'APPROVED' || room.status === 'PENDING';
  const address = formatRoomAddress(room);
  const detail = `/rooms/${room.id}`;
  const posted = Date.parse(room.createdAt);

  return <article className="listing" aria-label={room.title}>
    <div className="listing-media">
      <Link to={detail} aria-label={`Xem tin ${room.title}`} tabIndex={-1}>
        {room.primaryImageUrl && room.primaryImageUrl !== failedImage
          ? <img src={room.primaryImageUrl} alt="" loading="lazy" decoding="async"
              onError={() => setFailedImage(room.primaryImageUrl)} />
          : <span className="listing-placeholder"><ImageOff size={28} />{room.primaryImageUrl ? 'Không tải được ảnh' : 'Chưa có ảnh'}</span>}
      </Link>
      <span className={`listing-status listing-status--${room.status}`}>{roomLabels[room.status]}</span>
      <div className="listing-meta">
        {Number.isFinite(posted) && <time dateTime={room.createdAt}><CalendarDays />{date.format(posted)}</time>}
        <span aria-label={`${room.viewCount.toLocaleString('vi-VN')} lượt xem`}>
          <Eye />{room.viewCount.toLocaleString('vi-VN')}<span className="listing-view-label">lượt xem</span>
        </span>
      </div>
    </div>
    <div className="listing-body">
      <h2><Link to={detail} title={room.title}>{room.title}</Link></h2>
      <p className="listing-address" title={address}><MapPin /><span>{address || 'Chưa cập nhật địa chỉ'}</span></p>
      <div className="listing-rent">
        <span><strong>{money(room.price)}</strong> / tháng</span>
        <span className="listing-area"><Maximize />{room.area.toLocaleString('vi-VN')} m²</span>
      </div>
    </div>
    <div className="listing-actions">
      <button onClick={review} disabled={busy}><ClipboardCheck />Kết quả duyệt</button>
      {locked ? <Link to="/contracts"><FileText />Hợp đồng</Link> : <>
        <button disabled={busy} onClick={() => act('edit')} title="Sửa tin và gửi duyệt lại"><Pencil />Sửa tin</button>
        {hideable
          ? <button disabled={busy} onClick={() => act('hide')}><EyeOff />Ẩn tin</button>
          : <button disabled={busy} onClick={() => act('submit')} title="Gửi kiểm duyệt lại"><Send />Gửi lại</button>}
      </>}
    </div>
  </article>;
}

type MyRoomsProps = { assistantSlot: (node: HTMLDivElement | null) => void };

export default function MyRoomsPage({ assistantSlot }: MyRoomsProps) {
  const { user } = useAuth();
  return user ? <MyRooms key={user.id} assistantSlot={assistantSlot} canCreate={user.role === 'LANDLORD'} /> : null;
}

function MyRooms({ assistantSlot, canCreate }: MyRoomsProps & { canCreate: boolean }) {
  const { confirmAction } = useAppDialog();
  const [params, setParams] = useSearchParams();
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ rooms?: RoomSummary[]; error?: string; revision: number }>({ revision: -1 });
  const [editing, setEditing] = useState<RoomDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const toolbar = useRef<HTMLDivElement>(null);
  const selected = params.get('room');
  const query = params.get('q') || '';
  const filter = statuses.find(key => key === params.get('status')) ?? 'ALL';
  const sort = params.get('sort') ?? '';
  const order: MyRoomOrder = Object.hasOwn(orders, sort) ? sort as MyRoomOrder : 'recent';
  const list = params.get('view') === 'list';
  const loading = result.revision !== revision;
  const refresh = () => setRevision(x => x + 1);

  useEffect(() => {
    const controller = new AbortController();
    loadMyRooms(roomService.getMyRooms, controller.signal).then(rooms => {
      if (!controller.signal.aborted) setResult({ rooms, revision });
    }).catch(err => {
      if (!controller.signal.aborted) setResult(previous => ({ ...previous, error: message(err), revision }));
    });
    return () => controller.abort();
  }, [revision]);

  useEffect(() => {
    let timer: number | undefined;
    const onFocus = () => {
      if (document.hidden) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, 120);
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, []);

  useEffect(() => {
    if (!notice || notice.error) return;
    const timer = window.setTimeout(() => setNotice(undefined), 4200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const { counts, matches } = useMemo(
    () => selectMyRooms(result.rooms ?? [], query, filter, order),
    [result.rooms, query, filter, order],
  );
  const pages = Math.ceil(matches.length / pageSize);
  const page = Math.max(1, Math.min(Number.parseInt(params.get('page') || '', 10) || 1, pages));
  const visible = matches.slice((page - 1) * pageSize, page * pageSize);
  const totalViews = result.rooms?.reduce((sum, room) => sum + room.viewCount, 0);

  function change(values: Record<string, string>) {
    // A second control can change before React Router renders the preceding navigation.
    const next = new URLSearchParams(window.location.search);
    if ('q' in values || 'status' in values || 'sort' in values) next.delete('page');
    for (const [key, value] of Object.entries(values)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  }

  function goTo(n: number) {
    change({ page: String(n) });
    toolbar.current?.scrollIntoView({ block: 'start' });
    toolbar.current?.focus({ preventScroll: true });
  }

  function success(text: string) {
    setNotice({ text });
    refresh();
  }

  async function act(id: string, action: Action) {
    if (busy) return;
    const hide = action === 'hide';
    if (hide && !await confirmAction({
      title: 'Ẩn tin đăng này?',
      message: 'Tin sẽ ngừng hiển thị và cần được duyệt lại khi đăng trở lại.',
      detail: { label: 'Tin đăng', value: result.rooms?.find(room => room.id === id)?.title || '' },
      confirmLabel: 'Ẩn tin', cancelLabel: 'Quay lại',
    })) return;
    setBusy(true);
    setNotice(undefined);
    try {
      if (action === 'edit') setEditing(await roomService.getRoomDetail(id));
      else {
        await roomService.updateRoom(id, { status: hide ? 'HIDDEN' : 'PENDING' });
        success(hide ? 'Đã ẩn tin đăng.' : 'Đã gửi tin để kiểm duyệt lại.');
      }
    } catch (err) {
      setNotice({ text: message(err), error: true });
    } finally {
      setBusy(false);
    }
  }

  const post = canCreate && <Link className="btn btn-primary" to="/post-room"><Plus size={19} />Đăng phòng mới</Link>;
  const empty = result.rooms?.length === 0;
  return <main className="container my-rooms">
    <header className="listings-header">
      <div>
        <h1>Tin đăng của tôi</h1>
        <p>{result.rooms
          ? <>{result.rooms.length.toLocaleString('vi-VN')} tin đăng <span>·</span> {totalViews?.toLocaleString('vi-VN')} lượt xem</>
          : 'Quản lý tin đăng và theo dõi kết quả duyệt'}</p>
      </div>
      <div className="listings-tools">
        <div className="listings-assistant" ref={assistantSlot} />
        <button className="btn btn-outline" onClick={refresh} disabled={loading} aria-label="Làm mới số liệu" title="Làm mới số liệu">
          <RefreshCw size={17} className={loading ? 'listings-spin' : ''} /><span>Làm mới</span>
        </button>
        {post}
      </div>
    </header>

    {!empty && <>
      <div className="listings-tabs" role="group" aria-label="Lọc theo trạng thái">
        {statuses.map(status => <button key={status} aria-pressed={filter === status}
          onClick={() => change({ status: status === 'ALL' ? '' : status })}>
          {filters[status]} <span>{result.rooms ? counts[status] ?? 0 : '–'}</span>
        </button>)}
      </div>
      <div className="listings-toolbar" ref={toolbar} tabIndex={-1}>
        <div className="listings-search">
          <Search size={19} />
          <input type="text" aria-label="Tìm tin đăng" placeholder="Tìm tiêu đề, địa chỉ..." value={query}
            onChange={event => change({ q: event.target.value })} />
          {query && <button aria-label="Xóa từ khóa" onClick={() => change({ q: '' })}><X size={17} /></button>}
        </div>
        <div className="listings-select listings-mobile-status">
          <select aria-label="Trạng thái tin" value={filter} onChange={e => change({ status: e.target.value })}>
            {statuses.map(status => <option key={status} value={status}>{filters[status]} ({counts[status] ?? 0})</option>)}
          </select>
          <ChevronDown size={16} />
        </div>
        <div className="listings-select listings-sort">
          <ArrowDownUp size={16} />
          <select aria-label="Sắp xếp tin" value={order} onChange={e => change({ sort: e.target.value })}>
            {Object.entries(orders).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
          <ChevronDown size={16} />
        </div>
        <div className="listings-layout" role="group" aria-label="Cách hiển thị">
          <button aria-label="Dạng lưới" title="Dạng lưới" aria-pressed={!list} onClick={() => change({ view: '' })}><LayoutGrid size={19} /></button>
          <button aria-label="Dạng danh sách" title="Dạng danh sách" aria-pressed={list} onClick={() => change({ view: 'list' })}><List size={21} /></button>
        </div>
      </div>
    </>}

    {result.error && !loading && <div role="alert" className="listings-error">
      <CircleAlert size={18} />{result.error}<button onClick={refresh}>Thử lại</button>
    </div>}
    {notice && <div className={`listings-notice${notice.error ? ' is-error' : ''}`} role={notice.error ? 'alert' : 'status'}>
      {notice.error ? <CircleAlert size={18} /> : <Check size={18} />}{notice.text}
      <button onClick={() => setNotice(undefined)} aria-label="Đóng thông báo"><X size={17} /></button>
    </div>}
    {loading && !result.rooms && <div className="page-loading" role="status"><span className="page-loading-indicator" /> Đang tải tin đăng…</div>}
    {result.rooms && <section className={`listings-results${list ? ' is-list' : ''}`} aria-label="Danh sách tin đăng" aria-busy={loading}>
      {!visible.length && <div className="listings-empty">
        {empty ? <><HousePlus /><h2>Chưa có tin đăng</h2>{canCreate && <p>Tạo tin đầu tiên để người thuê tìm thấy phòng của bạn.</p>}{post}</>
          : <><SearchX /><h2>Không có tin phù hợp</h2><p>Thử từ khóa khác hoặc xem tất cả tin đăng.</p>
            <button className="btn btn-outline" onClick={() => change({ status: '', q: '' })}>Xóa bộ lọc</button></>}
      </div>}
      {visible.map(room => <Listing key={room.id} room={room} busy={busy || loading}
        act={action => void act(room.id, action)} review={() => change({ room: room.id })} />)}
    </section>}
    {pages > 1 && <nav className="listings-pager" aria-label="Phân trang tin đăng">
      <button aria-label="Trang trước" disabled={page <= 1} onClick={() => goTo(page - 1)}><ChevronLeft size={19} /></button>
      <span aria-live="polite">Trang {page} / {pages}</span>
      <button aria-label="Trang sau" disabled={page >= pages} onClick={() => goTo(page + 1)}><ChevronRight size={19} /></button>
    </nav>}

    {selected && <Modal title="Kết quả kiểm duyệt" close={() => change({ room: '' })}>
      <RoomModerationPanel key={selected} roomId={selected} refreshKey={revision}
        onEdit={() => { change({ room: '' }); void act(selected, 'edit'); }}
        onResubmit={() => { change({ room: '' }); void act(selected, 'submit'); }} />
    </Modal>}
    {editing && <Modal title="Sửa tin và gửi kiểm duyệt" close={() => setEditing(null)}>
      <RoomEditForm key={editing.id} room={editing} onSaved={() => { setEditing(null); success('Đã lưu thay đổi và gửi tin để kiểm duyệt.'); }} />
    </Modal>}
  </main>;
}
