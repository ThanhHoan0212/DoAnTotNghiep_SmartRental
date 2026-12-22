import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const source = readFileSync(new URL('../src/components/Header.tsx', import.meta.url), 'utf8');
async function renderHeader(user) {
  const input = source
    .replace(/import \{ useAuth \} from .*?;/, `const useAuth = () => (${JSON.stringify({ user, isAuthenticated: !!user })});`)
    .replace(/import \{ NotificationBell \} from .*?;/, 'const NotificationBell = () => null;')
    .replace(/import \{ notificationService \} from .*?;/, 'const notificationService = {};')
    .replace(/import ['"][^'"]+\.css['"];?/g, '');
  const { outputText } = ts.transpileModule(input, { compilerOptions: {
    module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } });
  const resolved = outputText.replace(/from ["'](react(?:\/jsx-runtime)?|react-router-dom|lucide-react)["']/g,
    (_, name) => `from ${JSON.stringify(pathToFileURL(require.resolve(name)).href)}`);
  const { default: Header } = await import(`data:text/javascript;base64,${Buffer.from(resolved).toString('base64')}`);
  return renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: ['/rooms'] }, createElement(Header)));
}

test('guests can find rooms and sign in without seeing account management links', async () => {
  const html = await renderHeader(null);
  assert.match(html, /href="\/rooms"/);
  assert.match(html, /href="\/login"/);
  assert.match(html, /href="\/register"/);
  assert.doesNotMatch(html, /href="\/(?:contracts|invoices|chat|post-room|my-rooms)"/);
  assert.match(html, /aria-controls="site-navigation"/);
});

test('tenants keep access to rental management without landlord posting actions', async () => {
  const html = await renderHeader({ id: 'tenant', role: 'TENANT', fullName: 'Người thuê' });
  for (const route of ['contracts', 'invoices', 'chat']) assert.ok(html.includes(`href="/${route}"`));
  assert.doesNotMatch(html, /href="\/(?:post-room|my-rooms)"/);
  assert.doesNotMatch(html, /href="\/login"/);
  assert.match(html, /Tài khoản Người thuê/);
});

test('landlords can manage and post listings', async () => {
  const html = await renderHeader({ id: 'owner', role: 'LANDLORD', fullName: 'Chủ phòng', isIdentityVerified: true });
  assert.match(html, /href="\/my-rooms"/);
  assert.match(html, /href="\/post-room"/);
  assert.match(html, /Đã xác minh danh tính/);
  assert.match(html, /aria-label="Điều hướng chính"/);
});

test('verified admins can manage existing listings without posting actions', async () => {
  const html = await renderHeader({ id: 'admin', role: 'ADMIN', fullName: 'Quản trị viên', isIdentityVerified: true });
  assert.match(html, /href="\/my-rooms"/);
  assert.doesNotMatch(html, /href="\/post-room"/);
  assert.match(html, /Đã xác minh danh tính/);
  assert.match(html, /aria-label="Điều hướng chính"/);
});
