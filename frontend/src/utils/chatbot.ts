export function chatbotContext(pathname: string, search = '') {
  const match = pathname.match(/^\/rooms\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i);
  return { room_id: match?.[1], district: new URLSearchParams(search).get('district') || undefined, current_page: pathname };
}

export function safeChatSource(url: string) {
  try { return new URL(url).protocol === 'https:'; } catch { return false; }
}

export function chatSourceDate(value: string) {
  return value.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3/$2/$1');
}
