import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { redisGet, redisSet, redisLPush, redisLRange } from '@/lib/redis';
import { getIstDateString } from '@/lib/settings';
import { getSessionFromRequest } from '@/lib/session';
import { isAuthorizedAdmin } from '@/lib/admin-auth';
import { sendThaliSelectionEmails } from '@/lib/email';
import { createNotification } from '@/lib/notifications';
import { getUserSubscriptions } from '@/lib/subscriptions';
import { getMealForDate, updateMeal } from '@/lib/meals';
import type { ThaliSelection } from '@/lib/types';

export const dynamic = 'force-dynamic';

async function loadSiteData(): Promise<any> {
  const fromRedis = await redisGet<any>('siteData');
  if (fromRedis) return fromRedis;
  try {
    const raw = fs.readFileSync(path.join(process.cwd(), 'public', 'data', 'site.json'), 'utf-8');
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const date = searchParams.get('date') || getIstDateString();
  const isAdminQuery = searchParams.get('admin') === '1';

  if (isAdminQuery) {
    if (!(await isAuthorizedAdmin(req))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const ids = await redisLRange<string>(`thali_selections:${date}`, 0, 299);
    const items = await Promise.all(ids.map((id) => redisGet<ThaliSelection>(`thali_selection:${id}`)));
    const selections = (items.filter(Boolean) as ThaliSelection[]).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    return NextResponse.json({ date, selections }, { headers: { 'Cache-Control': 'no-store' } });
  }

  const siteData = await loadSiteData();
  const todayMenu: any[] = Array.isArray(siteData.todayMenu) ? siteData.todayMenu : [];
  const settings = siteData.settings || {};

  return NextResponse.json(
    {
      date,
      todayMenu,
      paneer: {
        lunchAvailable: Boolean(settings.paneerAvailableLunch),
        lunchName: settings.paneerNameLunch || 'Paneer Special',
        dinnerAvailable: Boolean(settings.paneerAvailableDinner),
        dinnerName: settings.paneerNameDinner || 'Paneer Special',
      },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSessionFromRequest(req);
    const body = await req.json();
    const {
      date: reqDate,
      mealType,
      customerName,
      customerEmail,
      customerPhone,
      thaliTitle,
      selectedSabjis,
      breadOrRice,
      extras,
      notes,
    } = body;

    const date = reqDate || getIstDateString();
    const mType: 'lunch' | 'dinner' = mealType === 'dinner' ? 'dinner' : 'lunch';

    if (!customerName || !customerEmail || !Array.isArray(selectedSabjis) || selectedSabjis.length === 0) {
      return NextResponse.json(
        { error: 'Please enter your name, email, and select at least 1 sabji for your thali.' },
        { status: 400 }
      );
    }

    const selection: ThaliSelection = {
      id: randomUUID(),
      date,
      mealType: mType,
      customerName: String(customerName).trim(),
      customerEmail: String(customerEmail).trim().toLowerCase(),
      customerPhone: customerPhone ? String(customerPhone).trim() : undefined,
      userId: session?.userId,
      thaliTitle: String(thaliTitle || (mType === 'dinner' ? 'Dinner Thali' : 'Lunch Thali')),
      selectedSabjis: selectedSabjis.map(String),
      breadOrRice: breadOrRice ? String(breadOrRice) : undefined,
      extras: Array.isArray(extras) ? extras.map(String) : undefined,
      notes: notes ? String(notes).trim() : undefined,
      createdAt: new Date().toISOString(),
    };

    await redisSet(`thali_selection:${selection.id}`, selection);
    await redisLPush(`thali_selections:${date}`, selection.id);

    // If user is logged in and has an active subscription, update today's scheduled meal menu display
    if (session?.userId) {
      const subs = await getUserSubscriptions(session.userId);
      const activeSub = subs.find((s) => s.status === 'active' && s.endDate >= date);
      if (activeSub) {
        const meal = await getMealForDate(activeSub.id, mType, date);
        if (meal) {
          const customDesc = `${selection.thaliTitle}: ${selection.selectedSabjis.join(' + ')}${
            selection.breadOrRice ? ` + ${selection.breadOrRice}` : ''
          }`;
          await updateMeal(meal.id, { menu: customDesc });
        }
      }
    }

    // Push thali selection emails to BOTH Owner & Customer
    await sendThaliSelectionEmails(selection).catch((err) =>
      console.error('[thali-selection email]', err)
    );

    await createNotification(
      'admin',
      'order_placed',
      `Thali Choice (${mType.toUpperCase()}) — ${selection.customerName}`,
      `${selection.selectedSabjis.join(', ')}${selection.breadOrRice ? ` • ${selection.breadOrRice}` : ''}`
    ).catch(() => {});

    return NextResponse.json({ success: true, selection });
  } catch (e: any) {
    console.error('[thali-selection POST]', e);
    return NextResponse.json({ error: 'Failed to save thali selection.' }, { status: 500 });
  }
}
