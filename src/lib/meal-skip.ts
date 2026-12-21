import { randomUUID } from 'crypto';
import { redisGet, redisSet } from './redis';
import type { MealSchedule, MealSkip, UserSubscription } from './types';
import { isSkipAllowedForDate, getIstDateString, getAdminSettings } from './settings';
import { addDaysToIstDate, getIstDateStringToday } from './delivery-timing';
import { getMealById, getMealForDate, createMealSchedule, updateMeal, addToSkippedSet } from './meals';
import { syncSubscriptionValidity } from './subscriptions';

const SKIP_PREFIX = 'meal_skip:';

export type SkipEligibilityResult =
  | { eligible: true; minutesRemaining: number; cutoffTime: string }
  | { eligible: false; reason: string; cutoffTime: string };

/**
 * Validate whether a customer can skip a meal on a specific date.
 * ALWAYS uses server-side IST time — never trusts client.
 */
export async function validateSkipEligibility(
  sub: UserSubscription,
  mealType: 'lunch' | 'dinner',
  meal: MealSchedule | null,
  targetDate?: string
): Promise<SkipEligibilityResult> {
  // 1. Subscription must be active
  if (sub.status !== 'active') {
    return { eligible: false, reason: 'Your subscription is not active.', cutoffTime: '' };
  }

  // 2. Subscription must not be expired
  const istDateStr = getIstDateString();
  const mealDate = meal?.scheduledDate || targetDate || istDateStr;

  if (mealDate > sub.endDate || istDateStr > sub.endDate) {
    return { eligible: false, reason: 'This meal date is outside your subscription validity.', cutoffTime: '' };
  }

  if (mealDate < sub.startDate) {
    return { eligible: false, reason: 'This meal date is before your subscription start date.', cutoffTime: '' };
  }

  // 3. Check remaining meals
  const remaining = (sub.totalMeals ?? 0) - (sub.usedMeals ?? 0);
  if (remaining <= 0) {
    return { eligible: false, reason: 'No remaining meals in your subscription.', cutoffTime: '' };
  }

  // 4. Meal status check (if record exists)
  if (meal) {
    if (meal.status === 'skipped') {
      return { eligible: false, reason: "You've already skipped this meal.", cutoffTime: '' };
    }
    if (meal.status === 'delivered' || meal.status === 'consumed') {
      return { eligible: false, reason: "This meal has already been delivered / consumed.", cutoffTime: '' };
    }
    if (meal.status === 'transferred') {
      return { eligible: false, reason: "This meal has already been transferred.", cutoffTime: '' };
    }
    if (meal.status === 'missed' || meal.status === 'expired' || meal.status === 'cancelled') {
      return { eligible: false, reason: "This meal can no longer be skipped.", cutoffTime: '' };
    }
  }

  // 5. Server-side cutoff check for this exact mealDate (Asia/Kolkata IST)
  const { allowed, minutesRemaining, cutoffTime } = await isSkipAllowedForDate(mealType, mealDate);
  if (!allowed) {
    const isToday = mealDate === istDateStr;
    const cutoffMsg = isToday
      ? `Today's ${mealType} can no longer be skipped because the cutoff time has passed.`
      : `${mealType.charAt(0).toUpperCase() + mealType.slice(1)} skip cutoff time has passed for this date (${mealDate}).`;
    return {
      eligible: false,
      reason: cutoffMsg,
      cutoffTime,
    };
  }

  return { eligible: true, minutesRemaining, cutoffTime };
}

// ── Idempotency ────────────────────────────────────────────────────

export async function isDuplicateSkip(mealId: string): Promise<boolean> {
  const existing = await redisGet<MealSkip>(`${SKIP_PREFIX}meal:${mealId}`);
  return existing !== null;
}

// ── Skip Recording ─────────────────────────────────────────────────

export type SkipResult =
  | { success: true; skip: MealSkip; meal: MealSchedule }
  | { success: false; reason: string };

/**
 * Atomically record a meal skip.
 * 
 * IMPORTANT LOGIC:
 * - Updates meal status to 'skipped'
 * - Increments sub.skippedMeals (NOT usedMeals)
 * - remainingMeals = totalMeals - usedMeals (skips don't reduce this)
 * - Creates MealSkip audit record
 * - Adds to date skipped set
 */
export async function recordMealSkip(
  meal: MealSchedule,
  sub: UserSubscription,
  cutoffTime: string,
  reason?: string
): Promise<SkipResult> {
  // Re-check idempotency
  if (await isDuplicateSkip(meal.id)) {
    return { success: false, reason: "You've already skipped this meal." };
  }

  const now = new Date().toISOString();
  const skipId = randomUUID();

  // 1. Update meal status to SKIPPED
  const updatedMeal = await updateMeal(meal.id, {
    status: 'skipped',
    skipRequestedAt: now,
    skipReason: reason,
  });

  if (!updatedMeal) {
    return { success: false, reason: 'Meal record not found.' };
  }

  // 2. Create MealSkip audit record
  const skip: MealSkip = {
    id: skipId,
    mealId: meal.id,
    subscriptionId: sub.id,
    userId: sub.userId,
    mealType: meal.mealType,
    date: meal.scheduledDate,
    skippedAt: now,
    reason,
    cutoffTime,
  };
  await redisSet(`${SKIP_PREFIX}${skipId}`, skip);
  // Index by meal for idempotency lookup
  await redisSet(`${SKIP_PREFIX}meal:${meal.id}`, skip);

  // 3. Increment skippedMeals on subscription (NOT usedMeals)
  const latestSub = (await redisGet<UserSubscription>(`subscription:${sub.id}`)) || sub;
  const updatedSub: UserSubscription = {
    ...latestSub,
    skippedMeals: (latestSub.skippedMeals ?? 0) + 1,
    ...(meal.mealType === 'breakfast' ? { breakfastSkippedMeals: (latestSub.breakfastSkippedMeals ?? 0) + 1 } : {}),
    ...(meal.mealType === 'lunch' ? { lunchSkippedMeals: (latestSub.lunchSkippedMeals ?? 0) + 1 } : {}),
    ...(meal.mealType === 'dinner' ? { dinnerSkippedMeals: (latestSub.dinnerSkippedMeals ?? 0) + 1 } : {}),
    // usedMeals is NOT changed
  };
  await redisSet(`subscription:${sub.id}`, updatedSub);

  // 4. Add to date skipped set for food prep report
  await addToSkippedSet(meal.scheduledDate, meal.id);

  return { success: true, skip, meal: updatedMeal };
}

