import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma';
import { AuthenticatedRequest, requireAuth } from '../middleware/requireAuth';
import { websiteSubscriptionsApi } from '../services/websiteClient';
import { redisSyncWorker } from '../worker/redisSyncWorker';
import { addDaysIstDateStr, getIstDateStr } from '../utils/ist';

const router = Router();
router.use(requireAuth);

router.get('/overview', async (req, res) => {
  const filter = String(req.query.filter || 'all').toLowerCase();
  const search = String(req.query.search || '').trim();
  const todayIst = getIstDateStr();
  const expiringCutoff = addDaysIstDateStr(todayIst, 7);

  const where: Prisma.SubscriptionWhereInput = {};
  if (filter === 'active') {
    where.status = 'active';
    where.endDate = { gte: todayIst };
  } else if (filter === 'expiring') {
    where.status = 'active';
    where.endDate = { gte: todayIst, lte: expiringCutoff };
  } else if (filter === 'expired') {
    where.OR = [{ status: 'expired' }, { status: 'active', endDate: { lt: todayIst } }];
  } else if (filter === 'paused') {
    where.status = 'paused';
  } else if (filter === 'cancelled') {
    where.status = 'cancelled';
  }

  if (search) {
    const searchCond: Prisma.SubscriptionWhereInput[] = [
      { customerName: { contains: search, mode: 'insensitive' } },
      { customerPhone: { contains: search, mode: 'insensitive' } },
      { customerEmail: { contains: search, mode: 'insensitive' } },
      { sector: { contains: search, mode: 'insensitive' } },
      { planName: { contains: search, mode: 'insensitive' } },
    ];
    if (where.OR) {
      where.AND = [{ OR: where.OR }, { OR: searchCond }];
      delete where.OR;
    } else {
      where.OR = searchCond;
    }
  }

  const [subscriptions, requests, plans, counts] = await Promise.all([
    prisma.subscription.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 300,
    }),
    prisma.subscriptionRequest.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
    }),
    prisma.subscriptionPlan.findMany({
      orderBy: { price: 'asc' },
    }),
    Promise.all([
      prisma.subscription.count({ where: { status: 'active', endDate: { gte: todayIst } } }),
      prisma.subscription.count({
        where: { status: 'active', endDate: { gte: todayIst, lte: expiringCutoff } },
      }),
      prisma.subscription.count({
        where: { OR: [{ status: 'expired' }, { status: 'active', endDate: { lt: todayIst } }] },
      }),
      prisma.subscription.count({ where: { status: 'paused' } }),
      prisma.subscription.count({ where: { status: 'cancelled' } }),
      prisma.subscriptionRequest.count({ where: { status: 'pending' } }),
      prisma.subscription.count(),
    ]),
  ]);

  const enrichedSubs = subscriptions.map((s) => {
    const raw = (s.rawPayload || {}) as Record<string, any>;
    const remainingMeals = Math.max(0, (s.totalMeals || 0) - (s.usedMeals || 0));
    const isExpiredByValidity = Boolean(s.endDate && todayIst > s.endDate);
    const effectiveStatus =
      s.status === 'active' && isExpiredByValidity ? 'expired' : s.status;
    let daysRemaining = 0;
    if (s.endDate && todayIst <= s.endDate) {
      const [ey, em, ed] = s.endDate.split('-').map(Number);
      const [cy, cm, cd] = todayIst.split('-').map(Number);
      daysRemaining = Math.max(
        1,
        Math.round((Date.UTC(ey, em - 1, ed) - Date.UTC(cy, cm - 1, cd)) / 86400000) + 1
      );
    }
    return {
      ...s,
      status: effectiveStatus,
      isExpiredByValidity,
      hasBreakfastAddon: Boolean(raw.hasBreakfastAddon),
      remainingMeals,
      daysRemaining,
      renewalDate: s.renewalDate || s.endDate,
    };
  });

  res.json({
    todayIst,
    subscriptions: enrichedSubs,
    requests,
    plans,
    summary: {
      activeCount: counts[0],
      expiringCount: counts[1],
      expiredCount: counts[2],
      pausedCount: counts[3],
      cancelledCount: counts[4],
      pendingRequestsCount: counts[5],
      totalCount: counts[6],
    },
  });
});

