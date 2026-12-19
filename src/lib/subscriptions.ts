import { randomUUID } from 'crypto';
import { redisGet, redisSet, redisLPush, redisLRange } from './redis';
import type { UserSubscription, SubscriptionDelivery, SubscriptionBalance } from './types';

const SUB_PREFIX = 'subscription:';
const DELIVERY_PREFIX = 'sub_delivery:';

export async function getUserSubscriptions(userId: string): Promise<UserSubscription[]> {
  const ids = await redisLRange<string>(`subscriptions:user:${userId}`, 0, 49);
  const subs = await Promise.all(ids.map((id) => redisGet<UserSubscription>(`${SUB_PREFIX}${id}`)));
  return subs.filter(Boolean) as UserSubscription[];
}

export async function getActiveSubscription(userId: string): Promise<UserSubscription | null> {
  const subs = await getUserSubscriptions(userId);
  const now = new Date().toISOString();
  return subs.find((s) => s.status === 'active' && s.endDate >= now) ?? null;
}

export async function createSubscription(data: Omit<UserSubscription, 'id' | 'createdAt'>): Promise<UserSubscription> {
  const id = randomUUID();
  const now = new Date().toISOString();
  const sub: UserSubscription = { ...data, id, createdAt: now };
  await redisSet(`${SUB_PREFIX}${id}`, sub);
  await redisLPush(`subscriptions:user:${data.userId}`, id);
  await redisLPush('subscriptions:all', id);
  return sub;
}

export async function updateSubscription(id: string, updates: Partial<UserSubscription>): Promise<UserSubscription | null> {
  const existing = await redisGet<UserSubscription>(`${SUB_PREFIX}${id}`);
  if (!existing) return null;
  const updated: UserSubscription = { ...existing, ...updates };
  await redisSet(`${SUB_PREFIX}${id}`, updated);
  return updated;
}

export async function getAllSubscriptions(): Promise<UserSubscription[]> {
  const ids = await redisLRange<string>('subscriptions:all', 0, 499);
  const subs = await Promise.all(ids.map((id) => redisGet<UserSubscription>(`${SUB_PREFIX}${id}`)));
  return subs.filter(Boolean) as UserSubscription[];
}

export function getRemainingDays(endDate: string): number {
  const end = new Date(endDate);
  const now = new Date();
  const diff = end.getTime() - now.getTime();
  return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
}

export function getRemainingMeals(sub: UserSubscription): number | null {
  if (!sub.totalMeals) return null;
  // Key rule: remainingMeals = totalMeals - usedMeals (skips do NOT count as used)
  return Math.max(0, sub.totalMeals - (sub.usedMeals ?? 0));
}

/**
 * Full subscription balance for dashboard display.
 * remainingMeals = totalMeals - usedMeals (skipped meals are NOT deducted)
 */
export function getPlanDisplayName(sub: UserSubscription): string {
  const isFull = sub.basePlan === 'full' || (sub.planName?.toLowerCase().includes('complete') && (sub.planPrice === 5999 || sub.totalMeals === 82));
  if (isFull) return 'Complete Plan';

  const isLunchAndDinner = sub.basePlan === 'lunch_and_dinner' || (sub.basePlan === 'complete' && !sub.hasBreakfastAddon) || sub.planName?.toLowerCase().includes('lunch and dinner');
  const hasBreakfast = sub.hasBreakfastAddon || sub.planName?.toLowerCase().includes('breakfast');

  if (isLunchAndDinner) {
    return hasBreakfast ? 'Lunch and Dinner + Breakfast' : 'Lunch and Dinner Plan';
  }

  const isDinner = sub.basePlan === 'dinner' || sub.mealType === 'dinner';
  const isLunch = sub.basePlan === 'lunch' || sub.mealType === 'lunch';

  if (isDinner) {
    return hasBreakfast ? 'Dinner + Breakfast' : 'Dinner Plan';
  }
  if (isLunch) {
    return hasBreakfast ? 'Lunch + Breakfast' : 'Lunch Plan';
  }

  return sub.planName || 'Subscription Plan';
}

