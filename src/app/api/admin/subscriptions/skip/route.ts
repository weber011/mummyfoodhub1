import { NextRequest, NextResponse } from 'next/server';
import { redisGet } from '@/lib/redis';
import { isAuthorizedAdmin } from '@/lib/admin-auth';
import { getUserById } from '@/lib/auth';
import { getIstDateStringToday } from '@/lib/delivery-timing';
import { recordMultiDaySkip } from '@/lib/meal-skip';
import { getSubscriptionBalance } from '@/lib/subscriptions';
import { sendSkipConfirmationEmail } from '@/lib/email';
import { createNotification } from '@/lib/notifications';
import type { UserSubscription } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * POST /api/admin/subscriptions/skip
 * Allows Admin to record single or multi-day (N days) leave on behalf of a subscriber.
 */
export async function POST(req: NextRequest) {
  if (!(await isAuthorizedAdmin(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { subscriptionId, startDate, days = 1, mealType = 'all', reason } = body;

    if (!subscriptionId) {
      return NextResponse.json({ error: 'subscriptionId is required.' }, { status: 400 });
    }

    const sub = await redisGet<UserSubscription>(`subscription:${subscriptionId}`);
    if (!sub) {
      return NextResponse.json({ error: 'Subscription not found.' }, { status: 404 });
    }

    const resolvedStart = startDate || getIstDateStringToday();
    const resolvedDays = Math.max(1, Math.min(30, Number(days) || 1));
    const resolvedMealType: 'lunch' | 'dinner' | 'all' =
      mealType === 'lunch' || mealType === 'dinner' ? mealType : 'all';

    const result = await recordMultiDaySkip({
      subscription: sub,
      userId: sub.userId,
      startDate: resolvedStart,
      days: resolvedDays,
      mealType: resolvedMealType,
      reason: reason || `Admin logged ${resolvedDays}-day leave`,
      isAdmin: true,
    });

    if (!result.success) {
      return NextResponse.json({ error: result.reason || 'Failed to record leave.' }, { status: 400 });
    }

    const freshSub = (await redisGet<UserSubscription>(`subscription:${sub.id}`)) || sub;
    const balance = getSubscriptionBalance(freshSub);
    const user = await getUserById(sub.userId);
    const email = sub.customerEmail || user?.email;
    const name = sub.customerName || user?.name || 'Customer';

    if (email) {
      const dateRangeLabel =
        result.skippedDates.length > 1
          ? `${result.skippedDates[0]} to ${result.skippedDates[result.skippedDates.length - 1]} (${result.skippedCount} meals)`
          : result.skippedDates[0];

      sendSkipConfirmationEmail(email, name, {
        mealType: resolvedMealType === 'dinner' ? 'dinner' : 'lunch',
        date: dateRangeLabel,
        menu: `${resolvedDays}-day leave (${resolvedMealType})`,
        totalMeals: balance.totalMeals,
        usedMeals: balance.usedMeals,
        skippedMeals: balance.skippedMeals,
        remainingMeals: balance.remainingMeals,
      }).catch((err) => console.error('[admin multi-day skip email]', err));
    }

    createNotification(
      sub.userId,
      'meal_skip_confirmed',
      `Leave Recorded (${resolvedDays} Day${resolvedDays > 1 ? 's' : ''})`,
      `Your meals from ${result.skippedDates[0]} to ${result.skippedDates[result.skippedDates.length - 1]} have been skipped without deducting your balance (${balance.remainingMeals} meals left).`
    ).catch(console.error);

    return NextResponse.json({
      success: true,
      message: `Recorded leave for ${result.skippedCount} meal(s) across ${result.skippedDates.length} day(s).`,
      skippedCount: result.skippedCount,
      skippedDates: result.skippedDates,
      balance,
      subscription: freshSub,
    });
  } catch (e: any) {
    console.error('[admin/subscriptions/skip POST]', e);
    return NextResponse.json({ error: 'Failed to log customer leave.' }, { status: 500 });
  }
}
