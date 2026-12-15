import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/utils/roomLists.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { loadFavoritePage, watchRoomList } = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));

test('the last saved room disappears on page two while twelve saves remain on page one', async () => {
  const calls = [];
  const items = Array.from({ length: 12 }, (_, id) => ({ id }));
  const result = await loadFavoritePage(async (page, size) => {
    calls.push([page, size]);
    return { pageNumber: page, totalPages: 1, totalElements: 12, content: page ? [] : items };
  }, 1);
  assert.deepEqual(calls, [[1, 12], [0, 12]]);
  assert.equal(result.pageNumber, 0);
  assert.deepEqual(result.content, items);
});

test('no remaining saves resets the page without fetching again and errors stay distinct from zero', async () => {
  const result = await loadFavoritePage(async page => {
    assert.equal(page, 2);
    return { pageNumber: page, totalElements: 0, totalPages: 0, content: [] };
  }, 2);
  assert.equal(result.pageNumber, 0);
  await assert.rejects(loadFavoritePage(async () => { throw new Error('offline'); }, 0), /offline/);
});

test('room list refresh skips hidden tabs and in-flight requests, discards late data on account change', async t => {
  const events = new Map();
  const listeners = {
    addEventListener: (name, fn) => events.set(name, fn),
    removeEventListener: name => events.delete(name),
  };
  globalThis.document = { ...listeners, hidden: false };
  globalThis.window = {
    ...listeners,
    setInterval(fn, ms) { assert.equal(ms, 15000); events.set('tick', fn); return 7; },
    clearInterval(id) { assert.equal(id, 7); events.delete('tick'); },
  };
  t.after(() => { delete globalThis.document; delete globalThis.window; });
  const pending = [];
  const results = [];
  const stop = watchRoomList(() => new Promise(resolve => pending.push(resolve)), value => results.push(value), assert.fail);
  await events.get('focus')();
  assert.equal(pending.length, 1);
  pending.shift()('APPROVED');
  await new Promise(resolve => setImmediate(resolve));
  document.hidden = true;
  await events.get('tick')();
  assert.equal(pending.length, 0);
  document.hidden = false;
  const returned = events.get('visibilitychange')();
  pending.shift()('RESERVED');
  await returned;
  const late = events.get('tick')();
  stop();
  pending.shift()('from previous account');
  await late;
  assert.deepEqual(results, ['APPROVED', 'RESERVED']);
  assert.equal(events.size, 0);
});
