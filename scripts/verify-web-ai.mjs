import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const backend = process.env.BACKEND_URL || 'http://localhost:8080/api/v1';
const ai = process.env.AI_URL || 'http://127.0.0.1:8000';
async function request(path, body) {
  const response = await fetch(backend + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(response.status, 200, `${path}: HTTP ${response.status}`);
  const result = await response.json();
  assert.equal(result.success, true, `${path}: unsuccessful response`);
  return result.data;
}

const health = await fetch(ai + '/health', { signal: AbortSignal.timeout(5000) });
assert.equal(health.status, 200);
assert.equal((await health.json()).status, 'ok');
console.log('PASS: AI health');

const catalog = await request('/rooms?page=0&size=100');
assert.ok(catalog.content.length > 0, 'The database must contain public rooms');
const rooms = new Map(catalog.content.map(room => [room.id, room]));
const recommendations = await request('/ai/recommendations?limit=3');
const ids = recommendations.recommended_room_ids;
assert.ok(Array.isArray(ids));
assert.equal(new Set(ids).size, ids.length);
for (const id of ids) {
  const detail = await request(`/rooms/${encodeURIComponent(id)}`);
  assert.equal(detail.status, 'APPROVED');
}
console.log(`PASS: recommendations use ${ids.length} real, available DB rooms`);

const parsed = await request('/rooms/search/nlp', { queryText: 'tìm phòng quận 7 dưới 5 triệu', page: 0, size: 24 });
assert.equal(parsed.parsedQuery.source, 'AI_SERVICE');
assert.equal(parsed.parsedQuery.district, 'Quận 7');
assert.equal(parsed.parsedQuery.maxPrice, 5000000);
assert.ok(parsed.results.content.every(room => room.price <= 5000000));
console.log('PASS: frontend NLP API -> backend -> authenticated AI -> DB filters');

const sessionId = `integration-${randomUUID()}`;
const chat = message => request('/ai/chatbot/message', { sessionId, message });
const answer = await chat('Hiện trong trang đang có phòng trọ nào rẻ ở Gò Vấp?');
assert.equal(answer.intent, 'search_new_room');
const suggestions = answer.suggested_rooms || [];
assert.ok(Array.isArray(suggestions));
if (catalog.content.some(room => room.status === 'APPROVED' && /Gò Vấp/i.test(room.district))) {
  assert.ok(suggestions.length > 0, 'Available Go Vap rooms must appear in chatbot results');
}
let previous = 0;
for (const suggestion of suggestions) {
  const id = suggestion.room_id;
  const room = rooms.get(id) || await request(`/rooms/${encodeURIComponent(id)}`);
  assert.equal(room.status, 'APPROVED');
  assert.match(room.district, /Gò Vấp/i);
  assert.equal(suggestion.price, room.price);
  assert.ok(suggestion.price >= previous, 'Cheap rooms must be ordered by real price');
  previous = suggestion.price;
}
const cheaper = await chat('Dưới 3 triệu thôi');
assert.equal(cheaper.intent, 'search_new_room');
for (const room of cheaper.suggested_rooms || []) {
  assert.ok(room.price <= 3000000);
  assert.match((rooms.get(room.room_id) || await request(`/rooms/${room.room_id}`)).district, /Gò Vấp/i);
}
const history = await request(`/ai/chatbot/history/${sessionId}`);
assert.ok(Array.isArray(history) && history.length >= 4);
console.log('PASS: Go Vap chatbot search, follow-up budget, real UUIDs and session history');

const switchSession = `topic-switch-${randomUUID()}`;
const switchTopic = message => request('/ai/chatbot/message', { sessionId: switchSession, message });
assert.equal((await switchTopic('Giá điện tại Quận 7 thế nào?')).intent, 'ask_electricity');
const rentalAnswer = await switchTopic('trọ rẻ nhất ở bình thạnh');
assert.equal(rentalAnswer.intent, 'search_new_room');
assert.equal(rentalAnswer.entities.district, 'Bình Thạnh');
assert.deepEqual(rentalAnswer.sources, []);
const binhThanhRooms = catalog.content.filter(room => room.status === 'APPROVED' && /Bình Thạnh/i.test(room.district));
if (binhThanhRooms.length > 0) {
  assert.ok(rentalAnswer.suggested_rooms.length > 0);
  const lowest = Math.min(...binhThanhRooms.map(room => room.price));
  for (const room of rentalAnswer.suggested_rooms) {
    assert.equal(room.price, lowest);
    assert.match(room.district, /Bình Thạnh/i);
  }
}
console.log('PASS: electricity conversation switches to cheapest Binh Thanh rental search');

const prediction = await request('/ai/price-prediction?district=' + encodeURIComponent('Quận 7'));
assert.ok(Number.isFinite(prediction.current_avg_price) && prediction.current_avg_price > 0);
assert.ok(Number.isFinite(prediction.predicted_next_month) && prediction.predicted_next_month > 0);
assert.ok(prediction.data_source);
assert.match(prediction.observed_month, /^\d{4}-\d{2}$/);
assert.match(prediction.forecast_month, /^\d{4}-\d{2}$/);
const [year, month] = prediction.observed_month.split('-').map(Number);
const next = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 7);
assert.equal(prediction.forecast_month, next);
const overview = await request('/ai/price-prediction/market-overview');
assert.ok(overview.districts.length > 0);
assert.ok(Number.isFinite(Date.parse(overview.generated_at)));
assert.ok(overview.data_source);
console.log(`PASS: forecast period ${prediction.forecast_month}, data source ${prediction.data_source}, valid overview timestamp`);

const protectedResponse = await fetch(backend + `/rooms/${catalog.content[0].id}/moderation`, { signal: AbortSignal.timeout(5000) });
assert.ok([401, 403].includes(protectedResponse.status));
console.log('PASS: moderation results require authorization');
console.log('All web/backend/AI smoke checks passed. No database records were created or changed.');
