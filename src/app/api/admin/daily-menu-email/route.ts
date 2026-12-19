import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { isAuthorizedAdmin } from '@/lib/admin-auth';
import { redisGet } from '@/lib/redis';
import { getAllSubscriptions } from '@/lib/subscriptions';
import { getAllUsers, getUserById } from '@/lib/auth';
import { getIstDateString } from '@/lib/settings';
import { sendDailyMenuBroadcastEmail } from '@/lib/email';
import { getMealsByDateAndType, updateMeal } from '@/lib/meals';

export const dynamic = 'force-dynamic';

async function loadSiteData(): Promise<any> {
  const fromRedis = await redisGet<any>('siteData');
  if (fromRedis) return fromRedis;
  try {
    const raw = fs.readFileSync(path.join(process.cwd(), 'public', 'data', 'site.json'), 'utf-8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  if (!(await isAuthorizedAdmin(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const mealType: 'lunch' | 'dinner' = body.mealType === 'dinner' ? 'dinner' : 'lunch';
    const audience: 'subscribers' | 'all' = body.audience === 'all' ? 'all' : 'subscribers';
    const date = body.date || getIstDateString();

    const siteData = await loadSiteData();
    if (!siteData) {
      return NextResponse.json({ error: 'Site data not found.' }, { status: 404 });
    }

    const todayMenu: any[] = Array.isArray(siteData.todayMenu) ? siteData.todayMenu : [];
    const matchingItems = todayMenu.filter((item) => {
      const text = `${item.id || ''} ${item.title || ''} ${item.badge || ''}`.toLowerCase();
      return text.includes(mealType) && !item.disabled;
    });

    const menuToSend = (matchingItems.length > 0 ? matchingItems : todayMenu.filter((i) => !i.disabled)).map((i) => ({
      title: i.title || 'Homestyle Thali',
      price: Number(i.price || 99),
      items: Array.isArray(i.items) ? i.items : [],
      sabjiOptions: Array.isArray(i.sabjiOptions) ? i.sabjiOptions : [],
    }));

    if (menuToSend.length === 0) {
      return NextResponse.json(
        { error: `No active ${mealType} items found in Today's Menu. Please enable/add ${mealType} items first.` },
        { status: 400 }
      );
    }

    const settings = siteData.settings || {};
    const paneerDish =
      mealType === 'lunch'
        ? settings.paneerAvailableLunch
          ? settings.paneerNameLunch || 'Paneer Special'
          : null
        : settings.paneerAvailableDinner
          ? settings.paneerNameDinner || 'Paneer Special'
          : null;

    // Update scheduled meals' menu string for today so customer dashboards show the updated menu too
    const summaryMenuText = menuToSend
      .map((m) => `${m.title}${m.sabjiOptions?.length ? ` (${m.sabjiOptions.join(', ')})` : ''}`)
      .join(' | ');
    const todaysMeals = await getMealsByDateAndType(date, mealType);
    await Promise.allSettled(
      todaysMeals.map((m) => updateMeal(m.id, { menu: summaryMenuText }))
    );

    // Build deduplicated recipient map (email -> name)
    const recipients = new Map<string, string>();
    const allSubs = await getAllSubscriptions();
    const activeSubs = allSubs.filter((s) => s.status === 'active' && s.endDate >= date);

    for (const sub of activeSubs) {
      let email = sub.customerEmail?.trim().toLowerCase();
      let name = sub.customerName || 'Valued Subscriber';
      if (!email && sub.userId && !sub.userId.startsWith('offline_')) {
        const u = await getUserById(sub.userId);
        if (u?.email) {
          email = u.email.trim().toLowerCase();
          name = u.name || name;
        }
      }
      if (email && email.includes('@')) {
        recipients.set(email, name);
      }
    }

    if (audience === 'all') {
      const users = await getAllUsers();
      for (const u of users) {
        if (u.email && u.email.includes('@')) {
          const email = u.email.trim().toLowerCase();
          if (!recipients.has(email)) {
            recipients.set(email, u.name || 'Customer');
          }
        }
      }
    }

    if (recipients.size === 0) {
      return NextResponse.json({
        success: true,
        sentCount: 0,
        message: 'No customer email addresses found for the selected audience.',
      });
    }

    const sendResults = await Promise.allSettled(
      Array.from(recipients.entries()).map(([email, name]) =>
        sendDailyMenuBroadcastEmail(email, name, {
          mealType,
          date,
          menuItems: menuToSend,
          paneerDish,
        })
      )
    );

    const sentCount = sendResults.filter((r) => r.status === 'fulfilled').length;

    return NextResponse.json({
      success: true,
      mealType,
      date,
      audience,
      sentCount,
      totalRecipients: recipients.size,
    });
  } catch (e: any) {
    console.error('[admin/daily-menu-email POST]', e);
    return NextResponse.json({ error: 'Failed to send daily menu emails: ' + e.message }, { status: 500 });
  }
}
