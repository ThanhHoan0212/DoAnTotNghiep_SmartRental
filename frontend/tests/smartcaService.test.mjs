import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
function service() {
  const calls = [];
  const exports = {};
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../src/services/smartcaService.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports, require: () => ({
    api: { get: async path => { calls.push({ method:'GET', path }); return { data: { transactionId:'persisted-txn' } }; },
      post: async (path, body) => { calls.push({ method:'POST', path, body }); return { data: {} }; } },
    requestBlob: async path => { calls.push({ method:'BLOB', path }); return new Blob(['%PDF-original-signed-bytes'], {type:'application/pdf'}); },
  }) });
  return { api: exports.smartcaService, calls };
}
test('reopening signing retrieves persisted request instead of creating another one', async () => {
  const { api, calls } = service(); const result = await api.current('contract-id');
  assert.equal(result.transactionId, 'persisted-txn');
  assert.deepEqual(calls, [{ method:'GET', path:'/contracts/contract-id/smartca/current' }]);
});
test('PDF download returns original server blob instead of rebuilding signature evidence as images', async () => {
  const { api, calls } = service(); const blob = await api.downloadDocument('contract-id');
  assert.equal(blob.type, 'application/pdf'); assert.equal(await blob.text(), '%PDF-original-signed-bytes');
  assert.equal(calls[0].path, '/contracts/contract-id/smartca/document');
});
test('only the explicit reading copy action requests a separate version of the PDF', async () => {
  const { api, calls } = service();
  await api.downloadDocument('contract-id', true);
  await api.downloadDocument('contract-id');
  assert.deepEqual(calls.map(call => call.path), [
    '/contracts/contract-id/smartca/document?readingCopy=true',
    '/contracts/contract-id/smartca/document',
  ]);
});
test('certificate selection is sent at initiation and simulation confirmation needs no PIN', async () => {
  const { api, calls } = service();
  await api.initiate('contract-id', { serialNumber:'certificate-serial' });
  await api.confirm('contract-id', { transactionId:'txn', sandboxConfirm:true });
  assert.equal(calls[0].body.serialNumber, 'certificate-serial');
  assert.equal(calls[1].body.transactionId, 'txn'); assert.equal('pin' in calls[1].body, false);
});
