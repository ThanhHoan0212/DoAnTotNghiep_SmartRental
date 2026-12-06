import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source = readFileSync(new URL('../src/utils/contractWorkflow.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { canSignContract, validDeposit } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const now = Date.parse('2026-12-03T08:00:00Z');
const contract = { status: 'AWAITING_SIGNATURES', tenantId: 'tenant', landlordId: 'owner', depositPaidAt: '2026-12-03T07:00:00Z',
  endDate: '2027-03-01', signatureDeadline: '2026-12-06T07:00:00Z' };

test('only an unsigned party can sign an eligible contract', () => {
  assert.equal(canSignContract(contract, 'tenant', now), true);
  assert.equal(canSignContract(contract, 'owner', now), true);
  assert.equal(canSignContract(contract, 'admin', now), false);
  assert.equal(canSignContract({ ...contract, tenantSignedAt: '2026-12-03T07:30:00Z' }, 'tenant', now), false);
});
test('closure, cancellation, expiry and deadline block signing', () => {
  for (const status of ['SIGNING_EXPIRED', 'CANCELLED', 'ACTIVE', 'EXPIRED', 'PENDING']) {
    assert.equal(canSignContract({ ...contract, status }, 'tenant', now), false);
  }
  assert.equal(canSignContract({ ...contract, signatureDeadline: '2026-12-03T08:00:00Z' }, 'tenant', now), false);
  for (const status of ['PENDING', 'ACCEPTED']) {
    assert.equal(canSignContract({ ...contract, closureRequests: [{ status }] }, 'owner', now), false);
  }
});
test('lease end uses Vietnamese calendar date', () => {
  assert.equal(canSignContract({ ...contract, endDate: '2026-12-03' }, 'tenant', now), true);
  assert.equal(canSignContract({ ...contract, endDate: '2026-12-02' }, 'tenant', now), false);
});
test('deposit validation agrees with the payment gateway limits', () => {
  for (const amount of [0, -1, 4999, 5000.5, NaN, Infinity, 10000000000]) assert.equal(validDeposit(amount), false);
  for (const amount of [5000, 4000000, 9999999999]) assert.equal(validDeposit(amount), true);
});
