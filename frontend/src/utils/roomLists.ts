import type { RoomSummary } from '../types/room';
import type { PageResponse } from '../services/roomService';

// One in-flight request per visible list. Ignore responses after navigation or an account change.
export function watchRoomList<T>(
  load: () => Promise<T>,
  receive: (result: T) => void,
  fail: (error: unknown) => void,
) {
  let active = true;
  let pending = false;
  const refresh = async () => {
    if (!active || pending || document.hidden) return;
    pending = true;
    try {
      const result = await load();
      if (active) receive(result);
    } catch (error) {
      if (active) fail(error);
    } finally {
      pending = false;
    }
  };
  void refresh();
  const timer = window.setInterval(refresh, 15000);
  window.addEventListener('focus', refresh);
  document.addEventListener('visibilitychange', refresh);
  return () => {
    active = false;
    window.clearInterval(timer);
    window.removeEventListener('focus', refresh);
    document.removeEventListener('visibilitychange', refresh);
  };
}

export async function loadFavoritePage(
  load: (page: number, size: number) => Promise<PageResponse<RoomSummary>>,
  page: number,
) {
  const result = await load(page, 12);
  const last = Math.max(0, result.totalPages - 1);
  if (page > last && result.totalElements > 0) return load(last, 12);
  return result.totalElements === 0 ? { ...result, pageNumber: 0 } : result;
}