router.get('/daily-orders', async (req, res) => {
  const date = String(req.query.date || getIstDateStr());
  const mealType = String(req.query.mealType || 'all').toLowerCase();
  const status = String(req.query.status || 'all').toLowerCase();

  // Pull live website meals & thali selections when available so ungenerated dates auto-create on website
  const [liveMealsRes, liveThaliRes] = await Promise.all([
    websiteSubscriptionsApi.getDailyMeals(
      date,
      mealType !== 'all' ? mealType : undefined,
      status !== 'all' ? status : undefined
    ),
    websiteSubscriptionsApi.getThaliSelections(date),
  ]);

  if (liveMealsRes.ok && redisSyncWorker.isConfigured()) {
    await redisSyncWorker.runTick().catch(() => {});
  }

  const where: Prisma.SubscriptionOrderWhereInput = { scheduledDate: date };
  if (mealType !== 'all') where.mealType = mealType;
  if (status !== 'all') where.status = status;

  const dailyOrders = await prisma.subscriptionOrder.findMany({
    where,
    include: {
      subscription: {
        select: {
          planName: true,
          dailyDeliveryMap: true,
          dailyDeliveryTimestamps: true,
          monthlySpecialEdits: true,
          totalMeals: true,
          usedMeals: true,
          skippedMeals: true,
        },
      },
    },
    orderBy: [{ mealType: 'asc' }, { customerName: 'asc' }],
  });

  res.json({
    date,
    dailyOrders,
    thaliSelections: (liveThaliRes.data as any)?.selections || [],
    syncedWithWebsite: liveMealsRes.ok,
  });
});

router.post('/daily-orders/slot-count', async (req: AuthenticatedRequest, res) => {
  const { subscriptionId, userId, date, mealType, count, notes, notifyCustomer } = req.body || {};
  if (!subscriptionId || !date || !mealType || count === undefined) {
    res.status(400).json({ error: 'subscriptionId, date, mealType, and count are required.' });
    return;
  }

  const apiRes = await websiteSubscriptionsApi.setDailyMealSlotCount({
    subscriptionId,
    userId,
    date,
    mealType,
    count: Number(count),
    notes,
    notifyCustomer,
  });

  if (!apiRes.ok) {
    res.status(apiRes.status || 502).json({
      error: apiRes.error || 'Failed to update meal count on website.',
      ...(apiRes.data || {}),
    });
    return;
  }

  await prisma.auditLog.create({
    data: {
      adminId: req.admin?.id,
      adminUsername: req.admin?.username,
      action: 'SUBSCRIPTION_SLOT_COUNT_UPDATED',
      targetType: 'subscription',
      targetId: String(subscriptionId),
      details: { date, mealType, count: Number(count) },
      ipAddress: req.ip,
    },
  });

  if (redisSyncWorker.isConfigured()) {
    await redisSyncWorker.runTick().catch(() => {});
  }

  res.json({ success: true, ...(apiRes.data as Record<string, unknown>) });
});

router.patch('/daily-orders/:mealId', async (req: AuthenticatedRequest, res) => {
  const { status, quantity, notifyCustomer } = req.body || {};
  if (!status) {
    res.status(400).json({ error: 'status is required.' });
    return;
  }

  const apiRes = await websiteSubscriptionsApi.updateDailyMeal({
    mealId: String(req.params.mealId),
    status,
    quantity: quantity !== undefined ? Number(quantity) : undefined,
    notifyCustomer: Boolean(notifyCustomer),
  });

  if (!apiRes.ok) {
    res.status(apiRes.status || 502).json({ error: apiRes.error || 'Failed to update daily meal.' });
    return;
  }

  if (redisSyncWorker.isConfigured()) {
    await redisSyncWorker.runTick().catch(() => {});
  }

  res.json({ success: true, ...(apiRes.data as Record<string, unknown>) });
});

router.get('/:externalSubId/deliveries', async (req, res) => {
  const apiRes = await websiteSubscriptionsApi.getDeliveryLogs(String(req.params.externalSubId));
  if (!apiRes.ok) {
    res.status(apiRes.status || 502).json({ error: apiRes.error || 'Failed to fetch delivery logs.' });
    return;
  }
  res.json(apiRes.data);
});

