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
const source = readFileSync(new URL('../src/pages/RoomsPage.tsx', import.meta.url), 'utf8')
  .replace(/import RoomCard from .*?;/, 'const RoomCard = () => null;')
  .replace(/import \{ (roomService|searchHistoryService|favoriteService) \} from .*?;/g, (_, name) => `const ${name} = {};`)
  .replace(/import \{ useFavoriteRoomIds \} from .*?;/, 'const useFavoriteRoomIds = () => ({ favoriteRoomIds: new Set() });')
  .replace(/import \{ useAuth \} from .*?;/, 'const useAuth = () => ({ isAuthenticated: false, user: null });')
  .replace(/import \{ useRoomSearch \} from .*?;/, `const useRoomSearch = (_, nlpQuery) => ({
    rooms: [], totalElements: 0, totalPages: 0, pageSize: 24, pageNumber: 0,
    isLoading: false, isNlpLoading: false, error: '', nlpQuery,
    parsedQuery: nlpQuery ? { district: 'Gò Vấp', maxPrice: 2500000, maxArea: 25,
      excludedAmenities: ['máy lạnh'] } : null,
    retry() {}, goToPage() {}, searchByNlp() {}, clearNlpSearch() {},
  });`)
  .replace(/import ['"][^'"]+\.css['"];?/g, '');
const { outputText } = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
} });
const resolved = outputText.replace(/from ["'](react(?:\/jsx-runtime)?|react-router-dom|lucide-react)["']/g,
  (_, name) => `from ${JSON.stringify(pathToFileURL(require.resolve(name)).href)}`);
const { default: RoomsPage } = await import(`data:text/javascript;base64,${Buffer.from(resolved).toString('base64')}`);
const render = path => renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [path] }, createElement(RoomsPage)));

test('collapsed filters expose a native keyboard-operable button with expanded state', () => {
  const html = render('/rooms');
  assert.match(html, /<button[^>]+class="filter-toggle"[^>]+aria-expanded="false"[^>]+aria-controls="room-filter-fields"/);
  assert.doesNotMatch(html, /id="room-filter-fields"/);
  assert.match(html, /<label[^>]+for="room-ai-query"/);
  assert.match(html, /id="room-ai-query"/);
});

test('a district deep link keeps all filter controls and their accessible labels', () => {
  const html = render('/rooms?district=' + encodeURIComponent('Bình Thạnh'));
  assert.match(html, /aria-expanded="true"/);
  assert.match(html, /id="room-filter-fields"[^>]+role="group"[^>]+aria-label="Bộ lọc tìm phòng"/);
  for (const id of ['room-keyword', 'room-district', 'room-sort']) {
    assert.ok(html.includes(`for="${id}"`));
    assert.ok(html.includes(`id="${id}"`));
  }
  assert.match(html, /Xóa bộ lọc/);
  assert.match(html, /Tiện ích cần có/);
  assert.doesNotMatch(html, /AND logic|FastAPI|Regex Engine/);
  assert.doesNotMatch(html, /<button[^>]*class="filter-toggle"[^>]*>(?:(?!<\/button>).)*<button/s);
});

test('sort and layout controls stay available with the filters closed', () => {
  const html = render('/rooms');
  assert.match(html, /<select id="room-sort"/);
  assert.match(html, /Giá thấp đến cao/);
  assert.match(html, /Giá cao đến thấp/);
  assert.match(html, /aria-label="Dạng lưới"[^>]*aria-pressed="true"/);
  assert.match(html, /aria-label="Dạng danh sách"[^>]*aria-pressed="false"/);
  assert.match(html, /Chưa có phòng trống/);
  assert.doesNotMatch(html, /Xem tất cả phòng/);
});

test('AI criteria show decimal prices, upper area limits and exclusions with a way out of empty results', () => {
  const query = 'phòng Gò Vấp dưới 2,5 triệu, tối đa 25 m² k có máy lạnh';
  const html = render('/rooms?ai=' + encodeURIComponent(query));
  assert.match(html, /Đến 2,5 triệu/);
  assert.match(html, /Đến 25 m²/);
  assert.match(html, /Không có máy lạnh/);
  assert.match(html, /Xóa tìm kiếm/);
  assert.match(html, /Xem tất cả phòng/);
  assert.doesNotMatch(html, /Gợi ý tìm kiếm/);
});
