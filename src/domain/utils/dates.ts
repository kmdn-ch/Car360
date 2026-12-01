/**
 * Timezone-safe YYYY-MM-DD calendar date utilities.
 * Uses UTC noon internally so DST transitions never shift calendar days.
 */

export function parseIsoDateToUtcNoon(isoDate: string): Date {
  const parts = isoDate.split('-').map((n) => Number.parseInt(n, 10));
  const year = parts[0];
  const month = parts[1];
  const day = parts[2];
  if (
    year === undefined ||
    month === undefined ||
    day === undefined ||
    Number.isNaN(year) ||
    Number.isNaN(month) ||
    Number.isNaN(day)
  ) {
    throw new Error(`Invalid ISO date string: ${isoDate}`);
  }
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0, 0));
}

export function formatUtcDateToIso(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(isoDate: string, days: number): string {
  const dt = parseIsoDateToUtcNoon(isoDate);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatUtcDateToIso(dt);
}

export function addMonthsIso(isoDate: string, months: number): string {
  const dt = parseIsoDateToUtcNoon(isoDate);
  const targetDay = dt.getUTCDate();
  dt.setUTCDate(1);
  dt.setUTCMonth(dt.getUTCMonth() + months);
  const lastDayOfTargetMonth = new Date(
    Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0, 12)
  ).getUTCDate();
  dt.setUTCDate(Math.min(targetDay, lastDayOfTargetMonth));
  return formatUtcDateToIso(dt);
}

export function diffDaysIso(fromIso: string, toIso: string): number {
  const a = parseIsoDateToUtcNoon(fromIso).getTime();
  const b = parseIsoDateToUtcNoon(toIso).getTime();
  return Math.round((b - a) / 86_400_000);
}

export function getContractElapsedMonths(
  startIso: string,
  currentIso: string,
  maxMonths?: number
): number {
  const days = diffDaysIso(startIso, currentIso);
  if (days <= 0) return 0;
  const rawMonths = Math.floor(days / 30.4375) + 1;
  if (maxMonths !== undefined) {
    return Math.min(rawMonths, maxMonths);
  }
  return rawMonths;
}
