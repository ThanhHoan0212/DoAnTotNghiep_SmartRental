import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import ts from 'typescript';

test('password login sends one request without OTP and stores the returned session', async () => {
  const requests = [];
  const storage = new Map();
  const response = { accessToken: 'access', refreshToken: 'refresh', user: { id: 'tenant' } };
  const exports = {};
  const { outputText } = ts.transpileModule(readFileSync(new URL('../src/services/authService.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  vm.runInNewContext(outputText, { exports,
    require: () => ({ api: { post: async (url, body) => { requests.push({ url, body }); return { data: response }; } } }),
    localStorage: { setItem: (key, value) => storage.set(key, value) },
  });
  await exports.authService.login({ email: 'tenant@example.com', password: 'Password@123' });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, '/auth/login');
  assert.equal(requests[0].body.email, 'tenant@example.com');
  assert.equal(requests[0].body.password, 'Password@123');
  assert.equal('otpCode' in requests[0].body, false);
  assert.equal(storage.get('accessToken'), 'access');
  assert.equal(storage.get('refreshToken'), 'refresh');
  assert.equal(JSON.parse(storage.get('user')).id, 'tenant');
});

test('login form has email/password fields and account recovery without OTP or demo credentials', async () => {
  const require = createRequire(import.meta.url);
  const source = readFileSync(new URL('../src/pages/LoginPage.tsx', import.meta.url), 'utf8')
    .replace(/import \{ useAuth \} from .*?;/, 'const useAuth = () => ({ isAuthenticated: false, user: null });')
    .replace(/import AuthIntro from .*?;/, 'const AuthIntro = () => null;');
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } });
  const resolved = outputText.replace(/from ["'](react(?:\/jsx-runtime)?|react-router-dom)["']/g,
    (_, name) => `from ${JSON.stringify(pathToFileURL(require.resolve(name)).href)}`);
  const { default: Login } = await import(`data:text/javascript;base64,${Buffer.from(resolved).toString('base64')}`);
  const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Login)));
  assert.match(html, /type="email"/);
  assert.match(html, /type="password"/);
  assert.match(html, /autoComplete="current-password"/);
  assert.match(html, /href="\/forgot-password"/);
  assert.match(html, /href="\/register"/);
  assert.doesNotMatch(html, /OTP|admin@|Demo:/);
});
