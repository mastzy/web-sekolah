export const WIB_TIMEZONE = 'Asia/Jakarta';

const wibDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: WIB_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Returns today's calendar date (`YYYY-MM-DD`) in `Asia/Jakarta` (WIB).
 */
export function getTodayWIBIso(now: Date = new Date()): string {
  return wibDateFormatter.format(now);
}

/**
 * Adds `days` (positive or negative) to a `YYYY-MM-DD` calendar date string.
 */
export function addDaysWIBIso(baseIso: string, days: number): string {
  const clean = baseIso.slice(0, 10);
  const baseMs = Date.parse(`${clean}T00:00:00Z`);
  if (Number.isNaN(baseMs)) {
    return getTodayWIBIso(new Date(Date.now() + days * 86400000));
  }
  return new Date(baseMs + days * 86400000).toISOString().slice(0, 10);
}

/**
 * Computes whole calendar-day difference (`toIso - fromIso`) without timezone drift.
 */
export function daysDiffWIB(fromIso: string, toIso: string): number {
  const fromMs = Date.parse(`${fromIso.slice(0, 10)}T00:00:00Z`);
  const toMs = Date.parse(`${toIso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(fromMs) || Number.isNaN(toMs)) return 0;
  return Math.floor((toMs - fromMs) / 86400000);
}

function toSafeDate(value: string | Date): Date {
  if (value instanceof Date) return value;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}T00:00:00+07:00`);
  }
  return new Date(value);
}

export function formatDateWIB(
  value: string | Date,
  options: Intl.DateTimeFormatOptions = {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }
): string {
  const d = toSafeDate(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', { ...options, timeZone: WIB_TIMEZONE });
}

export function formatTimeWIB(
  value: string | Date,
  options: Intl.DateTimeFormatOptions = {
    hour: '2-digit',
    minute: '2-digit',
  }
): string {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '--:--';
  return d.toLocaleTimeString('id-ID', { ...options, timeZone: WIB_TIMEZONE });
}

export function formatDateTimeWIB(value: string | Date): string {
  const d = toSafeDate(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: WIB_TIMEZONE,
  });
}

export function getErrorMessage(err: unknown, fallback = 'Terjadi kesalahan.'): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err.trim()) return err;
  return fallback;
}
