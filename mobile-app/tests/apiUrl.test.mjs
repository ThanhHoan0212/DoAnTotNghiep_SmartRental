import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const exports = {};
vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../src/lib/apiUrl.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports, URL });
const resolve = exports.resolveApiBaseUrl;
test('physical iPhone uses Expo LAN host instead of device localhost', () => {
  assert.equal(resolve('', '192.168.1.13:8081', 'ios', true), 'http://192.168.1.13:8080/api/v1');
});
test('physical Android uses the same LAN host instead of emulator-only address', () => {
  assert.equal(resolve(undefined, '192.168.1.13:8081', 'android', true), 'http://192.168.1.13:8080/api/v1');
});
test('explicit remote backend wins and trailing slash is normalized', () => {
  assert.equal(resolve('https://api.example.com/api/v1/', '192.168.1.13:8081', 'ios', false), 'https://api.example.com/api/v1');
  assert.equal(resolve('http://10.0.2.2:8080', undefined, 'android', true), 'http://10.0.2.2:8080/api/v1');
});
test('IPv6 host preserves brackets', () => {
  assert.equal(resolve('', '[::1]:8081', 'ios', true), 'http://[::1]:8080/api/v1');
});
test('Expo tunnel requires a separate backend URL', () => {
  assert.throws(() => resolve('', 'abc.exp.direct:80', 'ios', true), /tunnel/);
});
test('release build never silently connects to localhost', () => {
  assert.throws(() => resolve('', undefined, 'ios', false), /EXPO_PUBLIC_API_URL/);
});
test('unsafe or credential-bearing API configuration is rejected', () => {
  assert.throws(() => resolve('file:///tmp/api', undefined, 'ios', true));
  assert.throws(() => resolve('https://secret:password@api.example.com', undefined, 'ios', true));
});