/**
 * Compute the subscription balance with strict category breakdowns.
 */
export function getSubscriptionBalance(sub: UserSubscription): SubscriptionBalance {
  const isFull = sub.basePlan === 'full' || (sub.planName?.toLowerCase().includes('complete') && (sub.planPrice === 5999 || sub.totalMeals === 82));
  const isDinner = sub.mealType === 'dinner' || sub.basePlan === 'dinner';
  const isLunch = sub.mealType === 'lunch' || sub.basePlan === 'lunch';
  const isBoth = isFull || sub.mealType === 'both' || sub.basePlan === 'lunch_and_dinner' || sub.basePlan === 'complete' || (!isDinner && !isLunch);
  const hasBreakfast = isFull || sub.hasBreakfastAddon || sub.planName?.toLowerCase().includes('breakfast') || false;

  const totalMeals = sub.totalMeals ?? (isDinner ? 30 : isBoth ? 56 : 26) + (hasBreakfast ? 26 : 0);
  const usedMeals = sub.usedMeals ?? 0;
  const skippedMeals = sub.skippedMeals ?? 0;
  const transferredMeals = sub.transferredMeals ?? 0;
  const expiredMeals = sub.expiredMeals ?? 0;
  const remainingMeals = Math.max(0, totalMeals - usedMeals);

  const now = new Date();
  const istString = now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
  const ist = new Date(istString);
  const endDate = new Date(sub.endDate);
  const diffMs = endDate.getTime() - ist.getTime();
  const daysRemaining = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
  const istDateStr = ist.toLocaleDateString('en-CA');
  const isValid = sub.status === 'active' && istDateStr <= sub.endDate;

  const balance: SubscriptionBalance = {
    totalMeals,
    usedMeals,
    skippedMeals,
    transferredMeals,
    remainingMeals,
    expiredMeals,
    daysRemaining,
    isValid,
    validityStartDate: sub.startDate,
    validityEndDate: sub.endDate,
  };

  if (hasBreakfast) {
    const bTotal = sub.breakfastTotalMeals ?? 26;
    const bUsed = sub.breakfastUsedMeals ?? 0;
    const bSkipped = sub.breakfastSkippedMeals ?? 0;
    const bTransferred = sub.breakfastTransferredMeals ?? 0;
    balance.breakfast = {
      total: bTotal,
      consumed: bUsed,
      skipped: bSkipped,
      transferred: bTransferred,
      remaining: Math.max(0, bTotal - bUsed),
    };
  }

  if (isLunch || isBoth) {
    const lTotal = sub.lunchTotalMeals ?? 26;
    const rawLUsed = sub.lunchUsedMeals ?? (isLunch && !isBoth ? usedMeals : Math.floor(usedMeals / 2));
    const shiftedDinnerUsed = isLunch && !isBoth ? (sub.dinnerUsedMeals ?? 0) : 0;
    const effectiveLUsed = isLunch && !isBoth ? Math.max(rawLUsed + shiftedDinnerUsed, usedMeals - (sub.breakfastUsedMeals ?? 0)) : rawLUsed;
    const lSkipped = sub.lunchSkippedMeals ?? (isLunch && !isBoth ? skippedMeals : Math.floor(skippedMeals / 2));
    const lTransferred = sub.lunchTransferredMeals ?? (isLunch && !isBoth ? transferredMeals : 0);
    balance.lunch = {
      total: lTotal,
      consumed: effectiveLUsed,
      skipped: lSkipped,
      transferred: lTransferred,
      remaining: Math.max(0, lTotal - effectiveLUsed),
      ...(shiftedDinnerUsed > 0 ? { shiftedUsed: shiftedDinnerUsed } : {}),
    };
  }

  if (isDinner || isBoth) {
    const dTotal = sub.dinnerTotalMeals ?? 30;
    const rawDUsed = sub.dinnerUsedMeals ?? (isDinner && !isBoth ? usedMeals : Math.ceil(usedMeals / 2));
    const shiftedLunchUsed = isDinner && !isBoth ? (sub.lunchUsedMeals ?? 0) : 0;
    const effectiveDUsed = isDinner && !isBoth ? Math.max(rawDUsed + shiftedLunchUsed, usedMeals - (sub.breakfastUsedMeals ?? 0)) : rawDUsed;
    const dSkipped = sub.dinnerSkippedMeals ?? (isDinner && !isBoth ? skippedMeals : Math.ceil(skippedMeals / 2));
    const dTransferred = sub.dinnerTransferredMeals ?? (isDinner && !isBoth ? transferredMeals : 0);
    balance.dinner = {
      total: dTotal,
      consumed: effectiveDUsed,
      skipped: dSkipped,
      transferred: dTransferred,
      remaining: Math.max(0, dTotal - effectiveDUsed),
      ...(shiftedLunchUsed > 0 ? { shiftedUsed: shiftedLunchUsed } : {}),
    };
  }

  return balance;
}

