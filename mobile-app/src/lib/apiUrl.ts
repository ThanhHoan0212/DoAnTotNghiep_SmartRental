export function resolveApiBaseUrl(explicit: string | undefined, hostUri: string | undefined, platform: string, development: boolean) {
  const configured = explicit?.trim();
  if (configured) {
    const url = new URL(configured);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)
      throw new Error('EXPO_PUBLIC_API_URL phải là địa chỉ HTTP/HTTPS của backend.');
    const base = configured.replace(/\/+$/, '');
    return /\/api\/v1$/.test(base) ? base : `${base}/api/v1`;
  }
  if (development && hostUri) {
    const host = new URL(hostUri.includes('://') ? hostUri : `http://${hostUri}`).hostname;
    // An Expo tunnel only forwards Metro; it does not forward backend port 8080.
    if (!host.endsWith('.exp.direct') && !host.endsWith('.expo.dev')) {
      return `http://${host}:8080/api/v1`;
    }
    throw new Error('Expo tunnel chỉ chuyển tiếp ứng dụng. Đặt EXPO_PUBLIC_API_URL tới backend HTTPS hoặc chạy Expo bằng LAN.');
  }
  if (!development) throw new Error('Chưa cấu hình EXPO_PUBLIC_API_URL cho bản phát hành.');
  return `http://${platform === 'android' ? '10.0.2.2' : 'localhost'}:8080/api/v1`;
}
