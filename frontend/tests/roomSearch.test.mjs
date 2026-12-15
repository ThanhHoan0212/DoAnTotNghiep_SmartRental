import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/utils/roomSearch.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { loadRoomSearchPage } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const page = { content: [{ id: 'room-25', status: 'APPROVED' }], pageNumber: 1, pageSize: 24, totalElements: 35, totalPages: 2, isLast: true };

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

test('sorting AI results preserves the original phrase and page', async () => {
  const phrase = 'phòng trọ Gò Vấp không có máy lạnh';
  const sort = { sortBy: 'price', sortDirection: 'asc' };
  const result = await loadRoomSearchPage({
    searchByNlp: async (...args) => {
      assert.deepEqual(args, [phrase, 1, 24, sort]);
      return { results: page, parsedQuery: { originalQuery: phrase } };
    },
  }, sort, phrase, 1, 24);
  assert.equal(result.page, page);
});

test('manual and NLP searches never display unavailable listings from a mixed page', async () => {
  const mixed = { ...page, pageNumber: 0, totalElements: 4, totalPages: 1, isLast: true,
    content: ['RESERVED', 'APPROVED', 'RENTED', 'HIDDEN'].map(status => ({ id: status, status })) };
  const client = { searchRooms: async () => mixed, searchByNlp: async () => ({ results: mixed, parsedQuery: {} }) };
  for (const phrase of ['', 'phòng Gò Vấp']) {
    const result = await loadRoomSearchPage(client, {}, phrase, 0, 24);
    assert.deepEqual(result.page.content.map(r => r.id), ['APPROVED']);
    assert.equal(result.page.totalElements, 1);
  }
});

test('an open NLP page refreshes with the exact applied filters and drops a newly reserved room', async () => {
  const phrase = 'phòng Quận 1 hoặc Quận 3 không có máy lạnh';
  const appliedFilters = { districts: ['Quận 1', 'Quận 3'], excludedAmenityIds: [2], sortBy: 'price', sortDirection: 'asc' };
  let parses = 0;
  const client = {
    searchByNlp: async () => { parses++; return { results: page, parsedQuery: { originalQuery: phrase }, appliedFilters }; },
    searchRooms: async filters => {
      assert.deepEqual(filters, { ...appliedFilters, page: 1, size: 24 });
      return { ...page, content: [], totalElements: 24, totalPages: 1 };
    },
  };
  const first = await loadRoomSearchPage(client, {}, phrase, 1, 24);
  const fresh = await loadRoomSearchPage(client, {}, phrase, 1, 24, first);
  assert.equal(parses, 1);
  assert.equal(fresh.parsedQuery.originalQuery, phrase);
  assert.deepEqual(fresh.page.content, []);
  assert.equal(fresh.page.totalPages, 1);
});
