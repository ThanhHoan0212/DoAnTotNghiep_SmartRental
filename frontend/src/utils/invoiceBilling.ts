import type { InvoiceTotals } from '../types/invoice';

const vietnamMonth = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit',
});

function monthKey(date: Date) {
  const parts = vietnamMonth.formatToParts(date);
  return parts.find(part => part.type === 'year')!.value + '-' + parts.find(part => part.type === 'month')!.value;
}

export function billingWindow(createdAt?: string, now = new Date()) {
  const created = createdAt ? new Date(createdAt) : null;
  const last = monthKey(now);
  const createdMonth = created && Number.isFinite(created.getTime()) ? monthKey(created) : '';
  const first = createdMonth && createdMonth < '2020-01' ? '2020-01' : createdMonth;
  const [year, month] = last.split('-').map(Number);
  const periods: string[] = [];
  if (first && first <= last) {
    const cursor = new Date(Date.UTC(year, month - 1, 1));
    while (cursor.toISOString().slice(0, 7) >= first) {
      periods.push(cursor.toISOString().slice(0, 7));
      cursor.setUTCMonth(cursor.getUTCMonth() - 1);
    }
  }
  return { periods, first, last, minDate: first && first + '-01',
    maxDate: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10) };
}

export function billingLabel(period: string) {
  return period.slice(5) + '/' + period.slice(0, 4);
}

// Billing months are 1-based. Build the next month's date without converting local midnight to UTC.
export function defaultInvoiceDueDate(year: number, month: number, dueDay = 5) {
  if (!Number.isInteger(year) || year < 2020 || year > 9999) return '';
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(lastDay, dueDay || 5);
  return new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
}

export function summarizeInvoices(totals: InvoiceTotals = {}) {
  return {
    count: Object.values(totals).reduce((sum, row) => sum + row.count, 0),
    pendingAmount: totals.ISSUED?.billed ?? 0,
    receivedAmount: (totals.PAID?.received ?? 0) + (totals.REVIEW?.received ?? 0),
  };
}
