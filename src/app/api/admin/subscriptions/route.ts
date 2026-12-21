import { NextRequest, NextResponse } from 'next/server';
import { getAllSubscriptions, createSubscription, updateSubscription } from '@/lib/subscriptions';
import { getUserById, getUserByEmail } from '@/lib/auth';
import { sendSubscriptionActivatedEmail } from '@/lib/email';
import { isAuthorizedAdmin } from '@/lib/admin-auth';
import { redisGet, redisSet, redisDel } from '@/lib/redis';
import type { UserSubscription } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!(await isAuthorizedAdmin(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const subscriptions = await getAllSubscriptions();
  return NextResponse.json({ subscriptions }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest) {
  if (!(await isAuthorizedAdmin(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await req.json();
    const { userId, planId, planName, startDate, endDate, totalMeals } = body;

    if (!userId || !planId || !planName || !startDate || !endDate) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const user = await getUserById(userId);
    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const sub = await createSubscription({
      userId,
      planId,
      planName,
      startDate,
      endDate,
      status: 'active',
      totalMeals: totalMeals ? Number(totalMeals) : undefined,
      usedMeals: 0,
      discountPercentage: 10,
    });

    // Notify customer by email (fire-and-forget)
    sendSubscriptionActivatedEmail(user.email, user.name, sub).catch((err) =>
      console.error('[admin/subscriptions POST] email send failed:', err?.message)
    );

    return NextResponse.json({ success: true, subscription: sub });
  } catch (e: any) {
    console.error('[admin/subscriptions POST]', e);
    return NextResponse.json({ error: 'Failed to create subscription.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  if (!(await isAuthorizedAdmin(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await req.json();
    const { id, updates } = body;

    if (!id || !updates) {
      return NextResponse.json({ error: 'Missing id or updates' }, { status: 400 });
    }

    const existing = await redisGet<UserSubscription>(`subscription:${id}`);
    if (!existing) {
      return NextResponse.json({ error: 'Subscription not found' }, { status: 404 });
    }

    // Sanitize numeric fields if passed
    const cleanUpdates: Partial<UserSubscription> = { ...updates };
    if (updates.totalMeals !== undefined) cleanUpdates.totalMeals = Number(updates.totalMeals);
    if (updates.usedMeals !== undefined) cleanUpdates.usedMeals = Math.max(0, Number(updates.usedMeals));
    if (updates.planPrice !== undefined) cleanUpdates.planPrice = Number(updates.planPrice);
    if (updates.validityDays !== undefined) cleanUpdates.validityDays = Number(updates.validityDays);
    if (typeof updates.customerEmail === 'string') {
      cleanUpdates.customerEmail = updates.customerEmail.toLowerCase().trim();
    }

    const sub = await updateSubscription(id, cleanUpdates);
    if (!sub) {
      return NextResponse.json({ error: 'Subscription not found' }, { status: 404 });
    }

    // Also keep linked registered user record in sync when customer details (wrong email/phone/address/name) are fixed in Admin
    if (sub.userId && !sub.userId.startsWith('offline_')) {
      const user = await getUserById(sub.userId);
      if (user) {
        const oldEmail = user.email.toLowerCase().trim();
        const nextEmail = cleanUpdates.customerEmail || oldEmail;
        if (nextEmail && nextEmail !== oldEmail) {
          const collision = await getUserByEmail(nextEmail);
          if (!collision || collision.id === user.id) {
            await redisDel(`email_to_id:${oldEmail}`);
            await redisSet(`email_to_id:${nextEmail}`, user.id);
          }
        }
        await redisSet(`user:${user.id}`, {
          ...user,
          ...(cleanUpdates.customerName ? { name: cleanUpdates.customerName } : {}),
          ...(nextEmail ? { email: nextEmail } : {}),
          ...(cleanUpdates.customerPhone ? { phone: cleanUpdates.customerPhone } : {}),
          ...(cleanUpdates.address ? { address: cleanUpdates.address } : {}),
          ...(cleanUpdates.sector ? { sector: cleanUpdates.sector } : {}),
          ...(cleanUpdates.landmark !== undefined ? { landmark: cleanUpdates.landmark } : {}),
        });
      }
    }

    return NextResponse.json({ success: true, subscription: sub }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e: any) {
    console.error('[admin/subscriptions PATCH]', e);
    return NextResponse.json({ error: 'Failed to update subscription.' }, { status: 500 });
  }
}
