import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/utils/invoiceBilling.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { summarizeInvoices, defaultInvoiceDueDate, billingWindow } = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));

test('billing months are inclusive in Vietnam, including the December to January rollover', () => {
  const window = billingWindow('2026-11-30T17:00:00Z', new Date('2027-01-31T16:59:59Z'));
  assert.deepEqual(window.periods, ['2027-01', '2026-12']);
  assert.equal(window.minDate, '2026-12-01');
  assert.equal(window.maxDate, '2027-01-31');
});

test('a contract created this month can only bill this month, including leap years', () => {
  const now = new Date('2028-02-22T00:00:00Z');
  const window = billingWindow('2028-02-19T00:00:00Z', now);
  assert.deepEqual(window.periods, ['2028-02']);
  assert.equal(window.maxDate, '2028-02-29');
  for (const date of [undefined, 'not-a-date', '2028-03-01']) {
    assert.deepEqual(billingWindow(date, now).periods, []);
  }
});

test('invoice counters span all pages and use recorded receipts for legacy payments', () => {
  const totals = {
    ISSUED: { count: 1, billed: 2000000, received: 0 },
    OVERDUE: { count: 1, billed: 2450000, received: 0 },
    PAID: { count: 1, billed: 3500000, received: 3500000 },
    REVIEW: { count: 1, billed: 2450000, received: 1000000 },
    CANCELLED: { count: 50, billed: 95000000, received: 0 },
  };
  assert.deepEqual(summarizeInvoices(totals), { count: 54, pendingAmount: 2000000, receivedAmount: 4500000 });
});

test('empty results and drafts do not add to the amount due or collected', () => {
  assert.deepEqual(summarizeInvoices({}), { count: 0, pendingAmount: 0, receivedAmount: 0 });
  assert.deepEqual(summarizeInvoices({ DRAFT: { count: 1, billed: 500000, received: 0 } }),
    { count: 1, pendingAmount: 0, receivedAmount: 0 });
});

test('due date uses the next billing month without shifting back a day in Vietnam', () => {
  assert.equal(defaultInvoiceDueDate(2026, 12), '2027-01-05');
  assert.equal(defaultInvoiceDueDate(2026, 10, 15), '2026-11-15');
  assert.equal(defaultInvoiceDueDate(2026, 1, 31), '2026-02-28');
  assert.equal(defaultInvoiceDueDate(2028, 1, 31), '2028-02-29');
  assert.equal(defaultInvoiceDueDate(0, 1), '');
});
