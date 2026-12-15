import { useEffect, useRef, useState } from 'react';
import { favoriteService } from '../services/favoriteService';
import { watchRoomList } from '../utils/roomLists';

export function useFavoriteRoomIds(owner?: string) {
  const [saved, setSaved] = useState<{ owner: string; ids: Set<string> }>();
  const revision = useRef(0);
  useEffect(() => {
    if (!owner) return;
    return watchRoomList(
      async () => ({ version: revision.current, ids: await favoriteService.getMyFavoriteRoomIds() }),
      ({ version, ids }) => {
        if (version === revision.current) setSaved({ owner, ids: new Set(ids) });
      },
      () => { /* Keep the last known selection during a temporary connection failure. */ },
    );
  }, [owner]);

  const updateFavorite = (id: string, selected: boolean) => {
    if (!owner) return;
    revision.current++;
    setSaved(previous => {
      const ids = new Set(previous?.owner === owner ? previous.ids : []);
      if (selected) ids.add(id);
      else ids.delete(id);
      return { owner, ids };
    });
  };
  return { favoriteRoomIds: saved && saved.owner === owner ? saved.ids : new Set<string>(), updateFavorite };
}
