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
const locationUrl = compile(readFileSync(new URL('../src/utils/roomLocation.ts', import.meta.url), 'utf8'));
const { formatRoomAddress, getGoogleMapsUrl } = await import(locationUrl);
const component = readFileSync(new URL('../src/components/RoomLocation.tsx', import.meta.url), 'utf8')
  .replace("'../utils/roomLocation'", JSON.stringify(locationUrl));
const { default: RoomLocation } = await import(compile(component));
const room = { title: 'Phòng gần đại học', address: ' 12/3 Đường số 4 ', ward: 'Phường 25', district: 'Bình Thạnh', city: 'Hồ Chí Minh' };

test('address includes street, ward, district and city without invented defaults', () => {
  assert.equal(formatRoomAddress(room), '12/3 Đường số 4, Phường 25, Bình Thạnh, Hồ Chí Minh');
  assert.equal(formatRoomAddress({ address: ' 12 Nguyễn Trãi ', ward: '', district: null }), '12 Nguyễn Trãi');
  assert.equal(formatRoomAddress({}), '');
});

test('Maps uses encoded full address when no coordinates are available', () => {
  const location = { ...room, address: '12/3 Đường A & B #2' };
  const url = new URL(getGoogleMapsUrl(location));
  assert.equal(url.origin + url.pathname, 'https://www.google.com/maps/search/');
  assert.equal(url.searchParams.get('api'), '1');
  assert.equal(url.searchParams.get('query'), formatRoomAddress(location));
  assert.equal([...url.searchParams].length, 2);
});

test('Maps prefers valid coordinates and accepts zero latitude or longitude', () => {
  for (const [latitude, longitude] of [[10.8012, 106.7146], [0, 106], [10, 0], [-90, -180], [90, 180]]) {
    const url = new URL(getGoogleMapsUrl({ ...room, latitude, longitude }));
    assert.equal(url.searchParams.get('query'), `${latitude},${longitude}`);
  }
});

test('incomplete, non-finite or out-of-range coordinates fall back to address', () => {
  for (const coordinates of [
    { latitude: 10 }, { longitude: 106 }, { latitude: null, longitude: 106 },
    { latitude: 91, longitude: 106 }, { latitude: 10, longitude: -181 },
    { latitude: NaN, longitude: 106 }, { latitude: 10, longitude: Infinity },
    { latitude: '10', longitude: '106' },
  ]) {
    assert.equal(new URL(getGoogleMapsUrl({ ...room, ...coordinates })).searchParams.get('query'), formatRoomAddress(room));
  }
});

test('missing location has no misleading Maps link', () => {
  assert.equal(getGoogleMapsUrl({}), null);
  const html = renderToStaticMarkup(createElement(RoomLocation, { room: { title: 'Phòng mới' } }));
  assert.match(html, /Chưa cập nhật địa chỉ/);
  assert.doesNotMatch(html, /href=/);
});

test('search cards link the address to Maps once, including coordinates-only listings', () => {
  const html = renderToStaticMarkup(createElement(RoomLocation, { room, variant: 'search' }));
  assert.equal(html.match(/<a /g)?.length, 1);
  assert.ok(html.includes(formatRoomAddress(room)));
  assert.match(html, /target="_blank" rel="noopener noreferrer"/);
  const coordinatesOnly = { title: room.title, latitude: 10, longitude: 106 };
  const link = renderToStaticMarkup(createElement(RoomLocation, { room: coordinatesOnly, variant: 'search' }));
  assert.match(link, /query=10%2C106/);
  assert.match(link, /Xem trên Google Maps/);
});

test('card and detail show full address with a safe, accessible external Maps link', () => {
  for (const variant of ['card', 'detail']) {
    const html = renderToStaticMarkup(createElement(RoomLocation, { room, variant }));
    assert.ok(html.includes(formatRoomAddress(room)));
    assert.match(html, /Xem trên Google Maps/);
    assert.match(html, /target="_blank"/);
    assert.match(html, /rel="noopener noreferrer"/);
    assert.match(html, /aria-label="Xem Phòng gần đại học trên Google Maps \(mở tab mới\)"/);
  }
});