router.post('/:externalSubId/log-delivery', async (req: AuthenticatedRequest, res) => {
  const externalSubId = String(req.params.externalSubId);
  const { userId, date, mealType = 'all', status = 'delivered', quantity = 1, notes, notifyCustomer } = req.body || {};
  if (!date || !status) {
    res.status(400).json({ error: 'date and status are required.' });
    return;
  }

  const sub = await prisma.subscription.findUnique({ where: { externalSubId } });
  const resolvedUserId = String(userId || sub?.externalUserId || '');
  const apiRes = await websiteSubscriptionsApi.logDelivery({
    subscriptionId: externalSubId,
    userId: resolvedUserId,
    date,
    mealType,
    status,
    quantity: Number(quantity) || 1,
    notes: notes || '',
    notifyCustomer: Boolean(notifyCustomer),
  });

  if (!apiRes.ok) {
    res.status(apiRes.status || 502).json({ error: apiRes.error || 'Failed to log delivery on website.' });
    return;
  }

  await prisma.auditLog.create({
    data: {
      adminId: req.admin?.id,
      adminUsername: req.admin?.username,
      action: 'SUBSCRIPTION_DELIVERY_LOGGED',
      targetType: 'subscription',
      targetId: externalSubId,
      details: { date, mealType, status, quantity: Number(quantity) || 1 },
      ipAddress: req.ip,
    },
  });

  if (redisSyncWorker.isConfigured()) {
    await redisSyncWorker.runTick().catch(() => {});
  }

  res.json({ success: true, ...(apiRes.data as Record<string, unknown>) });
});

