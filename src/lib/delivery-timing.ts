/**
 * Delivery timing utilities configured for Mummy Food Hub (IST: Asia/Kolkata)
 */

export type MealType = 'lunch' | 'dinner';

export interface DeliverySlotInfo {
  type: MealType;
  label: string;
  isAvailable: boolean;
  expectedDelivery: string;
  closeMessage?: string;
  orderValue: string; // e.g. "Lunch (12:30 PM – 2:00 PM)"
}

export interface TimingState {
  currentIstTime: string; // formatted e.g. "1:15 PM"
  istHours: number;
  istMinutes: number;
  lunch: DeliverySlotInfo;
  dinner: DeliverySlotInfo;
  availableSlots: DeliverySlotInfo[];
  defaultSlot: DeliverySlotInfo | null;
  isAnyOrderingOpen: boolean;
}

/**
 * Get current time in Indian Standard Time (IST, UTC+5:30)
 */
export function getIstDate(): Date {
  // Use Intl or timezone conversion to get exact current time in Asia/Kolkata
  const now = new Date();
  const istString = now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
  return new Date(istString);
}

/**
 * Formats hours (0-23) and minutes (0-59) to 12-hour string (e.g. "12:45 PM", "1:30 PM")
 */
export function formatTime12H(hours: number, minutes: number): string {
  const period = hours >= 12 ? 'PM' : 'AM';
  let h = hours % 12;
  if (h === 0) h = 12;
  const m = minutes.toString().padStart(2, '0');
  return `${h}:${m} ${period}`;
}

/**
 * Adds minutes to an hour/minute pair and returns formatted 12H string
 */
export function addMinutes12H(hours: number, minutes: number, addMins: number): string {
  const totalMins = (hours * 60 + minutes + addMins) % (24 * 60);
  const endHours = Math.floor(totalMins / 60);
  const endMins = totalMins % 60;
  return formatTime12H(endHours, endMins);
}

/**
 * Compute real-time delivery timing and availability for Lunch and Dinner
 */
export function getDeliveryTimingState(customDate?: Date): TimingState {
  const ist = customDate || getIstDate();
  const hours = ist.getHours();
  const minutes = ist.getMinutes();
  const currentTimeMins = hours * 60 + minutes;

  // Cutoffs in minutes from midnight
  const LUNCH_DYNAMIC_START = 12 * 60 + 30; // 12:30 PM (750 mins)
  const LUNCH_CLOSE = 14 * 60;              // 2:00 PM (840 mins)

  const DINNER_DYNAMIC_START = 20 * 60;     // 8:00 PM (1200 mins)
  const DINNER_CLOSE = 21 * 60 + 30;        // 9:30 PM (1290 mins)

  // ── LUNCH CALCULATION ──
  let lunchAvailable = false;
  let lunchDelivery = '';
  let lunchCloseMsg: string | undefined;

  if (currentTimeMins <= LUNCH_CLOSE) {
    lunchAvailable = true;
    if (currentTimeMins < LUNCH_DYNAMIC_START) {
      lunchDelivery = '12:30 PM – 2:00 PM';
    } else {
      const nowStr = formatTime12H(hours, minutes);
      const plusOneHr = addMinutes12H(hours, minutes, 60);
      lunchDelivery = `${nowStr} – ${plusOneHr}`;
    }
  } else {
    lunchAvailable = false;
    lunchCloseMsg = 'Lunch ordering is closed. Lunch orders are accepted until 2:00 PM.';
  }

  const lunchSlot: DeliverySlotInfo = {
    type: 'lunch',
    label: 'Lunch',
    isAvailable: lunchAvailable,
    expectedDelivery: lunchDelivery || '12:30 PM – 2:00 PM',
    closeMessage: lunchCloseMsg,
    orderValue: `Lunch (${lunchDelivery || '12:30 PM – 2:00 PM'})`,
  };

  // ── DINNER CALCULATION ──
  let dinnerAvailable = false;
  let dinnerDelivery = '';
  let dinnerCloseMsg: string | undefined;

  if (currentTimeMins <= DINNER_CLOSE) {
    dinnerAvailable = true;
    if (currentTimeMins < DINNER_DYNAMIC_START) {
      dinnerDelivery = '8:00 PM – 9:30 PM';
    } else {
      const nowStr = formatTime12H(hours, minutes);
      const plusOneHr = addMinutes12H(hours, minutes, 60);
      dinnerDelivery = `${nowStr} – ${plusOneHr}`;
    }
  } else {
    dinnerAvailable = false;
    dinnerCloseMsg = 'Dinner ordering is closed. Dinner orders are accepted until 9:30 PM.';
  }

  const dinnerSlot: DeliverySlotInfo = {
    type: 'dinner',
    label: 'Dinner',
    isAvailable: dinnerAvailable,
    expectedDelivery: dinnerDelivery || '8:00 PM – 9:30 PM',
    closeMessage: dinnerCloseMsg,
    orderValue: `Dinner (${dinnerDelivery || '8:00 PM – 9:30 PM'})`,
  };

  const availableSlots: DeliverySlotInfo[] = [];
  if (lunchSlot.isAvailable) availableSlots.push(lunchSlot);
  if (dinnerSlot.isAvailable) availableSlots.push(dinnerSlot);

  // Determine default slot: if lunch is open, default to lunch; otherwise dinner if open; otherwise null
  let defaultSlot: DeliverySlotInfo | null = null;
  if (lunchSlot.isAvailable) {
    defaultSlot = lunchSlot;
  } else if (dinnerSlot.isAvailable) {
    defaultSlot = dinnerSlot;
  }

  return {
    currentIstTime: formatTime12H(hours, minutes),
    istHours: hours,
    istMinutes: minutes,
    lunch: lunchSlot,
    dinner: dinnerSlot,
    availableSlots,
    defaultSlot,
    isAnyOrderingOpen: availableSlots.length > 0,
  };
}

