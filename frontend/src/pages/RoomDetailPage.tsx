import { useAppDialog } from '../context/appDialogContext';
import { useState, useEffect } from "react";
import { ArrowLeft, Check, Eye, Heart, Maximize2, Phone, Mail, FileText, CheckCircle } from "lucide-react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { roomService } from "../services/roomService";
import { chatService } from "../services/chatService";
import { watchRoomList } from '../utils/roomLists';
import { favoriteService } from "../services/favoriteService";
import { useAuth } from "../context/AuthContext";
import { RentalRequestModal } from "../components/RentalRequestModal";
import ListingReport from "../components/ListingReport";
import DistrictTrend from "../components/DistrictTrend";
import PriceTrendWidget from "../components/PriceTrendWidget";
import RoomLocation from "../components/RoomLocation";
import type { RoomDetail } from "../types/room";
import type { Contract } from "../types/contract";

type RoomDetailProps = { assistantSlot: (node: HTMLDivElement | null) => void };

export default function RoomDetailPage({ assistantSlot }: RoomDetailProps) {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  return <RoomDetailContent key={id + ':' + (user?.id || 'guest')} assistantSlot={assistantSlot} />;
}

function RoomDetailContent({ assistantSlot }: RoomDetailProps) {
  const { confirmAction } = useAppDialog();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, isAuthenticated, isLoading: isAuthLoading } = useAuth();

  const [room, setRoom] = useState<RoomDetail | null>(null);
  const [viewNotice, setViewNotice] = useState('');
  const [startingChat, setStartingChat] = useState(false);
  const [chatError, setChatError] = useState('');

  const handleStartChat = async () => {
    if (!isAuthenticated) { navigate('/login'); return; }
    if (!id || startingChat) return;
    setStartingChat(true); setChatError('');
    try {
      const conversation = await chatService.start(id);
      navigate(`/chat?conversation=${conversation.id}`);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Không thể bắt đầu trò chuyện. Vui lòng thử lại.');
    } finally { setStartingChat(false); }
  };
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedImage, setSelectedImage] = useState<string>("");

  // Trạng thái yêu thích
  const [isFavorited, setIsFavorited] = useState<boolean>(false);
  const [favoriteError, setFavoriteError] = useState('');
  const [totalFavorites, setTotalFavorites] = useState<number>(0);
  const [isTogglingFav, setIsTogglingFav] = useState<boolean>(false);

  // Trạng thái modal đặt cọc / hợp đồng
  const [isRentalModalOpen, setIsRentalModalOpen] = useState<boolean>(false);
  const [createdContract, setCreatedContract] = useState<Contract | null>(null);

  useEffect(() => {
    if (!id || isAuthLoading) return;
    let active = true;

    roomService.getRoomDetail(id)
      .then((data) => {
        if (!active) return;
        setRoom(data);
        setError(null);
        if (data.images && data.images.length > 0) {
          const primary = data.images.find((img) => img.isPrimary) || data.images[0];
          setSelectedImage(primary.imageUrl);
        } else {
          setSelectedImage("https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=800&q=80");
        }
        // Ask the server for every opened listing. Only the server decides whether
        // this viewer counts, including previews and the per-listing time window.
        void roomService.recordView(id).then(result => {
          if (!active || result.roomId !== id) return;
          setRoom(current => current?.id === id ? { ...current, viewCount: result.viewCount } : current);
          setViewNotice(result.reason === 'RECENT_VIEW'
            ? 'Bạn đã xem tin này trong 30 phút gần đây; lượt xem không cộng lại.' : '');
        }).catch(err => {
          console.warn('Chưa ghi nhận được lượt xem:', err);
          if (active) setViewNotice('Chưa ghi nhận được lượt xem. Vui lòng tải lại trang để thử lại.');
        });
      })
      .catch((err) => {
        if (!active) return;
        console.error("Lỗi tải chi tiết phòng:", err);
        setError("Không tìm thấy thông tin phòng trọ hoặc tin đăng đã bị gỡ.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => { active = false; };
  }, [id, isAuthLoading, user?.id, user?.role]);

  const publicRoom = !!room && ['APPROVED', 'RESERVED', 'RENTED'].includes(room.status);
  useEffect(() => {
    if (!id || isAuthLoading || !publicRoom || error || isTogglingFav) return;
    return watchRoomList(
      () => favoriteService.checkFavoriteStatus(id),
      status => {
        setIsFavorited(status.isFavorited ?? status.favorited ?? false);
        setTotalFavorites(status.totalFavorites);
      },
      () => { /* Do not lose the last known state on a temporary network error. */ },
    );
  }, [id, isAuthLoading, publicRoom, error, isTogglingFav]);

  useEffect(() => {
    if (!id || room?.id !== id || isAuthLoading) return;
    let active = true;
    let busy = false;
    const refresh = async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const next = await roomService.getRoomDetail(id);
        if (!active) return;
        setRoom(next);
        setError(null);
        setSelectedImage(current => {
          if (next.images?.some(image => image.imageUrl === current)) return current;
          return (next.images?.find(image => image.isPrimary) ?? next.images?.[0])?.imageUrl
            || "https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=800&q=80";
        });
        if (next.status !== 'APPROVED' || next.myRentalRequest) setIsRentalModalOpen(false);
      } catch (err) {
        if (active && err && typeof err === 'object' && 'status' in err && [403, 404].includes(Number(err.status))) {
          setIsRentalModalOpen(false);
          setError("Tin đăng không còn được công khai.");
        }
      } finally { busy = false; }
    };
    const retryAt = room.myRentalRequest?.retryAt;
    const delay = retryAt ? Date.parse(retryAt) - Date.now() : 0;
    const retryTimer = delay > 0 ? window.setTimeout(refresh, delay + 100) : undefined;
    const timer = window.setInterval(refresh, 15000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false;
      clearInterval(timer);
      clearTimeout(retryTimer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [id, room?.id, room?.myRentalRequest?.retryAt, isAuthLoading, user?.id, createdContract?.id]);

  const handleToggleFavorite = async () => {
    if (!room) return;
    if (!isAuthenticated) {
      if (await confirmAction({
        title: 'Đăng nhập để lưu tin',
        message: 'Đăng nhập để lưu phòng trọ vào danh sách quan tâm.',
        confirmLabel: 'Đăng nhập',
      })) navigate("/login");
      return;
    }

    try {
      setFavoriteError('');
      setIsTogglingFav(true);
      const res = await favoriteService.toggleFavorite(room.id);
      const nextState = res.isFavorited !== undefined ? res.isFavorited : (res.favorited ?? !isFavorited);
      setIsFavorited(nextState);
      setTotalFavorites(res.totalFavorites);
    } catch (err) {
      setFavoriteError(err instanceof Error ? err.message : 'Chưa cập nhật được yêu thích. Vui lòng thử lại.');
    } finally {
      setIsTogglingFav(false);
    }
  };

  const handleOpenRentalModal = async () => {
    if (!isAuthenticated) {
      if (await confirmAction({
        title: 'Đăng nhập để gửi yêu cầu thuê',
        message: 'Đăng nhập để liên hệ với chủ phòng và gửi yêu cầu thuê.',
        confirmLabel: 'Đăng nhập',
      })) navigate("/login");
      return;
    }
    if (room?.status === 'APPROVED' && !room.myRentalRequest) setIsRentalModalOpen(true);
  };

  const handleRentalSuccess = (contract: Contract) => {
    setIsRentalModalOpen(false);
    setCreatedContract(contract);
    setRoom(current => current && ({
      ...current,
      myRentalRequest: { id: contract.id, status: contract.status, createdAt: contract.createdAt },
    }));
  };

  if (isLoading) {
    return (
      <main className="page room-detail-page">
        <div className="container" style={{ textAlign: 'center', padding: '100px 0' }}>
          <h2>Đang tải chi tiết phòng trọ...</h2>
        </div>
      </main>
    );
  }

  if (error || !room) {
    return (
      <main className="page room-detail-page">
        <div className="container empty-state" style={{ textAlign: 'center', padding: '100px 0' }}>
          <h2>{error || "Không tìm thấy phòng"}</h2>
          <p style={{ margin: '16px 0' }}>
            <Link to="/rooms" className="btn btn-primary">
              Quay lại danh sách phòng
            </Link>
          </p>
        </div>
      </main>
    );
  }

  const request = room.myRentalRequest;
  const isOwner = user?.id === room.landlord?.id;
  const isRented = room.status === "RENTED" || room.status === "RESERVED";

  return (
    <main className="page room-detail-page">
      <div className="container">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
          <Link to="/rooms" className="back-link" style={{ marginBottom: 0 }}>
            <ArrowLeft size={18} />
            Quay lại danh sách
          </Link>
          <div ref={assistantSlot} />
        </div>

        {/* Thông báo gửi yêu cầu thuê phòng thành công */}
        {createdContract && request?.id === createdContract.id && request.status === 'PENDING' && (
          <div
            style={{
              background: '#ecfdf5',
              border: '1px solid #a7f3d0',
              borderRadius: '12px',
              padding: '16px 20px',
              marginBottom: '20px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '16px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <CheckCircle size={24} color="#10b981" />
              <div>
                <strong style={{ color: '#065f46', fontSize: '15px' }}>
                  Gửi yêu cầu thuê phòng thành công! (Mã yêu cầu: {createdContract.contractCode || createdContract.contractNumber || createdContract.id?.slice(0, 8)})
                </strong>
                <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#047857' }}>
                  Chủ nhà sẽ nhận được thông báo để xét duyệt yêu cầu của bạn. Bạn có thể theo dõi tiến độ trong mục Quản lý hợp đồng.
                </p>
              </div>
            </div>
            <Link to="/contracts" className="btn btn-primary" style={{ whiteSpace: 'nowrap', padding: '8px 16px', fontSize: '13px' }}>
              Xem hợp đồng của tôi
            </Link>
          </div>
        )}

        {/* Khung ảnh chính */}
        <div className="detail-image" style={{ borderRadius: '12px', overflow: 'hidden', height: '420px', background: '#000', position: 'relative' }}>
          <img
            src={selectedImage}
            alt={room.title}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />

          {isRented && (
            <div
              style={{
                position: 'absolute',
                top: '16px',
                right: '16px',
                background: '#dc2626',
                color: '#fff',
                padding: '8px 16px',
                borderRadius: '8px',
                fontWeight: 700,
                fontSize: '14px',
                boxShadow: '0 4px 6px rgba(0,0,0,0.2)',
              }}
            >
              {room.status === "RESERVED" ? "ĐANG GIỮ CHỖ" : "ĐÃ CÓ NGƯỜI THUÊ"}
            </div>
          )}
        </div>

        {/* Gallery thumbnails nếu có nhiều hơn 1 ảnh */}
        {room.images && room.images.length > 1 && (
          <div className="room-gallery-thumbnails" style={{ display: 'flex', gap: '10px', marginTop: '12px', overflowX: 'auto', paddingBottom: '8px' }}>
            {room.images.map((img, index) => (
              <button
                key={img.id}
                type="button"
                onClick={() => setSelectedImage(img.imageUrl)}
                aria-label={`Xem ảnh phòng ${index + 1}`}
                aria-pressed={selectedImage === img.imageUrl}
                style={{
                  width: '80px',
                  height: '60px',
                  borderRadius: '6px',
                  overflow: 'hidden',
                  border: selectedImage === img.imageUrl ? '2px solid #167c5a' : '2px solid transparent',
                  padding: 0,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <img src={img.imageUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              </button>
            ))}
          </div>
        )}

        <div className="detail-layout" style={{ marginTop: '24px' }}>
          <div className="detail-main">
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '8px', flexWrap: 'wrap' }}>
              {isRented ? (
                <span className="status-badge status-terminated">
                  {room.status === "RESERVED" ? "● Đang giữ chỗ" : "● Đã cho thuê"}
                </span>
              ) : room.status === 'APPROVED' ? (
                <span className="verified-badge" style={{ background: '#dcfce7', color: '#166534', padding: '4px 10px', borderRadius: '12px', fontSize: '13px', fontWeight: 600 }}>
                  ✓ Tin đăng đã kiểm duyệt
                </span>
              ) : (
                <Link to={`/my-rooms?room=${room.id}`} className="status-badge">{{ PENDING: 'Chờ kiểm duyệt', REJECTED: 'Tin bị từ chối', HIDDEN: 'Tin đang ẩn', RESERVED: 'Đang giữ chỗ', RENTED: 'Đã cho thuê' }[room.status]} · Xem kết quả</Link>
              )}

              <span style={{ fontSize: '13px', color: '#738174', display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Eye size={16} /> {room.viewCount} lượt xem
              </span>
              {viewNotice && <small style={{ width: '100%', color: '#64748b' }}>{viewNotice}</small>}

              {publicRoom && totalFavorites > 0 && (
                <span style={{ fontSize: '13px', color: '#e11d48', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <Heart size={15} fill="#e11d48" /> {totalFavorites} người quan tâm
                </span>
              )}
            </div>

            <h1>{room.title}</h1>

            <p className="detail-price" style={{ fontSize: '28px', fontWeight: 700, color: '#167c5a' }}>
              {room.price ? room.price.toLocaleString("vi-VN") : 0} đ
              <span style={{ fontSize: '16px', color: '#738174', fontWeight: 400 }}> / tháng</span>
            </p>

            <div className="detail-meta">
              <RoomLocation room={room} variant="detail" />
              <span>
                <Maximize2 size={19} />
                {room.area} m²
              </span>
            </div>

            <hr style={{ border: 'none', borderTop: '1px solid #dde5dc', margin: '24px 0' }} />

            <h2>Mô tả phòng</h2>
            <p className="description" style={{ whiteSpace: 'pre-line', lineHeight: '1.7', color: '#334155' }}>
              {room.description || "Chủ nhà chưa cập nhật mô tả chi tiết cho phòng trọ này."}
            </p>

            <hr style={{ border: 'none', borderTop: '1px solid #dde5dc', margin: '24px 0' }} />

            <h2>Tiện ích có sẵn ({room.amenities ? room.amenities.length : 0})</h2>

            <div className="detail-amenities" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', marginTop: '16px' }}>
              {room.amenities && room.amenities.length > 0 ? (
                room.amenities.map((item) => (
                  <span key={item.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 12px', background: '#f5f7f4', borderRadius: '8px', border: '1px solid #dde5dc' }}>
                    <Check size={17} color="#167c5a" />
                    {item.name}
                  </span>
                ))
              ) : (
                <p style={{ color: '#738174' }}>Chưa có thông tin tiện ích đính kèm.</p>
              )}
            </div>
          </div>

          <aside className="contact-card">
            <p style={{ fontWeight: 600, color: '#738174', marginBottom: '12px' }}>Thông tin người cho thuê</p>

            <div className="owner" style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px' }}>
              <div className="avatar" style={{
                width: '48px',
                height: '48px',
                borderRadius: '50%',
                background: room.landlord?.avatarUrl ? `url(${room.landlord.avatarUrl}) center/cover` : '#167c5a',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 700,
              }}>
                {!room.landlord?.avatarUrl && (room.landlord?.fullName ? room.landlord.fullName[0].toUpperCase() : 'C')}
              </div>

              <div>
                <strong>{room.landlord?.fullName || "Chủ nhà SmartRental"}</strong>
                <div style={{ fontSize: '12px', color: '#738174' }}>
                  {room.landlord?.role === 'ADMIN' ? 'Ban quản trị' : 'Chủ nhà xác thực'}
                </div>
              </div>
            </div>

            {/* NÚT THUÊ PHÒNG / ĐẶT CỌC */}
            {!isOwner && (
              <button type="button" className="btn btn-primary btn-full" disabled={startingChat}
                style={{ marginBottom: '12px' }} onClick={() => void handleStartChat()}>
                {startingChat ? 'Đang mở trò chuyện...' : 'Nhắn tin cho chủ nhà'}
              </button>
            )}
            {chatError && <p role="alert" style={{ color: '#b91c1c' }}>{chatError}</p>}
            {isOwner ? (
              <div
                style={{
                  background: '#f1f5f9',
                  color: '#475569',
                  padding: '12px',
                  borderRadius: '8px',
                  fontSize: '13px',
                  textAlign: 'center',
                  marginBottom: '12px',
                  fontWeight: 500,
                }}
              >
                Bạn là chủ sở hữu của phòng trọ này
              </div>
            ) : !['APPROVED', 'RESERVED', 'RENTED'].includes(room.status) ? (
              <p>Tin chưa được công khai, chưa thể gửi yêu cầu thuê.</p>
            ) : request && (!request.retryAt || !isRented) ? (
              <div role="status" style={{ marginBottom: 16, padding: 14, borderRadius: 10, background: '#f0f6f2' }}>
                <strong>{request.retryAt ? 'Đã gửi yêu cầu trong 24 giờ qua'
                  : request.status === 'PENDING' ? 'Đã gửi yêu cầu · Chờ chủ nhà mở cọc'
                  : request.status === 'AWAITING_DEPOSIT' ? 'Chủ nhà đã mở thanh toán cọc'
                  : 'Bạn đã có hợp đồng cho phòng này'}</strong>
                {request.retryAt && <p style={{ marginBlock: 8 }}>Bạn có thể gửi lại từ{' '}
                  <time dateTime={request.retryAt}>{new Date(request.retryAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</time> (giờ Việt Nam).
                </p>}
                <Link to={`/contracts/${request.id}`} className="btn btn-outline btn-full" style={{ marginTop: 10 }}>
                  {request.status === 'AWAITING_DEPOSIT' ? 'Xem và thanh toán cọc' : 'Xem yêu cầu đã gửi'}
                </Link>
              </div>
            ) : isRented ? (
              <button
                type="button"
                className="btn btn-full"
                disabled
                style={{
                  background: '#f1f5f9',
                  color: '#94a3b8',
                  cursor: 'not-allowed',
                  marginBottom: '12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                }}
              >
                <FileText size={18} />
                {room.status === "RESERVED" ? "Phòng đang được giữ chỗ" : "Phòng đã có người thuê"}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-full"
                onClick={handleOpenRentalModal}
                style={{
                  marginBottom: '12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  background: '#167c5a',
                  fontWeight: 600,
                }}
              >
                <FileText size={18} />
                Gửi yêu cầu thuê phòng
              </button>
            )}

            {room.landlord?.phone && (
              <a
                href={`tel:${room.landlord.phone}`}
                className="btn btn-outline btn-full"
                style={{ textDecoration: 'none', marginBottom: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
              >
                <Phone size={18} />
                Gọi điện: {room.landlord.phone}
              </a>
            )}

            {room.landlord?.email && (
              <a
                href={`mailto:${room.landlord.email}`}
                className="btn btn-outline btn-full"
                style={{ textDecoration: 'none', marginBottom: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
              >
                <Mail size={18} />
                Gửi Email
              </a>
            )}

            {publicRoom && favoriteError && <p role="alert" className="inline-action-error">{favoriteError}</p>}
            {publicRoom && <button
              className="btn btn-outline btn-full"
              type="button"
              onClick={handleToggleFavorite}
              disabled={isTogglingFav}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                borderColor: isFavorited ? '#e11d48' : undefined,
                color: isFavorited ? '#e11d48' : undefined,
                background: isFavorited ? '#fff1f2' : undefined,
              }}
            >
              <Heart
                size={18}
                color={isFavorited ? '#e11d48' : 'currentColor'}
                fill={isFavorited ? '#e11d48' : 'none'}
              />
              {isFavorited ? "Đã quan tâm tin này" : "Lưu tin đăng"}
            </button>}
          </aside>
        </div>
        {isAuthenticated && !isOwner && ['APPROVED','RESERVED','RENTED'].includes(room.status) &&
          <ListingReport key={room.id} roomId={room.id} />}
        <PriceTrendWidget room={room} />
        <DistrictTrend key={room.district} district={room.district} />
      </div>

      {/* Modal gửi yêu cầu thuê phòng */}
      <RentalRequestModal
        room={room}
        isOpen={isRentalModalOpen && !request && room.status === 'APPROVED'}
        onBlocked={next => { setRoom(next); setIsRentalModalOpen(false); }}
        onClose={() => setIsRentalModalOpen(false)}
        onSuccess={handleRentalSuccess}
      />
    </main>
  );
}
