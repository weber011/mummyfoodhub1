import { NextRequest, NextResponse } from 'next/server';
import { createSubscription } from '@/lib/subscriptions';
import { sendSubscriptionActivatedFullEmail } from '@/lib/email';
import { generateDailyMeals } from '@/lib/meals';
import { getIstDateString, getAdminSettings } from '@/lib/settings';
import { addDaysToIstDate } from '@/lib/delivery-timing';
import { getUserByEmail, createUser } from '@/lib/auth';
import { getCanonicalPlans, resolvePlanEntitlements } from '@/lib/plans';
import { redisGet } from '@/lib/redis';
import type { BasePlanType } from '@/lib/types';

const ADMIN_USER = 'mummyfoodhubnoida';
const ADMIN_PASS = 'webbybuilderranchi';

function isAdmin(req: NextRequest) {
  const authHeader = req.headers.get('authorization');
  if (!authHeader) return false;
  const [scheme, credentials] = authHeader.split(' ');
  if (scheme !== 'Basic' || !credentials) return false;
  const [username, password] = Buffer.from(credentials, 'base64').toString('utf-8').split(':');
  return username === ADMIN_USER && password === ADMIN_PASS;
}

// POST: Admin manually adds an offline customer subscription
export async function POST(req: NextRequest) {
  if (!isAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const body = await req.json();
    const {
      customerName,
      customerEmail,
      customerPhone,
      basePlan, // 'lunch' | 'dinner' | 'complete'
      hasBreakfastAddon, // boolean
      startDate,
      paymentStatus = 'paid',
      paymentMethod = 'Cash',
      utr,
      address,
      sector = '106',
      landmark,
      deliveryType = 'Office Gate',
      deliveryTime = 'Lunch (12:30 - 2 PM)',
      notes,
      separateAddresses,
      breakfastDelivery,
      lunchDelivery,
      dinnerDelivery,
    } = body;

    // Strict validation: Reject Breakfast Only
    if (basePlan === 'breakfast_only' || (!basePlan && hasBreakfastAddon)) {
      return NextResponse.json(
        { error: 'Breakfast is an add-on only and cannot be created independently. Please select a Base Plan (Lunch, Dinner, or Complete).' },
        { status: 400 }
      );
    }

    if (!customerName || !customerPhone || !basePlan || !startDate || !address) {
      return NextResponse.json({ error: 'Missing required fields: Name, Phone, Base Plan, Start Date, Address are required.' }, { status: 400 });
    }

    const siteData = await redisGet<any>('siteData');
    const canonicalPlans = getCanonicalPlans(siteData?.subscriptionPlans, siteData?.plansSeedVersion);
    const customPlan = body.planId ? canonicalPlans.find((p) => p.id === body.planId) : undefined;

    const bPlan: BasePlanType =
      customPlan?.basePlan ? customPlan.basePlan :
      basePlan === 'basic' ? 'basic' :
      basePlan === 'full' ? 'full' :
      basePlan === 'lunch_and_dinner' || basePlan === 'complete' ? 'lunch_and_dinner' :
      basePlan === 'dinner' ? 'dinner' :
      basePlan === 'custom' ? 'custom' : 'lunch';

    const resolvedCustom = customPlan ? resolvePlanEntitlements(customPlan) : null;
    const isFull = bPlan === 'full';
    const isBasic = bPlan === 'basic';
    const isLunchAndDinner = bPlan === 'lunch_and_dinner';
    const isDinner = bPlan === 'dinner';
    const breakfast = isFull || (!isBasic && Boolean(hasBreakfastAddon));

    // Calculate entitlements & validity
    let lunchMeals = resolvedCustom
      ? resolvedCustom.lunchMeals
      : isFull || isLunchAndDinner
        ? 26
        : isBasic
          ? (body.mealSlot === 'dinner' ? 0 : 12)
          : isDinner
            ? 0
            : 26;
    let dinnerMeals = resolvedCustom
      ? resolvedCustom.dinnerMeals
      : isFull || isLunchAndDinner
        ? 30
        : isBasic
          ? (body.mealSlot === 'dinner' ? 12 : 0)
          : isDinner
            ? 30
            : 0;
    let breakfastMeals = resolvedCustom
      ? (resolvedCustom.breakfastMeals || (breakfast ? 26 : 0))
      : breakfast
        ? 26
        : 0;
    let totalMeals = resolvedCustom
      ? resolvedCustom.totalMeals + (breakfast && !resolvedCustom.breakfastMeals ? 26 : 0)
      : lunchMeals + dinnerMeals + breakfastMeals;

    const validityDays = resolvedCustom
      ? resolvedCustom.validityDays
      : isDinner || isLunchAndDinner || isFull
        ? 60
        : isBasic
          ? 20
          : 56;
    const end = addDaysToIstDate(startDate, validityDays - 1);

    const planName = customPlan
      ? `${customPlan.name}${breakfast && !customPlan.breakfastMeals ? ' + Breakfast' : ''}`
      : isBasic
        ? 'Basic Plan (12 Meals)'
        : isFull
          ? 'Complete Plan'
          : isLunchAndDinner
            ? (breakfast ? 'Lunch and Dinner + Breakfast' : 'Lunch and Dinner Plan')
            : isDinner
              ? (breakfast ? 'Dinner + Breakfast' : 'Dinner Plan')
              : (breakfast ? 'Lunch + Breakfast' : 'Lunch Plan');

    const planPrice = customPlan
      ? customPlan.price + (breakfast && !customPlan.breakfastMeals ? 1620 : 0)
      : isBasic
        ? 1080
        : isFull
          ? 5999
          : isLunchAndDinner
            ? (breakfast ? 6019 : 4399)
            : isDinner
              ? (breakfast ? 4120 : 2500)
              : (breakfast ? 3719 : 2099);

    const resolvedMealType: 'lunch' | 'dinner' | 'both' = resolvedCustom
      ? resolvedCustom.mealType
      : isBasic
        ? (body.mealSlot === 'dinner' ? 'dinner' : 'lunch')
        : (isFull || isLunchAndDinner)
          ? 'both'
          : isDinner
            ? 'dinner'
            : 'lunch';

    // 1. Link or Create customer account if email provided
    let userId = `offline_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    if (customerEmail) {
      const existingUser = await getUserByEmail(customerEmail);
      if (existingUser) {
        userId = existingUser.id;
      } else {
        const newUser = await createUser({
          email: customerEmail,
          name: customerName,
          phone: customerPhone,
        });
        userId = newUser.id;
      }
    }

    // 2. Create subscription record
    const sub = await createSubscription({
      userId,
      planId: customPlan?.id || `plan-${bPlan}${breakfast ? '-breakfast' : ''}`,
      planName,
      planPrice,
      basePlan: bPlan,
      hasBreakfastAddon: breakfast,
      startDate,
      endDate: end,
      validityDays,
      status: 'active',
      totalMeals,
      usedMeals: 0,
      skippedMeals: 0,
      expiredMeals: 0,
      transferredMeals: 0,
      lunchTotalMeals: lunchMeals,
      lunchUsedMeals: 0,
      lunchSkippedMeals: 0,
      lunchTransferredMeals: 0,
      dinnerTotalMeals: dinnerMeals,
      dinnerUsedMeals: 0,
      dinnerSkippedMeals: 0,
      dinnerTransferredMeals: 0,
      breakfastTotalMeals: breakfastMeals,
      breakfastUsedMeals: 0,
      breakfastSkippedMeals: 0,
      breakfastTransferredMeals: 0,
      mealType: resolvedMealType,
      deliveryPreference: (deliveryType && deliveryType.toLowerCase().includes('door')) ? 'doorstep' : 'gate',
      discountPercentage: 10,
      customerName,
      customerEmail: customerEmail || '',
      customerPhone,
      address,
      sector,
      landmark: landmark || '',
      deliveryType: deliveryType || ((deliveryType && deliveryType.toLowerCase().includes('door')) ? 'Doorstep Delivery' : 'Gate Delivery'),
      deliveryTime: deliveryTime || (isDinner ? 'Dinner (8:00 PM - 9:30 PM)' : 'Lunch (12:30 PM - 2:00 PM)'),
      notes: notes || '',
      utr: utr || '',
      isOffline: true,
      paymentStatus: paymentStatus as 'paid' | 'pending',
      paymentMethod,
      separateAddresses: Boolean(separateAddresses),
      breakfastDelivery: breakfastDelivery || undefined,
      lunchDelivery: lunchDelivery || undefined,
      dinnerDelivery: dinnerDelivery || undefined,
    });

    // 3. Generate initial meal record for today if within date range
    const today = getIstDateString();
    if (today >= startDate && today <= end) {
      await generateDailyMeals(today, [sub], 'Fresh Homemade Thali').catch(console.error);
    }

    // 4. Send activation email if customer email provided
    if (customerEmail) {
      const settings = await getAdminSettings();
      sendSubscriptionActivatedFullEmail(customerEmail, customerName, {
        planName,
        planPrice,
        totalMeals,
        mealType: resolvedMealType,
        startDate,
        endDate: end,
        validityDays,
        lunchSkipCutoff: settings.lunchSkipCutoff,
        dinnerSkipCutoff: settings.dinnerSkipCutoff,
      }).catch(e => console.error('[offline subscriber email]', e));
    }

    return NextResponse.json({ success: true, subscription: sub });
  } catch (e: any) {
    console.error('[admin/subscriptions/offline POST]', e);
    return NextResponse.json({ error: 'Server error: ' + e.message }, { status: 500 });
  }
}