// ── Admin Subscription Management ─────────────────────────────────

export async function pauseSubscription(id: string): Promise<UserSubscription | null> {
  return updateSubscription(id, { status: 'paused' });
}

export async function cancelSubscription(id: string): Promise<UserSubscription | null> {
  return updateSubscription(id, { status: 'cancelled' });
}

export async function extendSubscription(id: string, days: number): Promise<UserSubscription | null> {
  const sub = await redisGet<UserSubscription>(`subscription:${id}`);
  if (!sub) return null;
  const currentEnd = new Date(sub.endDate);
  currentEnd.setDate(currentEnd.getDate() + days);
  const newEndDate = currentEnd.toISOString().split('T')[0];
  return updateSubscription(id, { endDate: newEndDate, status: 'active' });
}

export async function reactivateSubscription(id: string): Promise<UserSubscription | null> {
  return updateSubscription(id, { status: 'active' });
}

export async function addMealsToSubscription(id: string, meals: number): Promise<UserSubscription | null> {
  const sub = await redisGet<UserSubscription>(`subscription:${id}`);
  if (!sub) return null;
  return updateSubscription(id, { totalMeals: (sub.totalMeals ?? 0) + meals });
}

// ── Delivery Log ──────────────────────────────────────────────────

export async function logDelivery(entry: Omit<SubscriptionDelivery, 'id' | 'loggedAt'>): Promise<SubscriptionDelivery> {
  const id = randomUUID();
  const qty = Math.max(1, Number(entry.quantity ?? 1));
  const delivery: SubscriptionDelivery = { ...entry, quantity: qty, id, loggedAt: new Date().toISOString() };
  await redisSet(`${DELIVERY_PREFIX}${id}`, delivery);
  await redisLPush(`sub_deliveries:sub:${entry.subscriptionId}`, id);
  await redisLPush(`sub_deliveries:user:${entry.userId}`, id);

  const sub = await redisGet<UserSubscription>(`${SUB_PREFIX}${entry.subscriptionId}`);
  if (sub) {
    const isB = entry.mealType === 'breakfast';
    const isL = entry.mealType === 'lunch';
    const isD = entry.mealType === 'dinner';
    const isAll = !entry.mealType || entry.mealType === 'all';

    if (entry.status === 'delivered') {
      const hasBreakfast = sub.basePlan === 'full' || Boolean(sub.hasBreakfastAddon);
      const hasLunch = sub.basePlan !== 'dinner' && sub.mealType !== 'dinner';
      const hasDinner = sub.basePlan !== 'lunch' && sub.mealType !== 'lunch';
      const countB = isB || (isAll && hasBreakfast);
      const countL = isL || (isAll && hasLunch);
      const countD = isD || (isAll && hasDinner);

      const mealMap = { ...(sub.dailyDeliveryMap || {}) };
      const dayEntry = { ...(mealMap[entry.date] || {}) };
      if (countB) dayEntry.breakfast = (dayEntry.breakfast ?? 0) + qty;
      if (countL) dayEntry.lunch = (dayEntry.lunch ?? 0) + qty;
      if (countD) dayEntry.dinner = (dayEntry.dinner ?? 0) + qty;
      mealMap[entry.date] = dayEntry;

      const slotMultiplier = isAll
        ? (countB ? 1 : 0) + (countL ? 1 : 0) + (countD ? 1 : 0) || 1
        : 1;

      await redisSet(`${SUB_PREFIX}${entry.subscriptionId}`, {
        ...sub,
        usedMeals: (sub.usedMeals ?? 0) + qty * slotMultiplier,
        breakfastUsedMeals: countB ? (sub.breakfastUsedMeals ?? 0) + qty : sub.breakfastUsedMeals,
        lunchUsedMeals: countL ? (sub.lunchUsedMeals ?? 0) + qty : sub.lunchUsedMeals,
        dinnerUsedMeals: countD ? (sub.dinnerUsedMeals ?? 0) + qty : sub.dinnerUsedMeals,
        dailyDeliveryMap: mealMap,
      });
    } else if (entry.status === 'skipped') {
      await redisSet(`${SUB_PREFIX}${entry.subscriptionId}`, {
        ...sub,
        skippedMeals: (sub.skippedMeals ?? 0) + 1,
        breakfastSkippedMeals: isB ? (sub.breakfastSkippedMeals ?? 0) + 1 : sub.breakfastSkippedMeals,
        lunchSkippedMeals: isL ? (sub.lunchSkippedMeals ?? 0) + 1 : sub.lunchSkippedMeals,
        dinnerSkippedMeals: isD ? (sub.dinnerSkippedMeals ?? 0) + 1 : sub.dinnerSkippedMeals,
      });
    }
  }

  return delivery;
}

