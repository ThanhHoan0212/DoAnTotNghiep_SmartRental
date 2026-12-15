import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/utils/recentSearches.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { uniqueRecentSearches } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const entry = (id, queryText, time = 1, extra = {}) => ({ id, queryText, searchedAt: new Date(time * 1000).toISOString(), ...extra });

test('repeated prompt clicks show only newest record, regardless of case/whitespace/Unicode', () => {
  const old = entry('old', '  Phòng trọ   Quận 7  ', 1);
  const latest = entry('latest', 'PHÒNG TRỌ QUẬN 7'.normalize('NFD'), 3);
  const other = entry('other', 'Studio Quận 1', 2);
  assert.deepEqual(uniqueRecentSearches([old, other, latest]).map(i => i.id), ['latest', 'other']);
});

test('null, blank and absent optional criteria do not cause duplicate chips', () => {
  assert.equal(uniqueRecentSearches([
    entry('old', undefined, 1, { district: ' Quận 7 ', minPrice: null }),
    entry('new', '', 2, { district: 'quận 7' }),
  ]).length, 1);
});

test('different price ranges and districts remain separate searches', () => {
  const items = [entry('a', 'studio', 1, { district: 'Quận 7', maxPrice: 3000000 }),
    entry('b', 'studio', 2, { district: 'Quận 1', maxPrice: 3000000 }),
    entry('c', 'studio', 3, { district: 'Quận 7', maxPrice: 5000000 })];
  assert.equal(uniqueRecentSearches(items).length, 3);
});

test('ten unique choices are returned without mutating loaded history', () => {
  const items = Array.from({ length: 12 }, (_, i) => entry(String(i), `query ${i}`, i + 1));
  const original = structuredClone(items);
  assert.equal(uniqueRecentSearches(items).length, 10);
  assert.deepEqual(items, original);
});

test('history preserves mode, area, excluded amenities, and sorting while ignoring ID order', () => {
  const options = { mode: 'MANUAL', minArea: 20, amenityIds: [1, 3], excludedAmenityIds: [2], sortBy: 'price' };
  const rows = [{}, {mode: 'AI'}, {minArea: 25}, {excludedAmenityIds: []}, {sortBy: 'area'}, {amenityIds:[3,1]}]
    .map((change, i) => entry(i, 'Gò Vấp', i + 1, { ...options, ...change }));
  assert.deepEqual(uniqueRecentSearches(rows).map(i => i.id), [5, 4, 3, 2, 1]);
});