/**
 * Validates whether a requested delivery time / meal type is allowed right now
 */
export function validateOrderDeliveryTime(selectedDeliveryTime: string): { valid: boolean; reason?: string } {
  const state = getDeliveryTimingState();
  const lower = (selectedDeliveryTime || '').toLowerCase();

  const isLunch = lower.includes('lunch');
  const isDinner = lower.includes('dinner');

  if (isLunch) {
    if (!state.lunch.isAvailable) {
      return { valid: false, reason: state.lunch.closeMessage || 'Lunch ordering is closed for today.' };
    }
    return { valid: true };
  }

  if (isDinner) {
    if (!state.dinner.isAvailable) {
      return { valid: false, reason: state.dinner.closeMessage || 'Dinner ordering is closed for today.' };
    }
    return { valid: true };
  }

  // If general or morning/custom, check if any ordering is open
  if (!state.isAnyOrderingOpen) {
    return { valid: false, reason: 'Ordering is closed for today. Lunch orders accepted until 2:00 PM, Dinner until 9:30 PM.' };
  }

  return { valid: true };
}

export const ADVANCE_ORDER_MIN_HOURS = 12;

export function getIstDateStringToday(customDate?: Date): string {
  const ist = customDate || getIstDate();
  const y = ist.getFullYear();
  const m = String(ist.getMonth() + 1).padStart(2, '0');
  const d = String(ist.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToIstDate(baseDateStr: string, offsetDays: number): string {
  const [y, m, d] = baseDateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + offsetDays));
  return dt.toISOString().split('T')[0];
}

export function getUpcomingOrderDates(days: number = 4): Array<{ date: string; label: string; isToday: boolean }> {
  const todayStr = getIstDateStringToday();
  const result: Array<{ date: string; label: string; isToday: boolean }> = [];
  for (let i = 0; i < days; i++) {
    const dStr = addDaysToIstDate(todayStr, i);
    const dt = new Date(`${dStr}T12:00:00+05:30`);
    const label =
      i === 0
        ? `Today (${dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })})`
        : i === 1
          ? `Tomorrow (${dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })})`
          : dt.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
    result.push({ date: dStr, label, isToday: i === 0 });
  }
  return result;
}

/**
 * Returns exact IST timestamp (epoch ms) for the scheduled slot start:
 * Lunch starts 12:30 PM IST; Dinner starts 8:00 PM IST.
 */
export function getSlotStartEpochMs(dateStr: string, slot: 'lunch' | 'dinner'): number {
  const hhmm = slot === 'dinner' ? '20:00:00' : '12:30:00';
  return new Date(`${dateStr}T${hhmm}+05:30`).getTime();
}

/**
 * Checks whether ordering for `dateStr` + `slot` is at least 12 hours in advance
 * and therefore qualifies for 50% OFF delivery charges.
 */
export function isAdvanceHalfDeliveryEligible(
  dateStr?: string,
  slot?: 'lunch' | 'dinner' | string,
  nowMs: number = Date.now()
): { eligible: boolean; hoursInAdvance: number } {
  if (!dateStr) return { eligible: false, hoursInAdvance: 0 };
  const resolvedSlot: 'lunch' | 'dinner' = String(slot || '').toLowerCase().includes('dinner') ? 'dinner' : 'lunch';
  const targetMs = getSlotStartEpochMs(dateStr, resolvedSlot);
  if (Number.isNaN(targetMs)) return { eligible: false, hoursInAdvance: 0 };
  const diffHours = (targetMs - nowMs) / (1000 * 60 * 60);
  return {
    eligible: diffHours >= ADVANCE_ORDER_MIN_HOURS,
    hoursInAdvance: Math.max(0, Math.round(diffHours * 10) / 10),
  };
}

/**
 * Validates scheduledDate + slot ordering:
 * - If date is Today, delegates to live IST Lunch/Dinner cutoffs.
 * - If date is Future (> Today and <= 14 days ahead), ordering is always open!
 */
export function validateScheduledOrderDelivery(
  selectedDeliveryTime: string,
  scheduledDate?: string,
  scheduledSlot?: 'lunch' | 'dinner'
): { valid: boolean; reason?: string; resolvedDate: string; resolvedSlot: 'lunch' | 'dinner' } {
  const todayStr = getIstDateStringToday();
  const targetDate = scheduledDate && /^\d{4}-\d{2}-\d{2}$/.test(scheduledDate) ? scheduledDate : todayStr;
  const inferredSlot: 'lunch' | 'dinner' =
    scheduledSlot || (String(selectedDeliveryTime || '').toLowerCase().includes('dinner') ? 'dinner' : 'lunch');

  if (targetDate < todayStr) {
    return { valid: false, reason: 'Cannot schedule delivery in the past.', resolvedDate: targetDate, resolvedSlot: inferredSlot };
  }
  if (targetDate === todayStr) {
    const check = validateOrderDeliveryTime(selectedDeliveryTime || inferredSlot);
    return { ...check, resolvedDate: targetDate, resolvedSlot: inferredSlot };
  }
  const maxFuture = addDaysToIstDate(todayStr, 14);
  if (targetDate > maxFuture) {
    return { valid: false, reason: 'Advance orders can be scheduled up to 14 days ahead.', resolvedDate: targetDate, resolvedSlot: inferredSlot };
  }
  return { valid: true, resolvedDate: targetDate, resolvedSlot: inferredSlot };
}
