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
  .replace(/import \{ useAuth \} from .*?;/, 'const useAuth = () => ({ isAuthenticated: false, user: null });')
  .replace(/import \{ useRoomSearch \} from .*?;/, `const useRoomSearch = () => ({
    rooms: [], totalElements: 0, totalPages: 0, pageSize: 24, pageNumber: 0,
    isLoading: false, isNlpLoading: false, error: '', nlpQuery: '', parsedQuery: null,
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
