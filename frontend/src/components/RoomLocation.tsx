import { ExternalLink, MapPin } from 'lucide-react';
import { formatRoomAddress, getGoogleMapsUrl } from '../utils/roomLocation';
import type { RoomDetail, RoomSummary } from '../types/room';

interface RoomLocationProps {
  room: RoomSummary | RoomDetail;
  variant?: 'card' | 'detail' | 'search';
}

export default function RoomLocation({ room, variant = 'card' }: RoomLocationProps) {
  const address = formatRoomAddress(room);
  const mapsUrl = getGoogleMapsUrl(room);

  if (variant === 'search' && mapsUrl) {
    return (
      <a className="room-location room-location-search" href={mapsUrl} target="_blank" rel="noopener noreferrer"
        title="Xem trên Google Maps" aria-label={`Xem ${address || room.title} trên Google Maps (mở tab mới)`}>
        <MapPin size={16} aria-hidden="true" />
        <span>{address || 'Xem trên Google Maps'}</span>
        <ExternalLink size={14} aria-hidden="true" />
      </a>
    );
  }

  return (
    <div className={`room-location room-location-${variant}`}>
      <p className="room-location-address">
        <MapPin size={variant === 'detail' ? 19 : 16} aria-hidden="true" />
        <span>{address || 'Chưa cập nhật địa chỉ'}</span>
      </p>
      {mapsUrl && (
        <a className="room-maps-link" href={mapsUrl} target="_blank" rel="noopener noreferrer"
          aria-label={`Xem ${room.title} trên Google Maps (mở tab mới)`}>
          Xem trên Google Maps
          <ExternalLink size={14} aria-hidden="true" />
        </a>
      )}
    </div>
  );
}
