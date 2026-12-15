import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/utils/myRooms.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { loadMyRooms, selectMyRooms, roomLabels } = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));

const room = (id, status, price, viewCount) => ({
  id, status, title: 'Phòng có cửa sổ', address: '5 Đường số 7', district: 'Gò Vấp', price, viewCount,
});
const rooms = [
  room('a', 'APPROVED', 2300000, 2),
  room('b', 'HIDDEN', 3000000, 10),
  { ...room('c', 'RENTED', 1200000, 10), district: 'Quận 3' },
];

test('inventory spans API pages, deduplicates by ID, and includes all six statuses', async () => {
  const pages = [rooms.slice(0, 2), rooms.slice(1)];
  const result = await loadMyRooms(async ({ page }) => ({ content: pages[page], totalPages: 2 }), new AbortController().signal);
  assert.deepEqual(result, rooms);
  const all = ['APPROVED', 'REJECTED', 'PENDING', 'HIDDEN', 'RESERVED', 'RENTED'].map((s, i) => room(i, s, 1, 0));
  const { counts } = selectMyRooms(all, '', 'ALL', 'recent');
  assert.equal(counts.ALL, 6);
  for (const { status } of all) {
    assert.ok(roomLabels[status]);
    assert.equal(counts[status], 1);
  }
});

test('failed or superseded requests never return an incomplete list as valid', async () => {
  const c = new AbortController();
  await assert.rejects(loadMyRooms(async ({ page }) => {
    if (page) throw new Error('offline');
    return { content: rooms, totalPages: 2 };
  }, c.signal), /offline/);
  let calls = 0;
  await assert.rejects(loadMyRooms(async () => {
    calls++;
    c.abort();
    return { content: rooms, totalPages: 2 };
  }, c.signal), { name: 'AbortError' });
  assert.equal(calls, 1);
});

test('Vietnamese words match across address, district and title; counts remain independent of the tab', () => {
  const { counts, matches } = selectMyRooms(rooms, '  GO vap, DUONG cửa so ', 'HIDDEN', 'recent');
  assert.deepEqual(matches.map(r => r.id), ['b']);
  assert.deepEqual(counts, { ALL: 2, APPROVED: 1, HIDDEN: 1 });
  assert.equal(selectMyRooms(rooms, 'Thủ Đức', 'ALL', 'recent').matches.length, 0);
});

test('sort by price or views keeps ties stable and does not change newest order', () => {
  const ids = order => selectMyRooms(rooms, '', 'ALL', order).matches.map(r => r.id);
  assert.deepEqual(ids('low'), ['c', 'a', 'b']);
  assert.deepEqual(ids('high'), ['b', 'a', 'c']);
  assert.deepEqual(ids('views'), ['b', 'c', 'a']);
  assert.deepEqual(ids('recent'), ['a', 'b', 'c']);
});
