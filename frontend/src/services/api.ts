import type { ApiResponse, TokenRefreshResponse } from '../types/auth';
import { ApiError, parseApiResponse } from './apiResponse';
export { ApiError } from './apiResponse';

export const BASE_URL = import.meta.env.VITE_API_URL || '/api/v1';

const REQUEST_TIMEOUT_MS = 30000;
let refreshing: Promise<string | null> | null = null;

function clearSession() {
  localStorage.removeItem('accessToken');
  localStorage.removeItem('refreshToken');
  localStorage.removeItem('user');
  window.dispatchEvent(new Event('auth:logout'));
}

function waitForRefresh(promise: Promise<string | null>, signal: AbortSignal) {
  return new Promise<string | null>((resolve, reject) => {
    const abort = () => reject(new DOMException('Yêu cầu đã bị hủy.', 'AbortError'));
    if (signal.aborted) { abort(); return; }
    signal.addEventListener('abort', abort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

async function send<T>(
  url: string,
  options: RequestInit,
  parse: (response: Response, signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  const abort = () => controller.abort();
  if (options.signal?.aborted) abort();
  options.signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, REQUEST_TIMEOUT_MS);
  try {
    let response: Response;
    try { response = await fetch(url, { ...options, signal: controller.signal }); }
    catch (error) {
      if (controller.signal.aborted) throw error;
      throw new ApiError('Không thể kết nối máy chủ. Vui lòng kiểm tra mạng và thử lại.', 0);
    }
    return await parse(response, controller.signal);
  } catch (error) {
    if (timedOut) throw new ApiError('Máy chủ phản hồi quá lâu. Vui lòng thử lại.', 408);
    if (controller.signal.aborted) throw new DOMException('Yêu cầu đã bị hủy.', 'AbortError');
    throw error;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', abort);
  }
}

async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = localStorage.getItem('refreshToken');
  if (!refreshToken) {
    return null;
  }

  return send(`${BASE_URL}/auth/refresh-token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ refreshToken }),
  }, async res => {
    if ([400, 401, 403].includes(res.status)) {
      if (localStorage.getItem('refreshToken') === refreshToken) clearSession();
      throw new ApiError('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', 401);
    }

    const json = await parseApiResponse<TokenRefreshResponse>(res);
    if (json.data?.accessToken && localStorage.getItem('refreshToken') === refreshToken) {
      localStorage.setItem('accessToken', json.data.accessToken);
      if (json.data.refreshToken) {
        localStorage.setItem('refreshToken', json.data.refreshToken);
      }
      return json.data.accessToken;
    }
    if (localStorage.getItem('refreshToken') !== refreshToken) return null;
    throw new ApiError('Máy chủ chưa thể gia hạn phiên đăng nhập. Vui lòng thử lại.', res.status);
  });
}

export async function request<T>(
  endpoint: string,
  options: RequestInit = {},
  parseResponse: (response: Response) => Promise<ApiResponse<T>> = parseApiResponse<T>
): Promise<ApiResponse<T>> {
  const url = endpoint.startsWith('http') ? endpoint : `${BASE_URL}${endpoint}`;

  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  const token = localStorage.getItem('accessToken');
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  return send(url, { ...options, headers }, async (response, signal) => {
    if (response.status === 401 && token && !endpoint.includes('/auth/')) {
      const currentToken = localStorage.getItem('accessToken');
      let newToken = currentToken !== token ? currentToken : null;
      if (currentToken === token) {
        refreshing ??= refreshAccessToken().finally(() => { refreshing = null; });
        newToken = await waitForRefresh(refreshing, signal);
      }
      if (newToken) {
        headers.set('Authorization', `Bearer ${newToken}`);
        return send(url, { ...options, headers, signal }, parseResponse);
      }
    }
    return parseResponse(response);
  });
}

export async function requestBlob(endpoint: string): Promise<Blob> {
  const response = await request<Blob>(endpoint, { method: 'GET' }, async result => {
    if (!result.ok) return parseApiResponse<Blob>(result);
    return { success: true, data: await result.blob(), message: '', timestamp: new Date().toISOString() };
  });
  return response.data;
}

export const api = {
  get: <T>(endpoint: string) => request<T>(endpoint, { method: 'GET' }),
  post: <T>(endpoint: string, body?: unknown) =>
    request<T>(endpoint, {
      method: 'POST',
      body: body instanceof FormData ? body : (body ? JSON.stringify(body) : undefined),
    }),
  put: <T>(endpoint: string, body?: unknown) =>
    request<T>(endpoint, {
      method: 'PUT',
      body: body instanceof FormData ? body : (body ? JSON.stringify(body) : undefined),
    }),
  patch: <T>(endpoint: string, body?: unknown) =>
    request<T>(endpoint, {
      method: 'PATCH',
      body: body instanceof FormData ? body : (body ? JSON.stringify(body) : undefined),
    }),
  delete: <T>(endpoint: string) => request<T>(endpoint, { method: 'DELETE' }),
};
