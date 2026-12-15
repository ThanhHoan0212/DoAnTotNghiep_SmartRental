import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const require = createRequire(import.meta.url);
function compile(source) {
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } });
  const resolved = outputText.replace(/from ["'](react(?:\/jsx-runtime)?|lucide-react)["']/g,
    (_, name) => `from ${JSON.stringify(pathToFileURL(require.resolve(name)).href)}`);
  return `data:text/javascript;base64,${Buffer.from(resolved).toString('base64')}`;
}
const signatures = compile(readFileSync(new URL('../src/components/ContractSignatures.tsx', import.meta.url), 'utf8')
  .replace("import './ContractSignatures.css';", ''));
const { default: Document } = await import(compile(
  readFileSync(new URL('../src/components/ContractSignedDocument.tsx', import.meta.url), 'utf8')
    .replace("'./ContractSignatures'", JSON.stringify(signatures))));
const contract = {
  contractCode: 'HD-123', documentContent: 'Nội dung đã chốt', documentHash: 'hash-123',
  landlordName: 'Chủ nhà', tenant: { fullName: 'Người thuê' },
  landlordSignTxnId: 'GD-1', tenantSignTxnId: 'GD-2',
  tenantSignedAt: '2026-12-01T17:30:00Z',
};
const render = (extra, mode) => renderToStaticMarkup(createElement(Document, { contract: { ...contract, ...extra }, mode }));

test('a pending signature has no transaction details and cannot look signed', () => {
  const html = render({}, 'SANDBOX');
  assert.match(html, /Nội dung đã chốt/);
  assert.match(html, /Chưa ký/);
  assert.doesNotMatch(html, /GD-1|VNPT/);
  assert.match(html, /Đã ký mô phỏng/);
  assert.match(html, /GD-2/);
  assert.match(html, /00:30:00/);
  assert.match(html, /Trang 1\/1/);
});

test('both signers appear together on the final page with the hash and signing mode', () => {
  const both = { landlordSignedAt: '2026-12-02T02:00:00Z', documentContent: Array(42).fill('Điều khoản').join('\n') };
  const html = render(both, 'SMARTCA_UAT');
  const last = html.slice(html.indexOf('Trang 1/2'));
  for (const text of ['Chủ nhà', 'Người thuê', 'GD-1', 'GD-2', 'hash-123', 'Trang 2/2']) assert.ok(last.includes(text));
  assert.equal(last.match(/Đã ký thử nghiệm · SmartCA UAT/g)?.length, 2);
  assert.doesNotMatch(last, /Chưa ký/);
  assert.doesNotMatch(render(both, 'LEGACY'), /SmartCA/);
  assert.equal(render(both, 'SMARTCA').match(/Đã ký qua VNPT SmartCA/g)?.length, 2);
});
