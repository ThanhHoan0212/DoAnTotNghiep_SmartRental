import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function compile(source) {
  return ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}
function createApi(fetch, fakeTimers = false) {
  const storage = new Map([['accessToken', 'old-access'], ['refreshToken', 'old-refresh'], ['user', '{}']]);
  const events = [];
  const timers = [];
  const globals = {
    Response, Headers, FormData, Blob, AbortController, DOMException, Event,
    setTimeout: fakeTimers ? (callback, delay) => { timers.push({ callback, delay }); return timers.length; } : setTimeout,
    clearTimeout: fakeTimers ? () => {} : clearTimeout,
  };
  const responseExports = {};
  vm.runInNewContext(compile(readFileSync(new URL('../src/services/apiResponse.ts', import.meta.url), 'utf8')), { ...globals, exports: responseExports });
  const exports = {};
  const source = readFileSync(new URL('../src/services/api.ts', import.meta.url), 'utf8')
    .replace('import.meta.env.VITE_API_URL', "'/api/v1'");
  vm.runInNewContext(compile(source), {
    ...globals, exports, fetch,
    require: name => { assert.equal(name, './apiResponse'); return responseExports; },
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key),
    },
    window: { dispatchEvent: event => events.push(event.type) },
  });
  return { ...exports, storage, events, timers };
}
const ok = data => Response.json({ success: true, data });
const unauthorized = () => Response.json({ success: false, message: 'Unauthorized' }, { status: 401 });
const nextTurn = () => new Promise(resolve => setImmediate(resolve));

test('concurrent expired requests share one refresh and retry with rotated credentials', async () => {
  let finishRefresh;
  let refreshCalls = 0;
  const refresh = new Promise(resolve => { finishRefresh = resolve; });
  const api = createApi(async (url, options) => {
    if (url.endsWith('/auth/refresh-token')) { refreshCalls++; return refresh; }
    return options.headers.get('Authorization') === 'Bearer new-access' ? ok(url) : unauthorized();
  });
  const requests = [api.request('/rooms/my-rooms'), api.request('/favorites/my-favorite-ids')];
  await nextTurn();
  finishRefresh(ok({ accessToken: 'new-access', refreshToken: 'new-refresh' }));
  const results = await Promise.all(requests);
  assert.equal(refreshCalls, 1);
  assert.equal(results.length, 2);
  assert.ok(results.every(value => value.success));
  assert.equal(api.storage.get('accessToken'), 'new-access');
  assert.equal(api.storage.get('refreshToken'), 'new-refresh');
});

test('invalid refresh rejects every waiting request and clears the session once', async () => {
  let finishRefresh;
  const refresh = new Promise(resolve => { finishRefresh = resolve; });
  const api = createApi(async url => url.endsWith('/auth/refresh-token') ? refresh : unauthorized());
  const results = Promise.allSettled([api.request('/users/me'), api.request('/favorites/my-favorite-ids')]);
  await nextTurn();
  finishRefresh(unauthorized());
  const settled = await results;
  assert.ok(settled.every(result => result.status === 'rejected' && result.reason.status === 401));
  assert.equal(api.storage.size, 0);
  assert.deepEqual(api.events, ['auth:logout']);
});

test('temporary refresh failure rejects waiters but preserves credentials for retry', async () => {
  let finishRefresh;
  const refresh = new Promise(resolve => { finishRefresh = resolve; });
  const api = createApi(async url => url.endsWith('/auth/refresh-token') ? refresh : unauthorized());
  const results = Promise.allSettled([api.request('/users/me'), api.request('/favorites/my-favorite-ids')]);
  await nextTurn();
  finishRefresh(Response.json({ success: false, message: 'Unavailable' }, { status: 503 }));
  assert.ok((await results).every(result => result.status === 'rejected' && result.reason.status === 503));
  assert.equal(api.storage.get('refreshToken'), 'old-refresh');
  assert.deepEqual(api.events, []);
});

test('network failures return an actionable error', async () => {
  const api = createApi(async () => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(api.request('/rooms'), error => error.status === 0 && error.message.includes('kiểm tra mạng'));
});

test('requests time out and stop their fetch instead of remaining in loading state', async () => {
  let observedSignal;
  const api = createApi((_url, options) => new Promise((_resolve, reject) => {
    observedSignal = options.signal;
    options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
  }), true);
  const result = api.request('/rooms');
  api.timers[0].callback();
  await assert.rejects(result, error => error.status === 408 && error.message.includes('quá lâu'));
  assert.equal(observedSignal.aborted, true);
  assert.equal(api.timers[0].delay, 30000);
});

test('caller cancellation is preserved and does not cancel a shared refresh for other requests', async () => {
  let finishRefresh;
  const refresh = new Promise(resolve => { finishRefresh = resolve; });
  const api = createApi(async (url, options) => {
    if (url.endsWith('/auth/refresh-token')) return refresh;
    return options.headers.get('Authorization') === 'Bearer new-access' ? ok('ok') : unauthorized();
  });
  const controller = new AbortController();
  const cancelled = api.request('/users/me', { signal: controller.signal });
  const remaining = api.request('/favorites/my-favorite-ids');
  const cancellation = assert.rejects(cancelled, error => error.name === 'AbortError');
  await nextTurn();
  controller.abort();
  await cancellation;
  finishRefresh(ok({ accessToken: 'new-access' }));
  assert.equal((await remaining).data, 'ok');
});

test('FormData uploads keep their native content type and blob parsers remain supported', async () => {
  const api = createApi(async (url, options) => {
    if (url.endsWith('/upload')) {
      assert.ok(options.body instanceof FormData);
      assert.equal(options.headers.has('Content-Type'), false);
      return ok({ uploaded: true });
    }
    return new Response('pdf content', { headers: { 'Content-Type': 'application/pdf' } });
  });
  const body = new FormData(); body.append('file', new Blob(['image']), 'room.png');
  assert.equal((await api.api.post('/upload', body)).data.uploaded, true);
  assert.equal(await (await api.requestBlob('/contracts/id/pdf')).text(), 'pdf content');
});
