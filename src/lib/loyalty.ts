import { redisGet, redisSet, redisSIsMember, redisSAdd } from './redis';
import type { LoyaltyRecord } from './types';

const LOYALTY_PREFIX = 'loyalty:';
const PROCESSED_ORDERS_SET = 'loyalty:processed_orders';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Get current date in IST (Asia/Kolkata) as YYYY-MM-DD
 */
export function getIstDateString(): string {
  const now = new Date();
  const istString = now.toLocaleString('en-CA', { timeZone: 'Asia/Kolkata' }); // en-CA format: YYYY-MM-DD
  return istString.split(',')[0].trim();
}

/**
 * Calculate difference in calendar days between two YYYY-MM-DD strings.
 * Returns:
 *   0 if same day
 *   1 if toYmd is exactly the next consecutive calendar day
 *  >1 if there is a gap of one or more days
 */
export function getDaysDifference(fromYmd: string, toYmd: string): number {
  if (!fromYmd || !toYmd) return 0;
  const [y1, m1, d1] = fromYmd.split('-').map(Number);
  const [y2, m2, d2] = toYmd.split('-').map(Number);
  const utcD1 = Date.UTC(y1, m1 - 1, d1);
  const utcD2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((utcD2 - utcD1) / (1000 * 60 * 60 * 24));
}

/**
 * Get or initialize loyalty record for a customer email
 */
export async function getLoyaltyRecord(email: string, customerId?: string): Promise<LoyaltyRecord> {
  const normEmail = normalizeEmail(email);
  const key = `${LOYALTY_PREFIX}${normEmail}`;
  const record = await redisGet<LoyaltyRecord>(key);

  if (record) {
    return record;
  }

  const newRecord: LoyaltyRecord = {
    customerId: customerId || normEmail,
    email: normEmail,
    qualifyingMealCount: 0,
    rewardAvailable: false,
    rewardRedeemed: false,
    rewardCycle: 1,
    totalRewardsRedeemed: 0,
    updatedAt: new Date().toISOString(),
  };

  await redisSet(key, newRecord);
  return newRecord;
}

/**
 * Record a qualifying meal order for a customer.
 * Enforces 4 CONSECUTIVE DAYS streak logic (e.g. Mon, Tue, Wed, Thu):
 * - If customer placed an order yesterday (1 day diff): streak increments by 1.
 * - If customer already placed an order today (0 day diff): streak count is retained for today.
 * - If there was a gap of 1 or more days (diff > 1): streak restarts from 1.
 * - When streak reaches 4 consecutive days: 15% OFF + Free Delivery reward is unlocked.
 * Idempotent: will not count the same orderId twice.
 */
export async function recordQualifyingOrder(
  email: string,
  orderId: string,
  customerId?: string
): Promise<{ record: LoyaltyRecord; rewardUnlocked: boolean }> {
  const normEmail = normalizeEmail(email);

  // Idempotency: Check if this order was already processed for loyalty
  const alreadyProcessed = await redisSIsMember(PROCESSED_ORDERS_SET, orderId);
  const current = await getLoyaltyRecord(normEmail, customerId);

  if (alreadyProcessed) {
    return { record: current, rewardUnlocked: false };
  }

  // Mark order as processed for loyalty
  await redisSAdd(PROCESSED_ORDERS_SET, orderId);

  const todayStr = getIstDateString();

  // If customer already has an unlocked reward waiting to be used, preserve it
  if (current.rewardAvailable && !current.rewardRedeemed) {
    const updated: LoyaltyRecord = {
      ...current,
      customerId: customerId || current.customerId,
      lastQualifiedOrder: orderId,
      updatedAt: new Date().toISOString(),
    };
    await redisSet(`${LOYALTY_PREFIX}${normEmail}`, updated);
    return { record: updated, rewardUnlocked: false };
  }

  let newStreak = 1;
  let streakHistory: string[] = [todayStr];

  if (current.lastOrderDate && (current.qualifyingMealCount || 0) > 0) {
    const diff = getDaysDifference(current.lastOrderDate, todayStr);

    if (diff === 0) {
      // Order placed on the same day: keep current streak count
      newStreak = current.qualifyingMealCount;
      streakHistory = current.streakHistory && current.streakHistory.includes(todayStr)
        ? current.streakHistory
        : [...(current.streakHistory || []), todayStr];
    } else if (diff === 1) {
      // Consecutive day! Increment streak
      newStreak = (current.qualifyingMealCount || 0) + 1;
      streakHistory = [...(current.streakHistory || []), todayStr];
    } else if (diff > 1) {
      // Missed at least one day (gap): restart streak from 1
      newStreak = 1;
      streakHistory = [todayStr];
    } else {
      // Negative diff (time discrepancy) - maintain current streak
      newStreak = current.qualifyingMealCount;
      streakHistory = current.streakHistory || [todayStr];
    }
  }

  const rewardUnlocked = newStreak >= 4;
  const finalCount = rewardUnlocked ? 4 : newStreak;

  const updated: LoyaltyRecord = {
    ...current,
    customerId: customerId || current.customerId,
    qualifyingMealCount: finalCount,
    rewardAvailable: rewardUnlocked,
    rewardRedeemed: false,
    lastQualifiedOrder: orderId,
    lastOrderDate: todayStr,
    streakHistory,
    updatedAt: new Date().toISOString(),
  };

  await redisSet(`${LOYALTY_PREFIX}${normEmail}`, updated);
  return { record: updated, rewardUnlocked };
}

/**
 * Validate and calculate the 4-Day Streak Loyalty Reward (15% discount + ₹0 delivery).
 * Server-side validation — frontend cannot spoof discounts.
 */
