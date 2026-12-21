import { NextRequest, NextResponse } from 'next/server';
import { getAllSubscriptions, updateSubscription } from '@/lib/subscriptions';
import { getIstDateStringToday } from '@/lib/delivery-timing';
import { sendSubscriptionExpiringEmail, sendSubscriptionExpiredEmail } from '@/lib/email';
import { createNotification } from '@/lib/notifications';
import { getUserById } from '@/lib/auth';

async function checkAndExpireSubscriptions() {
  const subs = await getAllSubscriptions();
  const activeSubs = subs.filter(s => s.status === 'active');
  const todayStr = getIstDateStringToday();

  const istDayDiff = (endStr: string, curStr: string): number => {
    const [ey, em, ed] = endStr.split('-').map(Number);
    const [cy, cm, cd] = curStr.split('-').map(Number);
    return Math.round((Date.UTC(ey, em - 1, ed) - Date.UTC(cy, cm - 1, cd)) / 86400000);
  };

  for (const sub of activeSubs) {
    const user = await getUserById(sub.userId);

    // Expiry check strictly AFTER endDate passes in IST (never premature 30-day cutoff)
    if (sub.endDate && todayStr > sub.endDate) {
      const expiredMeals = Math.max(0, (sub.totalMeals ?? 0) - (sub.usedMeals ?? 0));
      await updateSubscription(sub.id, { status: 'expired', expiredMeals });
      if (user) {
        sendSubscriptionExpiredEmail(user.email, user.name, sub).catch(e => console.error(e));
        createNotification(sub.userId, 'subscription_expired', 'Subscription Expired', `Your ${sub.planName} subscription has expired.`).catch(e => console.error(e));
      }
      continue;
    }

    if (!user || !sub.endDate) continue;
    const diffDays = istDayDiff(sub.endDate, todayStr);

    // 3-day reminder
    if (diffDays <= 3 && diffDays >= 0 && !sub.reminderSentAt) {
      await updateSubscription(sub.id, { reminderSentAt: new Date().toISOString() });
      sendSubscriptionExpiringEmail(user.email, user.name, sub, Math.max(1, diffDays)).catch(e => console.error(e));
      createNotification(sub.userId, 'subscription_expiring', 'Subscription Expiring Soon', `Your ${sub.planName} subscription expires in ${Math.max(1, diffDays)} day(s).`).catch(e => console.error(e));
    }
  }
}

export async function GET(req: NextRequest) {
  // Validate Vercel Cron Secret to ensure this is only called by Vercel
  const authHeader = req.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET?.trim();
  
  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await checkAndExpireSubscriptions();
    return NextResponse.json({ success: true, message: 'Subscription cron ran successfully' });
  } catch (error: any) {
    console.error('[cron/subscriptions]', error);
    return NextResponse.json({ error: 'Failed to run subscription cron' }, { status: 500 });
  }
}
