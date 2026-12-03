import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/utils/homeRecommendations.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { getRecommendationPresentation, getRecommendedRoomReasons, getRecommendedRoomIds, resolveHomeRecommendations } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const room = id => ({ id, status: 'APPROVED', title: `Room ${id}` });
const page = (content, pageNumber, totalPages) => ({ content, pageNumber, pageSize: 2, totalElements: 2 * totalPages, totalPages, isLast: pageNumber + 1 === totalPages });

test('normalizes backend items and legacy recommendations, including string UUIDs', () => {
  assert.deepEqual(getRecommendedRoomIds({ items: [{ room_id: 'b0000000-0000-0000-0000-000000000001' }, { room_id: 12 }], strategy: 'content_based' }), ['b0000000-0000-0000-0000-000000000001', '12']);
  assert.deepEqual(getRecommendedRoomIds({ recommendations: [{ room_id: 'r2' }, { room_id: 'r1' }], strategy: 'content_based' }), ['r2', 'r1']);
});

test('canonical ranked IDs take precedence over detail item order and duplicates are removed', () => {
  assert.deepEqual(getRecommendedRoomIds({ recommended_room_ids: ['r3', 'r2', 'r3'], items: [{ room_id: 'r2' }, { room_id: 'r3' }], strategy: 'content_based' }), ['r3', 'r2']);
});

test('resolves matches outside the first catalog page in AI order, never substitutes first rooms', async () => {
  const requests = [];
  const pages = [page([room('unrelated'), room('r2')], 0, 3), page([room('r3'), room('other')], 1, 3)];
  const result = await resolveHomeRecommendations({ recommended_room_ids: ['r3', 'r2'], strategy: 'content_based' }, async index => {
    requests.push(index);
    return pages[index];
  });
  assert.deepEqual(requests, [0, 1]);
  assert.deepEqual(result.rooms.map(item => item.id), ['r3', 'r2']);
  assert.equal(result.status, 'ready');
});

test('missing or private recommendations do not become unrelated featured rooms', async () => {
  const result = await resolveHomeRecommendations({ items: [{ room_id: 'missing' }, { room_id: 'hidden' }], strategy: 'content_based' }, async () => page([room('unrelated'), { ...room('hidden'), status: 'HIDDEN' }], 0, 1));
  assert.equal(result.status, 'unmatched');
  assert.deepEqual(result.rooms, []);
});

test('empty recommendations and unavailable AI fallback remain distinct and skip catalog requests', async () => {
  const unexpectedLoad = () => { throw new Error('Catalog should not be loaded'); };
  const empty = await resolveHomeRecommendations({ items: [], strategy: 'cold_start_popular' }, unexpectedLoad);
  const unavailable = await resolveHomeRecommendations({ items: [], strategy: 'default_fallback' }, unexpectedLoad);
  assert.equal(empty.status, 'empty');
  assert.equal(unavailable.status, 'unavailable');
});

test('catalog connection failures propagate instead of reporting no matching AI rooms', async () => {
  await assert.rejects(resolveHomeRecommendations({ recommended_room_ids: ['r1'], strategy: 'content_based' }, async () => { throw new Error('Network unavailable'); }), /Network unavailable/);
});

test('reason aliases attach to the correct room without changing the canonical AI order', async () => {
  const response = {
    recommended_room_ids: ['r3', 'r2'], strategy: 'content_based',
    items: [{ room_id: 'r2', reason: '  Cùng khu vực với phòng đã lưu.  ' }],
    recommendations: [{ room_id: 'r3', reason: 'Mức giá gần với các phòng đã xem.' }, { room_id: 'r2', reason: 'Do not override primary alias' }],
  };
  assert.deepEqual(getRecommendedRoomReasons(response), { r2: 'Cùng khu vực với phòng đã lưu.', r3: 'Mức giá gần với các phòng đã xem.' });
  const result = await resolveHomeRecommendations(response, async () => page([room('r2'), room('r3')], 0, 1));
  assert.deepEqual(result.rooms.map(item => item.id), ['r3', 'r2']);
  assert.equal(result.reasons.r3, 'Mức giá gần với các phòng đã xem.');
  assert.equal(result.reasons.r2, 'Cùng khu vực với phòng đã lưu.');
});

test('rented or reserved rooms are not shown as currently available AI suggestions', async () => {
  const result = await resolveHomeRecommendations({ recommended_room_ids: ['r1', 'r2', 'r3'], strategy: 'cold_start_available' }, async () =>
    page([{ ...room('r1'), status: 'RENTED' }, { ...room('r2'), status: 'RESERVED' }, room('r3')], 0, 1));
  assert.deepEqual(result.rooms.map(item => item.id), ['r3']);
});

test('cold-start labels do not claim personalization or confidence percentages', () => {
  const coldStart = getRecommendationPresentation('cold_start_available');
  assert.equal(coldStart.heading, 'Gợi ý phòng đang còn trống');
  assert.match(coldStart.description, /Lưu những phòng/);
  assert.doesNotMatch(JSON.stringify(coldStart), /%|xác suất|độ tin cậy|sở thích của bạn/);
  const personalized = getRecommendationPresentation('content_based');
  assert.equal(personalized.heading, 'Phòng phù hợp với bạn');
  assert.match(personalized.description, /đã lưu hoặc xem/);
});
