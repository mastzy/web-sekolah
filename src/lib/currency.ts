export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(safe);
}

export function parseRupiah(raw: string): number {
  const cleaned = raw.replace(/[^\d-]/g, '');
  if (!cleaned || cleaned === '-') return 0;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function calculateLateFee(params: {
  principalAmount: number;
  daysLate: number;
  dailyRatePct?: number;
  maxCapPct?: number;
}): number {
  const principal = Math.max(0, params.principalAmount);
  const days = Math.max(0, Math.floor(params.daysLate));
  if (principal === 0 || days === 0) return 0;
  const dailyRatePct = params.dailyRatePct ?? 0.5;
  const maxCapPct = params.maxCapPct ?? 20;
  const rawFee = principal * (dailyRatePct / 100) * days;
  const cap = principal * (maxCapPct / 100);
  return Math.round(Math.min(rawFee, cap));
}

export function calculateInstallmentRemaining(params: {
  totalAmount: number;
  paidAmounts: number[];
}): number {
  const total = Math.max(0, params.totalAmount);
  const paid = params.paidAmounts.reduce(
    (sum, item) => sum + (Number.isFinite(item) && item > 0 ? item : 0),
    0
  );
  return Math.max(0, Math.round(total - paid));
}
