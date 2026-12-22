import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('../src/services/adminFormat.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { rentalTime } = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));
const period = { startDate: '2024-02-28', endDate: '2024-08-28', activatedAt: '2024-02-21T05:00:00Z' };

test('a signed contract can start later, with day boundaries in Vietnam', () => {
  assert.equal(rentalTime(period, new Date('2024-02-27T16:59:59Z')).duration, 'Chưa đến ngày thuê');
  assert.equal(rentalTime(period, new Date('2024-02-27T17:00:00Z')).duration, 'Bắt đầu hôm nay');
  assert.equal(rentalTime(period, new Date('2024-02-28T17:00:00Z')).duration, 'Đã thuê 1 ngày');
});

test('elapsed days include leap days and use the agreed early end date', () => {
  const early = { ...period, agreedEndDate: '2024-03-02' };
  assert.deepEqual(rentalTime(early, new Date('2024-03-01T12:00:00Z')), {
    start: '28/02/2024', end: '02/03/2024', duration: 'Đã thuê 2 ngày',
  });
  assert.equal(rentalTime(early, new Date('2024-03-01T17:00:00Z')).duration, 'Đã kết thúc');
});

test('normal contracts cover the final day and stop accruing afterward', () => {
  assert.equal(rentalTime(period, new Date('2024-08-28T16:59:59Z')).duration, 'Đã thuê 182 ngày');
  assert.equal(rentalTime(period, new Date('2024-08-28T17:00:00Z')).duration, 'Đã kết thúc');
});
