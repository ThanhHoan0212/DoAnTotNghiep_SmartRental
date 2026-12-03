const STORAGE_KEY = 'smartrental-room-viewer';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function randomViewerId(): string {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  // HTTP over a LAN may not expose randomUUID. This identifier grants no access.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, char => {
    const value = Math.floor(Math.random() * 16);
    return (char === 'x' ? value : (value & 3) | 8).toString(16);
  });
}

// A random browser identifier, never a credential or user-supplied account ID.
export function createRoomViewerIdentity(
  getStorage: () => Pick<Storage, 'getItem' | 'setItem'> = () => localStorage,
  randomId: () => string = randomViewerId,
) {
  let memoryId: string | undefined;
  return () => {
    if (memoryId) return memoryId;
    try {
      const storage = getStorage();
      const saved = storage.getItem(STORAGE_KEY);
      memoryId = saved && UUID.test(saved) ? saved : randomId();
      if (memoryId !== saved) storage.setItem(STORAGE_KEY, memoryId);
    } catch {
      memoryId ??= randomId();
    }
    return memoryId;
  };
}

export const getRoomViewerId = createRoomViewerIdentity();