export async function getMealSkipByMealId(mealId: string): Promise<MealSkip | null> {
  return redisGet<MealSkip>(`${SKIP_PREFIX}meal:${mealId}`);
}

/**
 * Skip multiple consecutive days (leave) in one action (e.g., next 5 days).
 * Skipped meals never reduce remainingMeals and stay usable until sub.endDate.
 */
export async function recordMultiDaySkip(params: {
  subscription: UserSubscription;
  userId: string;
  startDate: string;
  days: number;
  mealType: 'lunch' | 'dinner' | 'all';
  reason?: string;
  isAdmin?: boolean;
}): Promise<{
  success: boolean;
  skippedCount: number;
  skippedDates: string[];
  skippedDetails: Array<{ date: string; mealType: string; id: string }>;
  reason?: string;
}> {
  const { subscription, userId, startDate, mealType, reason, isAdmin } = params;
  const days = Math.max(1, Math.min(30, Math.floor(params.days || 1)));

  const sub = await syncSubscriptionValidity(subscription);
  const todayStr = getIstDateStringToday();

  if (sub.status !== 'active' || (sub.endDate && todayStr > sub.endDate)) {
    return {
      success: false,
      skippedCount: 0,
      skippedDates: [],
      skippedDetails: [],
      reason: 'Subscription is expired or not active.',
    };
  }

  const remaining = (sub.totalMeals ?? 0) - (sub.usedMeals ?? 0);
  if (remaining <= 0) {
    return {
      success: false,
      skippedCount: 0,
      skippedDates: [],
      skippedDetails: [],
      reason: 'No remaining meals left in subscription.',
    };
  }

  // Determine plan slots to skip
  const isFull = sub.basePlan === 'full' || sub.planName?.toLowerCase().includes('complete');
  const isLunchAndDinner = isFull || sub.mealType === 'both' || sub.basePlan === 'lunch_and_dinner' || sub.basePlan === 'complete';
  const isDinnerOnly = !isLunchAndDinner && (sub.mealType === 'dinner' || sub.basePlan === 'dinner');

  let targetSlots: Array<'lunch' | 'dinner'> = [];
  if (mealType === 'all') {
    if (isLunchAndDinner) targetSlots = ['lunch', 'dinner'];
    else if (isDinnerOnly) targetSlots = ['dinner'];
    else targetSlots = ['lunch'];
  } else {
    targetSlots = [mealType];
  }

  const settings = await getAdminSettings();
  const skippedDatesSet = new Set<string>();
  const skippedDetails: Array<{ date: string; mealType: string; id: string }> = [];
  const skipReasons: string[] = [];

  for (let i = 0; i < days; i++) {
    const dateStr = addDaysToIstDate(startDate, i);
    if (sub.endDate && dateStr > sub.endDate) {
      skipReasons.push(`${dateStr} exceeds subscription validity (${sub.endDate})`);
      continue;
    }
    if (sub.startDate && dateStr < sub.startDate) continue;

    for (const slot of targetSlots) {
      const freshSub = (await redisGet<UserSubscription>(`subscription:${sub.id}`)) || sub;
      let meal = await getMealForDate(sub.id, slot, dateStr);

      if (!isAdmin) {
        const elig = await validateSkipEligibility(freshSub, slot, meal, dateStr);
        if (!elig.eligible) {
          skipReasons.push(`${dateStr} (${slot}): ${elig.reason}`);
          continue;
        }
      } else if (meal && (meal.status === 'skipped' || meal.status === 'delivered' || meal.status === 'consumed')) {
        continue;
      }

      if (!meal) {
        meal = await createMealSchedule({
          subscriptionId: sub.id,
          userId: sub.userId || userId,
          mealType: slot,
          scheduledDate: dateStr,
          menu: slot === 'dinner' ? 'Dinner Thali' : 'Lunch Thali',
          status: dateStr === todayStr ? 'scheduled' : 'upcoming',
          deliveryPreference: sub.deliveryPreference ?? 'gate',
          deliveryAddress: sub.sector ? `${sub.address || ''}, Sector ${sub.sector}` : sub.address,
          deliveryInstructions: sub.deliveryInstructions,
        });
      }

      const cutoffTime = slot === 'dinner' ? settings.dinnerSkipCutoff : settings.lunchSkipCutoff;
      const res = await recordMealSkip(meal, freshSub, cutoffTime, reason || `Multi-day leave (${days} days)`);
      if (res.success) {
        skippedDatesSet.add(dateStr);
        skippedDetails.push({ date: dateStr, mealType: slot, id: res.skip.id });
      }
    }
  }

  if (skippedDetails.length === 0) {
    return {
      success: false,
      skippedCount: 0,
      skippedDates: [],
      skippedDetails: [],
      reason: skipReasons[0] || 'No eligible meals were available to skip in the selected range.',
    };
  }

  return {
    success: true,
    skippedCount: skippedDetails.length,
    skippedDates: Array.from(skippedDatesSet).sort(),
    skippedDetails,
  };
}
