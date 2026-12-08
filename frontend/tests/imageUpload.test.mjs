import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
function service(post) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../src/services/imageService.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports, FormData, URL, require: () => ({ api: { post } }) });
  return exports;
}
test('file is sent as authenticated API multipart without exposing Cloudinary keys', async () => {
  const image = new File(['image'], 'room.jpg', { type: 'image/jpeg' });
  const api = service(async (path, body) => {
    assert.equal(path, '/media/images'); assert.ok(body instanceof FormData);
    assert.equal(body.get('file').name, 'room.jpg'); assert.equal(body.get('purpose'), 'ROOM');
    assert.equal(body.has('api_secret'), false);
    return { data: { url: 'https://res.cloudinary.com/test/room.jpg' } };
  });
  assert.equal(await api.uploadImage(image, 'ROOM'), 'https://res.cloudinary.com/test/room.jpg');
});
test('private meter image includes contract identity', async () => {
  const api = service(async (_path, body) => {
    assert.equal(body.get('contractId'), 'contract-id'); assert.equal(body.get('purpose'), 'METER');
    return { data: { url: '/api/v1/media/images/abc/content' } };
  });
  assert.ok(api.isPrivateImage(await api.uploadImage(new File(['image'], 'meter.png', { type: 'image/png' }), 'METER', 'contract-id')));
});
test('unsupported and oversized files never send an upload request', async () => {
  let calls = 0;
  const api = service(() => { calls++; });
  await assert.rejects(api.uploadImage(new File(['<svg/>'], 'x.svg', { type: 'image/svg+xml' }), 'AVATAR'));
  await assert.rejects(api.uploadImage(new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'x.png', { type: 'image/png' }), 'AVATAR'));
  assert.equal(calls, 0);
});
