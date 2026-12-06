export function formatCurrency(value?: number | null) {
  if (value == null || Number.isNaN(value)) return 'Thỏa thuận';
  return `${new Intl.NumberFormat('vi-VN').format(value)} đ/tháng`;
}

export function formatCompactPrice(value?: number | null) {
  if (value == null || Number.isNaN(value)) return 'Thỏa thuận';
  if (value >= 1_000_000) return `${(value / 1_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} triệu/tháng`;
  return `${new Intl.NumberFormat('vi-VN').format(value)} đ/tháng`;
}
