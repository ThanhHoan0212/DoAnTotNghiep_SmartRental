import type { RecommendationResponse } from '../types/ai';
import type { RoomSummary } from '../types/room';
import type { PageResponse } from '../services/roomService';

export interface HomeRecommendations {
  status: 'ready' | 'empty' | 'unavailable' | 'unmatched';
  rooms: RoomSummary[];
  strategy: string;
  reasons: Record<string, string>;
}

export function getRecommendationPresentation(strategy: string) {
  if (strategy === 'recent_search') return {
    heading: 'Phòng gần với nhu cầu vừa tìm',
    label: 'Gợi ý theo tìm kiếm',
    description: 'Ưu tiên các điều kiện đã ghi nhận trong lần tìm gần nhất. Mỗi phòng có thể chỉ khớp một phần.',
  };
  if (strategy === 'content_based') return {
    heading: 'Phòng phù hợp với bạn',
    label: 'Gợi ý AI theo sở thích',
    description: 'Dựa trên các phòng bạn đã lưu hoặc xem và các tiêu chí tìm gần đây.',
  };
  return {
    heading: 'Gợi ý phòng đang còn trống',
    label: 'Khám phá phòng còn trống',
    description: 'Lưu những phòng bạn quan tâm để nhận gợi ý phù hợp hơn về khu vực, mức giá và tiện ích.',
  };
}

export function getRecommendedRoomReasons(response: RecommendationResponse): Record<string, string> {
  const reasons = new Map<string, string>();
  for (const item of [...(response.items || []), ...(response.recommendations || [])]) {
    const reason = item.reason?.trim();
    const id = String(item.room_id).trim();
    if (id && reason && !reasons.has(id)) reasons.set(id, reason);
  }
  return Object.fromEntries(reasons);
}

export function getRecommendedRoomIds(response: RecommendationResponse): string[] {
  const items = response.items?.length ? response.items : response.recommendations || [];
  const rawIds = response.recommended_room_ids?.length
    ? response.recommended_room_ids
    : items.map(item => item.room_id);
  return [...new Set(rawIds.map(id => String(id).trim()).filter(Boolean))];
}

export async function resolveHomeRecommendations(
  response: RecommendationResponse,
  loadPage: (page: number) => Promise<PageResponse<RoomSummary>>,
): Promise<HomeRecommendations> {
  const strategy = response.strategy || '';
  const reasons = getRecommendedRoomReasons(response);
  if (['fallback', 'default_fallback'].includes(strategy)) {
    return { status: 'unavailable', rooms: [], strategy, reasons: {} };
  }

  const ids = getRecommendedRoomIds(response);
  if (!ids.length) return { status: 'empty', rooms: [], strategy, reasons: {} };

  const remaining = new Set(ids);
  const matches = new Map<string, RoomSummary>();
  for (let page = 0; remaining.size; page++) {
    const result = await loadPage(page);
    for (const room of result.content) {
      if (remaining.has(room.id) && room.status === 'APPROVED') {
        matches.set(room.id, room);
        remaining.delete(room.id);
      }
    }
    if (result.isLast || page + 1 >= result.totalPages || !result.content.length) break;
  }

  const rooms = ids.flatMap(id => matches.has(id) ? [matches.get(id)!] : []);
  return { status: rooms.length ? 'ready' : 'unmatched', rooms, strategy,
    reasons: Object.fromEntries(rooms.flatMap(room => reasons[room.id] ? [[room.id, reasons[room.id]]] : [])) };
}
