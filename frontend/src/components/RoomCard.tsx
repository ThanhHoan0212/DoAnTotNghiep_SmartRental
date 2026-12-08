import { useState } from "react";
import { Heart, Maximize2 } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { favoriteService } from "../services/favoriteService";
import type { RoomDetail, RoomSummary } from "../types/room";
import RoomLocation from "./RoomLocation";

interface RoomCardProps {
  room: RoomSummary | RoomDetail;
  initialFavorited?: boolean;
  onFavoriteToggle?: (roomId: string, isFavorited: boolean) => void;
}

export default function RoomCard({ room, initialFavorited = false, onFavoriteToggle }: RoomCardProps) {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [favoriteState, setFavoriteState] = useState({ source: initialFavorited, value: initialFavorited });
  if (favoriteState.source !== initialFavorited) {
    setFavoriteState({ source: initialFavorited, value: Boolean(initialFavorited) });
  }
  const isFavorited = favoriteState.value;
  const setIsFavorited = (value: boolean) => setFavoriteState({ source: initialFavorited, value });
  const [isToggling, setIsToggling] = useState<boolean>(false);
  const [favoriteError, setFavoriteError] = useState('');

  const imageUrl =
    (room as RoomSummary).primaryImageUrl ||
    ((room as RoomDetail).images && (room as RoomDetail).images.length > 0
      ? (room as RoomDetail).images.find((img) => img.isPrimary)?.imageUrl || (room as RoomDetail).images[0].imageUrl
      : "https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=800&q=80");

  const handleFavoriteClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (!isAuthenticated) {
      navigate('/login', { state: { from: { pathname: `/rooms/${room.id}` } } });
      return;
    }

    if (isToggling) return;

    // Optimistic UI update
    const previousState = isFavorited;
    const nextState = !previousState;
    setIsFavorited(nextState);
    setIsToggling(true);
    setFavoriteError('');

    try {
      const res = await favoriteService.toggleFavorite(room.id);
      // Hỗ trợ cả 2 định dạng Jackson: isFavorited và favorited
      const newStatus =
        res.isFavorited !== undefined
          ? res.isFavorited
          : res.favorited !== undefined
          ? res.favorited
          : nextState;
      setIsFavorited(Boolean(newStatus));
      if (onFavoriteToggle) {
        onFavoriteToggle(room.id, Boolean(newStatus));
      }
    } catch (error) {
      console.error("Lỗi khi cập nhật yêu thích:", error);
      setIsFavorited(previousState);
      setFavoriteError(error instanceof Error ? error.message : 'Chưa lưu được tin. Vui lòng thử lại.');
    } finally {
      setIsToggling(false);
    }
  };

  return (
    <article className="room-card">
      <div className="room-image-wrapper">
        <img src={imageUrl} alt={room.title} className="room-image" width={640} height={480} loading="lazy" decoding="async" />

        <button
          className={`favorite-button ${isFavorited ? "favorited" : ""}`}
          type="button"
          onClick={handleFavoriteClick}
          aria-label={isFavorited ? "Bỏ lưu phòng trọ" : "Lưu vào yêu thích"}
          title={isFavorited ? "Bỏ lưu yêu thích" : "Lưu vào yêu thích"}
          disabled={isToggling}
          aria-pressed={isFavorited}
        >
          <Heart
            size={19}
            color={isFavorited ? "#ef4444" : "#475569"}
            fill={isFavorited ? "#ef4444" : "transparent"}
            className={isFavorited ? "heart-active" : ""}
          />
        </button>
      </div>

      <div className="room-card-body">
        {favoriteError && <p role="alert" className="inline-action-error">{favoriteError}</p>}
        {['APPROVED', 'RESERVED', 'RENTED'].includes(room.status) && <span
          className={`room-availability room-availability-${room.status.toLowerCase()}`}>
          {room.status === 'RESERVED' ? 'Đang giữ chỗ' : room.status === 'RENTED' ? 'Đã cho thuê' : 'Còn trống'}
        </span>}
        <Link to={`/rooms/${room.id}`} className="room-title">
          {room.title}
        </Link>

        <p className="room-price">
          {room.price ? room.price.toLocaleString("vi-VN") : 0} đ/tháng
        </p>

        <RoomLocation room={room} />
        <div className="room-info">
          <span>
            <Maximize2 size={16} />
            {room.area} m²
          </span>
        </div>

        {"amenities" in room && room.amenities && room.amenities.length > 0 && (
          <div className="amenities">
            {room.amenities.slice(0, 3).map((amenity) => (
              <span key={typeof amenity === "string" ? amenity : amenity.id}>
                {typeof amenity === "string" ? amenity : amenity.name}
              </span>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}