/**
 * Set the exact delivered meal count (0, 1, 2, 3...) for a specific date & meal slot
 * (breakfast | lunch | dinner), regardless of whether the customer's base plan is
 * Lunch-only, Dinner-only, or Both.
 *
 * Uses exact delta math so ticking, unticking (0), or incrementing (2 dinners in one day)
 * keeps usedMeals, category totals, dailyDeliveryMap, MealSchedule, and delivery logs in sync.
 */
export async function setDailyMealDeliveryCount(params: {
  subscriptionId: string;
  userId: string;
  date: string;
  mealType: 'breakfast' | 'lunch' | 'dinner';
  count: number;
  notes?: string;
  notifyCustomer?: boolean;
}): Promise<{ subscription: UserSubscription | null; delivery: SubscriptionDelivery | null; delta: number }> {
  const { subscriptionId, userId, date, mealType, notes, notifyCustomer } = params;
  const targetCount = Math.max(0, Math.min(20, Math.floor(params.count)));

  const sub = await redisGet<UserSubscription>(`${SUB_PREFIX}${subscriptionId}`);
  if (!sub) return { subscription: null, delivery: null, delta: 0 };

  const { getMealForDate, createMealSchedule, updateMeal } = await import('./meals');
  const existingMeal = await getMealForDate(subscriptionId, mealType, date);

  const dailyMap = { ...(sub.dailyDeliveryMap || {}) };
  const daySlots = { ...(dailyMap[date] || {}) };

  let prevCount = daySlots[mealType];
  if (prevCount === undefined) {
    // Reconcile if already marked delivered via MealSchedule before dailyDeliveryMap existed
    if (existingMeal && (existingMeal.status === 'delivered' || existingMeal.status === 'consumed')) {
      prevCount = existingMeal.quantity ?? 1;
    } else {
      prevCount = 0;
    }
  }

  const delta = targetCount - prevCount;
  daySlots[mealType] = targetCount;
  dailyMap[date] = daySlots;

  const updatedSub: UserSubscription = {
    ...sub,
    usedMeals: Math.max(0, (sub.usedMeals ?? 0) + delta),
    breakfastUsedMeals: mealType === 'breakfast' ? Math.max(0, (sub.breakfastUsedMeals ?? 0) + delta) : sub.breakfastUsedMeals,
    lunchUsedMeals: mealType === 'lunch' ? Math.max(0, (sub.lunchUsedMeals ?? 0) + delta) : sub.lunchUsedMeals,
    dinnerUsedMeals: mealType === 'dinner' ? Math.max(0, (sub.dinnerUsedMeals ?? 0) + delta) : sub.dinnerUsedMeals,
    dailyDeliveryMap: dailyMap,
  };

  await redisSet(`${SUB_PREFIX}${subscriptionId}`, updatedSub);

  // Sync MealSchedule record for customer dashboard & monthly report
  if (existingMeal) {
    await updateMeal(existingMeal.id, {
      status: targetCount > 0 ? 'delivered' : 'scheduled',
      deliveryStatus: targetCount > 0 ? 'delivered' : 'pending',
      quantity: targetCount,
    });
  } else if (targetCount > 0) {
    await createMealSchedule({
      subscriptionId,
      userId: sub.userId || userId,
      mealType,
      scheduledDate: date,
      menu: mealType === 'dinner' ? 'Dinner Thali' : mealType === 'breakfast' ? 'Breakfast Meal' : 'Lunch Thali',
      status: 'delivered',
      deliveryStatus: 'delivered',
      quantity: targetCount,
      deliveryPreference: sub.deliveryPreference ?? 'gate',
      deliveryAddress: sub.sector ? `${sub.address || ''}, Sector ${sub.sector}` : sub.address,
      deliveryInstructions: sub.deliveryInstructions,
    });
  }

  // Record audit log entry if count > 0 or reverted
  let delivery: SubscriptionDelivery | null = null;
  if (delta !== 0) {
    const id = randomUUID();
    delivery = {
      id,
      subscriptionId,
      userId: sub.userId || userId,
      date,
      mealType,
      quantity: targetCount,
      status: targetCount > 0 ? 'delivered' : 'pending',
      notes:
        notes ||
        (targetCount === 0
          ? `${mealType.toUpperCase()} unmarked (0 meals)`
          : `${mealType.toUpperCase()} delivered (${targetCount}x)`),
      notifyCustomer,
      loggedAt: new Date().toISOString(),
    };
    await redisSet(`${DELIVERY_PREFIX}${id}`, delivery);
    await redisLPush(`sub_deliveries:sub:${subscriptionId}`, id);
    await redisLPush(`sub_deliveries:user:${sub.userId || userId}`, id);
  }

  return { subscription: updatedSub, delivery, delta };
}

export async function getDeliveryLog(subscriptionId: string): Promise<SubscriptionDelivery[]> {
  const ids = await redisLRange<string>(`sub_deliveries:sub:${subscriptionId}`, 0, 999);
  const entries = await Promise.all(ids.map(id => redisGet<SubscriptionDelivery>(`${DELIVERY_PREFIX}${id}`)));
  return (entries.filter(Boolean) as SubscriptionDelivery[]).sort((a, b) => b.date.localeCompare(a.date));
}

export async function getUserDeliveryLog(userId: string): Promise<SubscriptionDelivery[]> {
  const ids = await redisLRange<string>(`sub_deliveries:user:${userId}`, 0, 999);
  const entries = await Promise.all(ids.map(id => redisGet<SubscriptionDelivery>(`${DELIVERY_PREFIX}${id}`)));
  return (entries.filter(Boolean) as SubscriptionDelivery[]).sort((a, b) => b.date.localeCompare(a.date));
}
