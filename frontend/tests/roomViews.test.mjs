import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/utils/roomViews.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { createRoomViewerIdentity } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const first = '10000000-0000-4000-8000-000000000001';
const second = '10000000-0000-4000-8000-000000000002';

test('browser identity persists across page reloads and tabs', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const page = createRoomViewerIdentity(() => storage, () => first);
  assert.equal(page(), first);
  assert.equal(page(), first);
  const otherPage = createRoomViewerIdentity(() => storage, () => second);
  assert.equal(otherPage(), first);
});

test('blocked browser storage has a stable in-memory fallback', () => {
  let generated = 0;
  const identity = createRoomViewerIdentity(() => { throw Error('blocked'); }, () => { generated++; return first; });
  assert.equal(identity(), first);
  assert.equal(identity(), first);
  assert.equal(generated, 1);
});

test('invalid saved identity is replaced with a UUID', () => {
  let saved = 'not-a-valid-browser-id';
  const identity = createRoomViewerIdentity(() => ({ getItem: () => saved, setItem: (_key, value) => { saved = value; } }), () => first);
  assert.equal(identity(), first);
  assert.equal(saved, first);
});

test('storage write failure does not generate a new identity per request', () => {
  let generated = 0;
  const identity = createRoomViewerIdentity(() => ({ getItem: () => null, setItem: () => { throw Error('quota'); } }), () => { generated++; return first; });
  assert.equal(identity(), first);
  assert.equal(identity(), first);
  assert.equal(generated, 1);
});

test('plain HTTP browsers without crypto.randomUUID can still record views', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  try {
    Object.defineProperty(globalThis, 'crypto', { configurable: true, value: {} });
    const identity = createRoomViewerIdentity(() => ({ getItem: () => null, setItem: () => {} }));
    assert.match(identity(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal(identity(), identity());
  } finally {
    if (original) Object.defineProperty(globalThis, 'crypto', original);
    else delete globalThis.crypto;
  }
});
