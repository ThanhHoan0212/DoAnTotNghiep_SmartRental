import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
function client(fetch) {
  const exports = {};
  const storage = new Map([['smartrental.accessToken', 'access'], ['smartrental.refreshToken', 'refresh']]);
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../src/lib/api.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText, {
    exports, fetch, Headers, FormData, AbortController, setTimeout, clearTimeout, __DEV__: true, process: { env: {} },
    require: name => {
      if (name === 'expo-secure-store') return {
        getItemAsync: async key => storage.get(key) ?? null,
        setItemAsync: async (key, value) => storage.set(key, value),
        deleteItemAsync: async key => storage.delete(key),
      };
      if (name === 'expo-constants') return { expoConfig: { hostUri: '192.168.1.13:8081' } };
      if (name === 'react-native') return { Platform: { OS: 'ios' } };
      if (name === './apiUrl') return { resolveApiBaseUrl: () => 'http://192.168.1.13:8080/api/v1' };
      throw new Error(`Unexpected import: ${name}`);
    },
  });
  return { ...exports, storage };
}
test('native upload sends multipart unchanged and lets fetch set its boundary', async () => {
  const body = new FormData(); body.append('purpose', 'ROOM');
  const c = client(async (url, options) => {
    assert.equal(url, 'http://192.168.1.13:8080/api/v1/media/images');
    assert.equal(options.body, body); assert.equal(options.headers.has('Content-Type'), false);
    assert.equal(options.headers.get('Authorization'), 'Bearer access');
    return Response.json({ success: true, data: { url: 'https://res.cloudinary.com/test/image.png' } });
  });
  assert.ok((await c.api.post('/media/images', body)).url.includes('cloudinary'));
});
test('temporary network failure during refresh preserves the login session', async () => {
  const c = client(async url => {
    if (url.endsWith('/auth/refresh-token')) throw new TypeError('Network request failed');
    return Response.json({ success: false, message: 'Expired' }, { status: 401 });
  });
  await assert.rejects(c.api.get('/users/me'));
  assert.equal(c.storage.get('smartrental.refreshToken'), 'refresh');
});
test('network error names the backend address for troubleshooting on a real phone', async () => {
  const c = client(async () => { throw new TypeError('Network request failed'); });
  await assert.rejects(c.api.get('/rooms'), /192\.168\.1\.13:8080/);
});
