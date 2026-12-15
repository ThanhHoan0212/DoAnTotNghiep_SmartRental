import { useState } from "react";
import { Heart, ImageOff, Maximize2 } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { favoriteService } from "../services/favoriteService";
import type { RoomDetail, RoomSummary } from "../types/room";
import RoomLocation from "./RoomLocation";

interface RoomCardProps {
  room: RoomSummary | RoomDetail;
  variant?: "default" | "search";
  initialFavorited?: boolean;
  onFavoriteToggle?: (roomId: string, isFavorited: boolean) => void;
}

export function RoomAvailability({ status }: { status: RoomSummary['status'] }) {
  if (!['APPROVED', 'RESERVED', 'RENTED'].includes(status)) return null;
  return <span className={`room-availability room-availability-${status.toLowerCase()}`}>
    {status === 'RESERVED' ? 'Đang giữ chỗ' : status === 'RENTED' ? 'Đã cho thuê' : 'Còn trống'}
  </span>;
}

export default function RoomCard({ room, variant = "default", initialFavorited = false, onFavoriteToggle }: RoomCardProps) {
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

  const isSearch = variant === "search";
  const [failedImage, setFailedImage] = useState<string>();
  const images = "images" in room ? room.images : undefined;
  const imageUrl = ("primaryImageUrl" in room && room.primaryImageUrl) ||
    images?.find(img => img.isPrimary)?.imageUrl || images?.[0]?.imageUrl ||
    (isSearch ? "" : "https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=800&q=80");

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
        {isSearch && (!imageUrl || failedImage === imageUrl) ? (
          <span className="room-missing-photo"><ImageOff size={24} aria-hidden="true" />Chưa có ảnh</span>
        ) : (
          <img src={imageUrl} alt={room.title} className="room-image" width={640} height={480}
            loading="lazy" decoding="async" onError={isSearch ? () => setFailedImage(imageUrl) : undefined} />
        )}
        {isSearch && <RoomAvailability status={room.status} />}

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
        {!isSearch && <RoomAvailability status={room.status} />}
        <Link to={`/rooms/${room.id}`} className="room-title">
          {room.title}
        </Link>

        <p className="room-price">
          {room.price ? room.price.toLocaleString("vi-VN") : 0} đ<span>/tháng</span>
        </p>

        <RoomLocation room={room} variant={isSearch ? "search" : "card"} />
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
