const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function getIstDateStr(date: Date = new Date()): string {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const d = String(ist.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIstDateStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/**
 * Converts a YYYY-MM-DD IST date range into exact UTC Date bounds [startUtc, endUtc].
 */
export function getUtcRangeForIstDates(startDateIst: string, endDateIst: string): {
  startUtc: Date;
  endUtc: Date;
} {
  const startUtc = new Date(`${startDateIst}T00:00:00.000+05:30`);
  const endUtc = new Date(`${endDateIst}T23:59:59.999+05:30`);
  return { startUtc, endUtc };
}

export type ReportRangePreset = 'today' | 'yesterday' | 'week' | 'month' | 'year' | 'custom';

export function resolveReportUtcBounds(
  preset: ReportRangePreset,
  customStart?: string,
  customEnd?: string
): { startDateIst: string; endDateIst: string; startUtc: Date; endUtc: Date } {
  const today = getIstDateStr();

  if (preset === 'yesterday') {
    const yday = addDaysIstDateStr(today, -1);
    return { startDateIst: yday, endDateIst: yday, ...getUtcRangeForIstDates(yday, yday) };
  }
  if (preset === 'week') {
    const weekStart = addDaysIstDateStr(today, -6);
    return { startDateIst: weekStart, endDateIst: today, ...getUtcRangeForIstDates(weekStart, today) };
  }
  if (preset === 'month') {
    const monthStart = `${today.slice(0, 7)}-01`;
    return { startDateIst: monthStart, endDateIst: today, ...getUtcRangeForIstDates(monthStart, today) };
  }
  if (preset === 'year') {
    const yearStart = `${today.slice(0, 4)}-01-01`;
    return { startDateIst: yearStart, endDateIst: today, ...getUtcRangeForIstDates(yearStart, today) };
  }
  if (preset === 'custom' && customStart && customEnd) {
    const s = customStart <= customEnd ? customStart : customEnd;
    const e = customEnd >= customStart ? customEnd : customStart;
    return { startDateIst: s, endDateIst: e, ...getUtcRangeForIstDates(s, e) };
  }
  return { startDateIst: today, endDateIst: today, ...getUtcRangeForIstDates(today, today) };
}

export function formatIstDateTime(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }) + ' IST';
}
