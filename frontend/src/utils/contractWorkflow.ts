import type { Contract } from '../types/contract';

export function canSignContract(contract: Contract, userId?: string, now = Date.now()) {
  if (!userId || contract.status !== 'AWAITING_SIGNATURES' || !contract.depositPaidAt) return false;
  if (contract.closureRequests?.some(r => r.status === 'PENDING' || r.status === 'ACCEPTED')) return false;
  if (contract.signatureDeadline && new Date(contract.signatureDeadline).getTime() <= now) return false;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  if (contract.endDate < today) return false;
  return userId === contract.tenantId ? !contract.tenantSignedAt : userId === contract.landlordId && !contract.landlordSignedAt;
}

export function validDeposit(amount: number) {
  return Number.isSafeInteger(amount) && amount >= 5000 && amount <= 9999999999;
}
