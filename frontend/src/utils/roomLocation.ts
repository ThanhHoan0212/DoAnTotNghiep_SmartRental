interface RoomLocation {
  address?: string | null;
  ward?: string | null;
  district?: string | null;
  city?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

export function formatRoomAddress(room: RoomLocation): string {
  return [room.address, room.ward, room.district, room.city]
    .map(part => part?.trim())
    .filter(Boolean)
    .join(', ');
}

export function getGoogleMapsUrl(room: RoomLocation): string | null {
  const { latitude, longitude } = room;
  const hasCoordinates = typeof latitude === 'number' && Number.isFinite(latitude)
    && latitude >= -90 && latitude <= 90
    && typeof longitude === 'number' && Number.isFinite(longitude)
    && longitude >= -180 && longitude <= 180;
  const query = hasCoordinates ? `${latitude},${longitude}` : formatRoomAddress(room);
  if (!query) return null;

  const params = new URLSearchParams({ api: '1', query });
  return `https://www.google.com/maps/search/?${params}`;
}
