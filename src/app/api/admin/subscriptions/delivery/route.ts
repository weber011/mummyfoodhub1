import { NextRequest, NextResponse } from 'next/server';
import { logDelivery, getDeliveryLog, setDailyMealDeliveryCount } from '@/lib/subscriptions';
import { sendDeliveryNotificationEmail } from '@/lib/email';
import { getUserById } from '@/lib/auth';
import { redisGet } from '@/lib/redis';
import { isAuthorizedAdmin } from '@/lib/admin-auth';
import type { UserSubscription } from '@/lib/types';

export const dynamic = 'force-dynamic';

// POST: Admin logs a delivery entry or updates exact per-date meal count for a subscription
export async function POST(req: NextRequest) {
  if (!(await isAuthorizedAdmin(req))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const body = await req.json();
    const { action, subscriptionId, userId, date, status, notes, notifyCustomer, mealType, quantity, count } = body;

    if (action === 'set_slot_count') {
      if (!subscriptionId || !date || !mealType || (count === undefined && quantity === undefined)) {
        return NextResponse.json({ error: 'Missing required fields for slot count update.' }, { status: 400 });
      }
      if (!['breakfast', 'lunch', 'dinner'].includes(mealType)) {
        return NextResponse.json({ error: 'Invalid mealType.' }, { status: 400 });
      }

      const targetCount = Number(count ?? quantity ?? 0);
      const result = await setDailyMealDeliveryCount({
        subscriptionId,
        userId: userId || '',
        date,
        mealType,
        count: targetCount,
        notes,
        notifyCustomer: Boolean(notifyCustomer),
      });

      if (!result.subscription) {
        return NextResponse.json({ error: result.error || 'Subscription not found.' }, { status: 404 });
      }
      if (result.error) {
        return NextResponse.json(
          { error: result.error, locked: result.locked, limitReached: result.limitReached },
          { status: result.statusCode || 400 }
        );
      }

      if (notifyCustomer && targetCount > 0 && result.subscription.customerEmail) {
        sendDeliveryNotificationEmail(
          result.subscription.customerEmail,
          result.subscription.customerName || 'Customer',
          result.subscription.planName,
          date,
          'delivered',
          notes || `${mealType.toUpperCase()} (${targetCount}x) delivered`,
        ).catch(e => console.error('[delivery slot notify email]', e));
      }

      return NextResponse.json({
        success: true,
        subscription: result.subscription,
        delivery: result.delivery,
        delta: result.delta,
      });
    }

    if (!subscriptionId || !userId || !date || !status) {
      return NextResponse.json({ error: 'Missing required fields.' }, { status: 400 });
    }

    const qty = Math.max(1, Number(quantity ?? count ?? 1));
    const entry = await logDelivery({ subscriptionId, userId, date, status, notes, notifyCustomer, mealType, quantity: qty });

    // Optionally email the customer
    if (notifyCustomer) {
      const sub = await redisGet<UserSubscription>(`subscription:${subscriptionId}`);
      if (sub && sub.customerEmail) {
        const user = await getUserById(userId);
        sendDeliveryNotificationEmail(
          sub.customerEmail,
          sub.customerName || user?.name || 'Customer',
          sub.planName,
          date,
          status,
          notes || '',
        ).catch(e => console.error('[delivery notify email]', e));
      }
    }

    return NextResponse.json({ success: true, delivery: entry });
  } catch (e: any) {
    console.error('[admin/subscriptions/delivery POST]', e);
    return NextResponse.json({ error: 'Server error.' }, { status: 500 });
  }
}

// GET: Admin fetches delivery log for a specific subscription
export async function GET(req: NextRequest) {
  if (!(await isAuthorizedAdmin(req))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const subscriptionId = searchParams.get('subscriptionId');
  if (!subscriptionId) return NextResponse.json({ error: 'subscriptionId required' }, { status: 400 });

  const log = await getDeliveryLog(subscriptionId);
  return NextResponse.json({ deliveries: log }, { headers: { 'Cache-Control': 'no-store' } });
}