export async function validateAndApplyLoyaltyReward(params: {
  email: string;
  subtotal: number;
  standardDelivery: number;
}): Promise<{
  applicable: boolean;
  discount: number;
  deliveryCharge: number;
  reason?: string;
}> {
  const normEmail = normalizeEmail(params.email);
  const record = await getLoyaltyRecord(normEmail);

  if (!record.rewardAvailable || record.rewardRedeemed) {
    return {
      applicable: false,
      discount: 0,
      deliveryCharge: params.standardDelivery,
      reason: 'No active loyalty reward available. Order 4 consecutive days (e.g. Mon, Tue, Wed, Thu) to unlock 15% OFF + Free Delivery.',
    };
  }

  // 15% discount on subtotal
  const discount = Math.round(params.subtotal * 0.15);
  // Free delivery (₹0)
  const deliveryCharge = 0;

  return {
    applicable: true,
    discount,
    deliveryCharge,
  };
}

/**
 * Mark the loyalty reward as redeemed when order is finalized.
 * Renews the cycle and resets the streak count to 0 for the next 4-day streak.
 */
export async function redeemLoyaltyReward(
  email: string,
  orderId: string
): Promise<LoyaltyRecord> {
  const normEmail = normalizeEmail(email);
  const current = await getLoyaltyRecord(normEmail);
  const todayStr = getIstDateString();

  const updated: LoyaltyRecord = {
    ...current,
    qualifyingMealCount: 0,
    rewardAvailable: false,
    rewardRedeemed: true,
    rewardCycle: (current.rewardCycle || 1) + 1,
    totalRewardsRedeemed: (current.totalRewardsRedeemed || 0) + 1,
    lastQualifiedOrder: orderId,
    lastOrderDate: todayStr,
    streakHistory: [],
    updatedAt: new Date().toISOString(),
  };

  await redisSet(`${LOYALTY_PREFIX}${normEmail}`, updated);
  return updated;
}

/**
 * Stage information for UI display (Customer Dashboard, Cart, Checkout, Notifications)
 * Correctly handles consecutive days status based on current IST date.
 */
export function getLoyaltyStageInfo(record: LoyaltyRecord) {
  const todayStr = getIstDateString();
  const isUnlocked = Boolean(record.rewardAvailable && !record.rewardRedeemed);

  let count = Math.min(4, Math.max(0, record.qualifyingMealCount || 0));
  let streakStatus: 'unlocked' | 'completed_today' | 'pending_today' | 'broken' | 'idle' = 'idle';

  let headline = "🎁 4-Day Consecutive Meal Offer";
  let subtext = "Order 4 consecutive days (e.g., Mon, Tue, Wed, Thu) to unlock 15% OFF + FREE DELIVERY on your next meal.";
  let badgeText = `${count} / 4 Days`;

  if (isUnlocked || count === 4) {
    headline = "🎉 4-DAY STREAK REWARD UNLOCKED!";
    subtext = "Your NEXT meal gets 15% OFF + FREE DELIVERY!";
    badgeText = "4 / 4 Days Complete";
    streakStatus = 'unlocked';
    count = 4;
  } else if (record.lastOrderDate && count > 0) {
    const diff = getDaysDifference(record.lastOrderDate, todayStr);

    if (diff === 0) {
      streakStatus = 'completed_today';
      if (count === 1) {
        headline = "🔥 1-Day Streak Started!";
        subtext = "You ordered today! Order tomorrow to continue your streak (1/4 days).";
        badgeText = "1 / 4 Days";
      } else if (count === 2) {
        headline = "🔥 2-Day Streak Active!";
        subtext = "2 consecutive days done! Order tomorrow to reach day 3 (2/4 days).";
        badgeText = "2 / 4 Days";
      } else if (count === 3) {
        headline = "🔥 3-Day Streak! Almost There!";
        subtext = "3 consecutive days done! Order tomorrow to unlock 15% OFF + FREE DELIVERY! (3/4 days).";
        badgeText = "3 / 4 Days";
      }
    } else if (diff === 1) {
      streakStatus = 'pending_today';
      if (count === 1) {
        headline = "🔥 Keep Your 1-Day Streak Alive!";
        subtext = "Order today to extend your streak to 2 consecutive days (1/4 days).";
        badgeText = "1 / 4 Days";
      } else if (count === 2) {
        headline = "🔥 Keep Your 2-Day Streak Going!";
        subtext = "Order today to extend your streak to 3 consecutive days (2/4 days).";
        badgeText = "2 / 4 Days";
      } else if (count === 3) {
        headline = "🔥 3-Day Streak at Stake!";
        subtext = "Order today to complete 4 consecutive days and unlock 15% OFF + FREE DELIVERY!";
        badgeText = "3 / 4 Days";
      }
    } else {
      // Gap in streak (diff > 1): streak was broken
      count = 0;
      streakStatus = 'broken';
      headline = "🔥 Start a New 4-Day Streak";
      subtext = "Order 4 consecutive days (e.g. Mon, Tue, Wed, Thu) to get 15% OFF + FREE DELIVERY.";
      badgeText = "0 / 4 Days";
    }
  }

  const dots = [count >= 1, count >= 2, count >= 3, count >= 4];

  return {
    count,
    max: 4,
    dots,
    isUnlocked,
    streakStatus,
    headline,
    subtext,
    badgeText,
    lastOrderDate: record.lastOrderDate,
    streakHistory: record.streakHistory || [],
    rewardCycle: record.rewardCycle || 1,
    totalRewardsRedeemed: record.totalRewardsRedeemed || 0,
  };
}
