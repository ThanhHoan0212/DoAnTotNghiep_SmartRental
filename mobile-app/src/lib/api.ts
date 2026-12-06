import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { ApiEnvelope } from '@/src/types';

const fallbackHost = Platform.OS === 'android' ? 'http://10.0.2.2:8080' : 'http://localhost:8080';
export const API_BASE_URL = (process.env.EXPO_PUBLIC_API_URL || `${fallbackHost}/api/v1`).replace(/\/$/, '');

const ACCESS_KEY = 'smartrental.accessToken';
const REFRESH_KEY = 'smartrental.refreshToken';
let refreshInFlight: Promise<string | null> | null = null;

async function readItem(key: string) {
  if (Platform.OS === 'web') return typeof window === 'undefined' ? null : window.localStorage.getItem(key);
  return SecureStore.getItemAsync(key);
}

async function writeItem(key: string, value: string) {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') window.localStorage.setItem(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function deleteItem(key: string) {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') window.localStorage.removeItem(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export async function saveTokens(accessToken: string, refreshToken: string) {
  await Promise.all([writeItem(ACCESS_KEY, accessToken), writeItem(REFRESH_KEY, refreshToken)]);
}

export async function clearTokens() {
  await Promise.all([deleteItem(ACCESS_KEY), deleteItem(REFRESH_KEY)]);
}

export async function getRefreshToken() {
  return readItem(REFRESH_KEY);
}

async function refreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    const refreshToken = await readItem(REFRESH_KEY);
    if (!refreshToken) return null;
    try {
      const response = await fetch(`${API_BASE_URL}/auth/refresh-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      const envelope = (await response.json()) as ApiEnvelope<{ accessToken: string; refreshToken?: string }>;
      if (!response.ok || !envelope.success || !envelope.data?.accessToken) throw new Error('Phiên đăng nhập đã hết hạn.');
      await saveTokens(envelope.data.accessToken, envelope.data.refreshToken || refreshToken);
      return envelope.data.accessToken;
    } catch {
      await clearTokens();
      return null;
    }
  })();
  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}, retry = true): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  const token = await readItem(ACCESS_KEY);
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  } catch {
    throw new Error('Không kết nối được máy chủ. Kiểm tra backend và địa chỉ API trong .env.');
  }

  if (response.status === 401 && retry && !path.startsWith('/auth/')) {
    const nextToken = await refreshAccessToken();
    if (nextToken) {
      headers.set('Authorization', `Bearer ${nextToken}`);
      return apiRequest<T>(path, { ...options, headers }, false);
    }
  }

  let envelope: ApiEnvelope<T> | null = null;
  try {
    envelope = (await response.json()) as ApiEnvelope<T>;
  } catch {
    if (response.ok) return undefined as T;
  }
  if (!response.ok || !envelope?.success) {
    throw new Error(envelope?.message || `Yêu cầu thất bại (${response.status}).`);
  }
  return envelope.data;
}

export function resolveMediaUrl(path?: string | null): string | undefined {
  if (!path) return undefined;
  if (/^(https?:|data:)/i.test(path)) return path;
  const origin = API_BASE_URL.replace(/\/api\/v\d+\/?$/, '');
  return `${origin}/${path.replace(/^\//, '')}`;
}

export const api = {
  get: <T,>(path: string) => apiRequest<T>(path),
  post: <T,>(path: string, body?: unknown) => apiRequest<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) }),
  put: <T,>(path: string, body?: unknown) => apiRequest<T>(path, { method: 'PUT', body: body === undefined ? undefined : JSON.stringify(body) }),
  patch: <T,>(path: string, body?: unknown) => apiRequest<T>(path, { method: 'PATCH', body: body === undefined ? undefined : JSON.stringify(body) }),
  delete: <T,>(path: string) => apiRequest<T>(path, { method: 'DELETE' }),
};
