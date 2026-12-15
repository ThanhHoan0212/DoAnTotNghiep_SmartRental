import type { RoomStatus, RoomSummary } from '../types/room';
import type { PageResponse } from '../services/roomService';

export const roomLabels = {
  APPROVED: 'Đang hiển thị',
  PENDING: 'Chờ duyệt',
  REJECTED: 'Bị từ chối',
  RESERVED: 'Đang giữ chỗ',
  RENTED: 'Đã cho thuê',
  HIDDEN: 'Đã ẩn',
} satisfies Record<RoomStatus, string>;

export type MyRoomFilter = RoomStatus | 'ALL';
export type MyRoomOrder = 'recent' | 'views' | 'low' | 'high';

// The owner API returns summaries in pages. Never show partial totals as the full inventory.
export async function loadMyRooms(
  fetchPage: (params: { page: number; size: number }) => Promise<PageResponse<RoomSummary>>,
  signal: AbortSignal,
) {
  const rooms = new Map<string, RoomSummary>();
  for (let page = 0; ; page++) {
    signal.throwIfAborted();
    const result = await fetchPage({ page, size: 100 });
    for (const room of result.content) rooms.set(room.id, room);
    if (page + 1 >= result.totalPages || !result.content.length) break;
  }
  return [...rooms.values()];
}

function fold(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

export function selectMyRooms(rooms: RoomSummary[], query: string, filter: MyRoomFilter, order: MyRoomOrder) {
  const terms = fold(query).split(' ').filter(Boolean);
  const counts: Partial<Record<MyRoomFilter, number>> = {};
  const matches = rooms.filter(room => {
    if (terms.length) {
      const text = fold([room.title, room.address, room.ward, room.district, room.city].join(' '));
      if (!terms.every(term => text.includes(term))) return false;
    }
    counts.ALL = (counts.ALL ?? 0) + 1;
    counts[room.status] = (counts[room.status] ?? 0) + 1;
    return filter === 'ALL' || filter === room.status;
  });
  // The API already returns newest first. Stable sorting keeps this order for ties.
  if (order === 'views') matches.sort((a, b) => b.viewCount - a.viewCount);
  if (order === 'low') matches.sort((a, b) => a.price - b.price);
  if (order === 'high') matches.sort((a, b) => b.price - a.price);
  return { matches, counts };
}
