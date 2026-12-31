const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Returns YYYY-MM-DD in Indian Standard Time (UTC+05:30). */
export function toISTDateKey(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const d = String(ist.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayISTKey(): string {
  return toISTDateKey(new Date());
}

export function getISTParts(isoOrDate: string | Date) {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  return {
    year: ist.getUTCFullYear(),
    month: ist.getUTCMonth(), // 0-indexed
    day: ist.getUTCDate(),
    hours: ist.getUTCHours(),
    minutes: ist.getUTCMinutes(),
  };
}

export function formatINR(amount: number): string {
  const rounded = Math.round(amount);
  return `₹${rounded.toLocaleString('en-IN')}`;
}

export function formatISTTime(iso: string): string {
  const { hours, minutes } = getISTParts(iso);
  const period = hours >= 12 ? 'PM' : 'AM';
  const h12 = hours % 12 || 12;
  return `${h12}:${String(minutes).padStart(2, '0')} ${period}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatISTDate(iso: string): string {
  const { day, month, year } = getISTParts(iso);
  return `${day} ${MONTHS[month]} ${year}`;
}

export function formatISTDateTime(iso: string): string {
  const { day, month } = getISTParts(iso);
  return `${day} ${MONTHS[month]}, ${formatISTTime(iso)} IST`;
}

export function isSameISTDay(iso: string, refDate: Date = new Date()): boolean {
  return toISTDateKey(iso) === toISTDateKey(refDate);
}

export function isWithinPastDaysIST(iso: string, days: number, refDate: Date = new Date()): boolean {
  const orderKey = toISTDateKey(iso);
  const cutoff = new Date(refDate.getTime() - (days - 1) * 24 * 60 * 60 * 1000);
  const cutoffKey = toISTDateKey(cutoff);
  const todayKey = toISTDateKey(refDate);
  return orderKey >= cutoffKey && orderKey <= todayKey;
}

export function isSameISTMonth(iso: string, refDate: Date = new Date()): boolean {
  const a = getISTParts(iso);
  const b = getISTParts(refDate);
  return a.year === b.year && a.month === b.month;
}

export function isSameISTYear(iso: string, refDate: Date = new Date()): boolean {
  return getISTParts(iso).year === getISTParts(refDate).year;
}

export function getTotalItemCount(items: { quantity: number }[]): number {
  return items.reduce((sum, item) => sum + item.quantity, 0);
}

export function getOrderItemsSummary(items: { title: string; quantity: number }[]): string {
  if (!items.length) return 'No items';
  const first = `${items[0].quantity} x ${items[0].title}`;
  if (items.length === 1) return first;
  return `${first} + ${items.length - 1} more`;
}

export function addDaysYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + deltaDays)).toISOString().slice(0, 10);
}

export function isWithinDeliveredEditWindow(markedAtIso?: string | null): {
  editable: boolean;
  minutesLeft: number;
} {
  if (!markedAtIso) return { editable: true, minutesLeft: 120 };
  const ms = Date.now() - new Date(markedAtIso).getTime();
  if (Number.isNaN(ms)) return { editable: true, minutesLeft: 120 };
  const twoHoursMs = 2 * 60 * 60 * 1000;
  if (ms >= twoHoursMs) return { editable: false, minutesLeft: 0 };
  return { editable: true, minutesLeft: Math.max(1, Math.ceil((twoHoursMs - ms) / 60000)) };
}