router.get('/:externalSubId/calendar', async (req, res) => {
  const externalSubId = String(req.params.externalSubId);
  const todayIst = getIstDateStr();
  const [defaultYear, defaultMonth] = todayIst.split('-').map(Number);
  const year = Math.max(2024, Math.min(2035, Number(req.query.year) || defaultYear));
  const month = Math.max(1, Math.min(12, Number(req.query.month) || defaultMonth));
  const monthStr = String(month).padStart(2, '0');
  const monthPrefix = `${year}-${monthStr}`;

  const sub = await prisma.subscription.findUnique({ where: { externalSubId } });
  if (!sub) {
    res.status(404).json({ error: 'Subscription not found.' });
    return;
  }

  const [logsRes, scheduledOrders] = await Promise.all([
    websiteSubscriptionsApi.getDeliveryLogs(externalSubId),
    prisma.subscriptionOrder.findMany({
      where: { externalSubId, scheduledDate: { startsWith: monthPrefix } },
      select: { scheduledDate: true, mealType: true, status: true, quantity: true, menu: true },
    }),
  ]);

  const deliveries: any[] = logsRes.ok && Array.isArray((logsRes.data as any)?.deliveries)
    ? (logsRes.data as any).deliveries
    : [];

  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const firstDayOfWeek = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const dailyMap = (sub.dailyDeliveryMap || {}) as Record<string, Record<string, number>>;
  const dailyTs = (sub.dailyDeliveryTimestamps || {}) as Record<string, Record<string, string>>;

  const days: Array<{
    date: string;
    dayNumber: number;
    withinValidity: boolean;
    isToday: boolean;
    isFuture: boolean;
    slots: { breakfast: number; lunch: number; dinner: number };
    skippedSlots: string[];
    timestamps: { breakfast?: string; lunch?: string; dinner?: string };
    logs: Array<{ mealType: string; status: string; quantity: number; notes?: string }>;
  }> = [];

  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${monthPrefix}-${String(d).padStart(2, '0')}`;
    const withinValidity =
      (!sub.startDate || dateStr >= sub.startDate) &&
      (!sub.endDate || dateStr <= sub.endDate);
    const mapSlots = dailyMap[dateStr] || {};
    const dayLogs = deliveries.filter((l) => l.date === dateStr);
    const daySched = scheduledOrders.filter((m) => m.scheduledDate === dateStr);

    let breakfast = Number(mapSlots.breakfast ?? 0);
    let lunch = Number(mapSlots.lunch ?? 0);
    let dinner = Number(mapSlots.dinner ?? 0);
    const skippedSet = new Set<string>();

    for (const l of dayLogs) {
      const mt = String(l.mealType || '').toLowerCase();
      if (l.status === 'skipped') {
        skippedSet.add(mt || 'all');
      } else if (l.status === 'delivered') {
        if (mt === 'breakfast' && mapSlots.breakfast === undefined) breakfast += Number(l.quantity || 1);
        if (mt === 'lunch' && mapSlots.lunch === undefined) lunch += Number(l.quantity || 1);
        if (mt === 'dinner' && mapSlots.dinner === undefined) dinner += Number(l.quantity || 1);
        if (mt === 'all' && Object.keys(mapSlots).length === 0) {
          if (sub.basePlan !== 'dinner') lunch += Number(l.quantity || 1);
          if (sub.basePlan !== 'lunch') dinner += Number(l.quantity || 1);
        }
      }
    }

    for (const m of daySched) {
      if (m.status === 'skipped') skippedSet.add(m.mealType);
      if ((m.status === 'delivered' || m.status === 'consumed') && Object.keys(mapSlots).length === 0) {
        if (m.mealType === 'breakfast' && breakfast === 0) breakfast = m.quantity || 1;
        if (m.mealType === 'lunch' && lunch === 0) lunch = m.quantity || 1;
        if (m.mealType === 'dinner' && dinner === 0) dinner = m.quantity || 1;
      }
    }

    days.push({
      date: dateStr,
      dayNumber: d,
      withinValidity,
      isToday: dateStr === todayIst,
      isFuture: dateStr > todayIst,
      slots: { breakfast, lunch, dinner },
      skippedSlots: Array.from(skippedSet),
      timestamps: {
        breakfast: dailyTs[dateStr]?.breakfast,
        lunch: dailyTs[dateStr]?.lunch,
        dinner: dailyTs[dateStr]?.dinner,
      },
      logs: dayLogs.map((l) => ({
        mealType: l.mealType || 'all',
        status: l.status || 'delivered',
        quantity: Number(l.quantity || 1),
        notes: l.notes || undefined,
      })),
    });
  }

  const remainingMeals = Math.max(0, (sub.totalMeals || 0) - (sub.usedMeals || 0));
  const isExpiredByValidity = Boolean(sub.endDate && todayIst > sub.endDate);
  const effectiveStatus = sub.status === 'active' && isExpiredByValidity ? 'expired' : sub.status;

  res.json({
    year,
    month,
    firstDayOfWeek,
    todayIst,
    subscription: {
      externalSubId: sub.externalSubId,
      customerName: sub.customerName,
      planName: sub.planName,
      basePlan: sub.basePlan,
      mealType: sub.mealType,
      status: effectiveStatus,
      isExpiredByValidity,
      startDate: sub.startDate,
      endDate: sub.endDate,
      validityDays: sub.validityDays,
      totalMeals: sub.totalMeals,
      usedMeals: sub.usedMeals,
      skippedMeals: sub.skippedMeals,
      remainingMeals,
      monthlySpecialEdits: sub.monthlySpecialEdits || {},
    },
    days,
  });
});

router.post('/requests/:requestId', async (req: AuthenticatedRequest, res) => {
  const { action, startDate, endDate, totalMeals, mealType, deliveryPreference } = req.body || {};
  if (action !== 'approve' && action !== 'reject') {
    res.status(400).json({ error: 'action must be approve or reject.' });
    return;
  }

  const requestId = String(req.params.requestId);
  const apiRes = await websiteSubscriptionsApi.handleRequest({
    requestId,
    action,
    startDate,
    endDate,
    totalMeals,
    mealType,
    deliveryPreference,
  });

  if (!apiRes.ok) {
    res.status(apiRes.status || 502).json({ error: apiRes.error || 'Failed to process request.' });
    return;
  }

  await prisma.auditLog.create({
    data: {
      adminId: req.admin?.id,
      adminUsername: req.admin?.username,
      action: action === 'approve' ? 'SUB_REQUEST_APPROVED' : 'SUB_REQUEST_REJECTED',
      targetType: 'subscription_request',
      targetId: requestId,
      ipAddress: req.ip,
    },
  });

  if (redisSyncWorker.isConfigured()) {
    await redisSyncWorker.runTick().catch(() => {});
  }

  res.json({ success: true, ...(apiRes.data as Record<string, unknown>) });
});

router.post('/offline', async (req: AuthenticatedRequest, res) => {
  const apiRes = await websiteSubscriptionsApi.createOfflineSubscriber(req.body || {});
  if (!apiRes.ok) {
    res.status(apiRes.status || 400).json({ error: apiRes.error || 'Failed to add offline subscriber.' });
    return;
  }

  await prisma.auditLog.create({
    data: {
      adminId: req.admin?.id,
      adminUsername: req.admin?.username,
      action: 'OFFLINE_SUBSCRIBER_CREATED',
      targetType: 'subscription',
      details: { customerPhone: req.body?.customerPhone, basePlan: req.body?.basePlan },
      ipAddress: req.ip,
    },
  });

  if (redisSyncWorker.isConfigured()) {
    await redisSyncWorker.runTick().catch(() => {});
  }

  res.json({ success: true, ...(apiRes.data as Record<string, unknown>) });
});

router.patch('/:externalSubId', async (req: AuthenticatedRequest, res) => {
  const updates = req.body?.updates || req.body;
  if (!updates || typeof updates !== 'object') {
    res.status(400).json({ error: 'updates object is required.' });
    return;
  }

  const externalSubId = String(req.params.externalSubId);
  const apiRes = await websiteSubscriptionsApi.updateSubscription(externalSubId, updates);
  if (!apiRes.ok) {
    res.status(apiRes.status || 502).json({ error: apiRes.error || 'Failed to update subscription.' });
    return;
  }

  await prisma.auditLog.create({
    data: {
      adminId: req.admin?.id,
      adminUsername: req.admin?.username,
      action: 'SUBSCRIPTION_UPDATED',
      targetType: 'subscription',
      targetId: externalSubId,
      details: updates,
      ipAddress: req.ip,
    },
  });

  if (redisSyncWorker.isConfigured()) {
    await redisSyncWorker.runTick().catch(() => {});
  }

  res.json({ success: true, ...(apiRes.data as Record<string, unknown>) });
});

router.post('/:externalSubId/skip', async (req: AuthenticatedRequest, res) => {
  const { startDate, days = 1, mealType = 'all', reason } = req.body || {};
  const externalSubId = String(req.params.externalSubId);
  const apiRes = await websiteSubscriptionsApi.recordMultiDaySkip({
    subscriptionId: externalSubId,
    startDate,
    days: Number(days),
    mealType,
    reason,
  });

  if (!apiRes.ok) {
    res.status(apiRes.status || 400).json({ error: apiRes.error || 'Failed to log leave/skip.' });
    return;
  }

  await prisma.auditLog.create({
    data: {
      adminId: req.admin?.id,
      adminUsername: req.admin?.username,
      action: 'SUBSCRIPTION_LEAVE_RECORDED',
      targetType: 'subscription',
      targetId: externalSubId,
      details: { startDate, days, mealType },
      ipAddress: req.ip,
    },
  });

  if (redisSyncWorker.isConfigured()) {
    await redisSyncWorker.runTick().catch(() => {});
  }

  res.json({ success: true, ...(apiRes.data as Record<string, unknown>) });
});

router.post('/daily-menu-email', async (req: AuthenticatedRequest, res) => {
  const { mealType = 'lunch', audience = 'all', date } = req.body || {};
  const apiRes = await websiteSubscriptionsApi.pushDailyMenuEmail({
    mealType: mealType === 'dinner' ? 'dinner' : 'lunch',
    audience,
    date: date || getIstDateStr(),
  });
  if (!apiRes.ok) {
    res.status(apiRes.status || 502).json({ error: apiRes.error || 'Failed to push daily menu email.' });
    return;
  }
  res.json({ success: true, ...(apiRes.data as Record<string, unknown>) });
});

router.put('/plans', async (req: AuthenticatedRequest, res) => {
  const plans = req.body?.subscriptionPlans;
  if (!Array.isArray(plans)) {
    res.status(400).json({ error: 'subscriptionPlans array is required.' });
    return;
  }

  const apiRes = await websiteSubscriptionsApi.savePlansToSiteData(plans);
  if (!apiRes.ok) {
    res.status(apiRes.status || 502).json({ error: apiRes.error || 'Failed to publish subscription plans.' });
    return;
  }

  if (redisSyncWorker.isConfigured()) {
    await redisSyncWorker.runTick().catch(() => {});
  }

  res.json({ success: true });
});

export default router;
