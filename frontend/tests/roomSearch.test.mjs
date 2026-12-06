import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/utils/roomSearch.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { loadRoomSearchPage } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const page = { content: [{ id: 'room-25' }], pageNumber: 1, pageSize: 24, totalElements: 35, totalPages: 2, isLast: true };

test('manual pagination preserves every filter and uses the selected page', async () => {
  const filters = { district: 'Bình Thạnh', keyword: 'ban công', minPrice: 2000000, maxPrice: 5000000, minArea: 20, amenityIds: [1, 8], sortBy: 'price', sortDirection: 'asc' };
  const result = await loadRoomSearchPage({
    searchRooms: async request => { assert.deepEqual(request, { ...filters, page: 1, size: 24 }); return page; },
    searchByNlp: async () => { throw new Error('Unexpected NLP search'); },
  }, filters, '', 1, 24);
  assert.deepEqual(result, { page, parsedQuery: null });
});

test('NLP pagination repeats the committed query with the correct page and metadata', async () => {
  const query = 'phòng trọ dưới 5 triệu';
  const parsedQuery = { originalQuery: query, maxPrice: 5000000, source: 'AI_SERVICE' };
  const result = await loadRoomSearchPage({
    searchRooms: async () => { throw new Error('Unexpected manual fallback'); },
    searchByNlp: async (...args) => { assert.deepEqual(args, [query, 1, 24]); return { results: page, parsedQuery }; },
  }, {}, query, 1, 24);
  assert.deepEqual(result, { page, parsedQuery });
});

test('NLP failure surfaces an error instead of silently showing unrelated manual results', async () => {
  let manualCalls = 0;
  await assert.rejects(loadRoomSearchPage({
    searchRooms: async () => { manualCalls++; return page; },
    searchByNlp: async () => { throw new Error('AI service unavailable'); },
  }, {}, 'phòng có gác', 0, 24), /AI service unavailable/);
  assert.equal(manualCalls, 0);
});

test('a failed manual search is distinct from a successful empty result', async () => {
  const client = { searchRooms: async () => { throw new Error('Không thể kết nối máy chủ'); }, searchByNlp: async () => {} };
  await assert.rejects(loadRoomSearchPage(client, {}, '', 0, 24), /Không thể kết nối/);
  const empty = { ...page, content: [], pageNumber: 0, totalElements: 0, totalPages: 0 };
  const result = await loadRoomSearchPage({ ...client, searchRooms: async () => empty }, {}, '', 0, 24);
  assert.equal(result.page.totalElements, 0);
  assert.deepEqual(result.page.content, []);
});
