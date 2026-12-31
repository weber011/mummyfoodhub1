import { Redis } from '@upstash/redis';
import { Prisma, SubscriptionStatus } from '@prisma/client';
import { prisma } from '../db/prisma';
import { getEnv, getRedisCredentials } from '../config/env';
import { addDaysIstDateStr, getIstDateStr } from '../utils/ist';
import { upsertNormalizedWebsiteOrder, WebsiteOrderPayload } from '../services/orderNormalizer';
import { dispatchNewOrderAlert, dispatchOrderAcknowledgedSignal } from '../services/fcmService';

const WORKER_NAME = 'upstash-read-worker';

function parseJsonValue<T = any>(raw: unknown): T | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return raw as unknown as T;
    }
  }
  return raw as T;
}

export class RedisSyncWorker {
  private redis: Redis | null = null;
  private timer: NodeJS.Timeout | null = null;
  private isTickRunning = false;
  private initialBackfillDone = false;
  private lastSubSyncAt = 0;
  private lastHeartbeatLogAt = 0;
  private retryQueue = new Map<string, { attempts: number; nextRunAt: number }>();

  public isConfigured(): boolean {
    return getRedisCredentials().configured;
  }

  private getClient(): Redis | null {
    if (this.redis) return this.redis;
    const creds = getRedisCredentials();
    if (!creds.configured) return null;
    this.redis = new Redis({ url: creds.url, token: creds.token });
    return this.redis;
  }

  public async start() {
    const env = getEnv();
    if (!this.isConfigured()) {
      console.warn('[RedisSyncWorker] Upstash Redis credentials not configured; worker idle.');
      return;
    }
    console.log(`[RedisSyncWorker] Starting polling every ${env.REDIS_POLL_INTERVAL_MS}ms (read-only mode).`);
    await this.runTick();
    this.timer = setInterval(() => {
      this.runTick().catch((err) => console.error('[RedisSyncWorker] tick error:', err?.message));
    }, env.REDIS_POLL_INTERVAL_MS);
  }

  public stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async mgetParsed<T>(redis: Redis, keys: string[]): Promise<(T | null)[]> {
    if (keys.length === 0) return [];
    const results: (T | null)[] = [];
    for (let i = 0; i < keys.length; i += 50) {
      const chunk = keys.slice(i, i + 50);
      const rawVals = await redis.mget<unknown[]>(...chunk);
      for (const v of rawVals) {
        results.push(parseJsonValue<T>(v));
      }
    }
    return results;
  }

  public async runTick() {
    if (this.isTickRunning) return;
    const redis = this.getClient();
    if (!redis) return;

    this.isTickRunning = true;
    const startedAt = new Date();

    try {
      await this.syncOrders(redis);

      // Sync subscriptions, daily meals, thali selections, plans & settings every 15 seconds
      if (Date.now() - this.lastSubSyncAt >= 15000) {
        this.lastSubSyncAt = Date.now();
        await this.syncSubscriptionsAndDailyMeals(redis);
        await this.syncWebsiteSettings(redis);
      }

      if (Date.now() - this.lastHeartbeatLogAt >= 60000) {
        this.lastHeartbeatLogAt = Date.now();
        await prisma.syncLog.create({
          data: {
            workerName: WORKER_NAME,
            entityType: 'heartbeat',
            status: 'success',
            itemsScanned: 0,
            itemsSynced: 0,
            durationMs: Date.now() - startedAt.getTime(),
            startedAt,
            finishedAt: new Date(),
          },
        });
      }
    } catch (err: any) {
      console.error('[RedisSyncWorker] cycle failed:', err?.message);
      await prisma.syncLog
        .create({
          data: {
            workerName: WORKER_NAME,
            entityType: 'cycle',
            status: 'error',
            errorMessage: err?.message || 'Redis sync error',
            durationMs: Date.now() - startedAt.getTime(),
            startedAt,
            finishedAt: new Date(),
          },
        })
        .catch(() => {});
    } finally {
      this.isTickRunning = false;
    }
  }

  public async syncOrders(redis: Redis) {
    const startedAt = new Date();
    const headIds = (await redis.lrange<string>('orders:all', 0, 99)).map((x) =>
      String(x).replace(/^"|"$/g, '')
    );

    const candidateIds = new Set<string>(headIds);

    // On initial startup after worker deploy/restart, backfill older historical orders in chunks of 100
    if (!this.initialBackfillDone) {
      let offset = 100;
      while (true) {
        const page = (await redis.lrange<string>('orders:all', offset, offset + 99)).map((x) =>
          String(x).replace(/^"|"$/g, '')
        );
        if (page.length === 0) break;
        page.forEach((id) => candidateIds.add(id));
        if (page.length < 100) break;
        offset += 100;
      }
      this.initialBackfillDone = true;
    }

    // Also include active non-terminal PostgreSQL orders so status changes on website mirror back
    const activeOrders = await prisma.order.findMany({
      where: { status: { in: ['NEW', 'ACCEPTED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY'] } },
      select: { externalOrderId: true },
      take: 150,
    });
    activeOrders.forEach((o) => candidateIds.add(o.externalOrderId));

    // Include due retry queue items
    const now = Date.now();
    for (const [id, info] of this.retryQueue.entries()) {
      if (info.nextRunAt <= now) {
        candidateIds.add(id);
      }
    }

    const idsToFetch = Array.from(candidateIds);
    if (idsToFetch.length === 0) return;

    const payloads = await this.mgetParsed<WebsiteOrderPayload>(
      redis,
      idsToFetch.map((id) => `order:${id}`)
    );

    let syncedCount = 0;
    let errorCount = 0;

    for (let i = 0; i < idsToFetch.length; i++) {
      const extId = idsToFetch[i];
      const payload = payloads[i];
      if (!payload) continue;

      try {
        const res = await upsertNormalizedWebsiteOrder(payload);
        this.retryQueue.delete(extId);
        syncedCount += 1;

        if (res.created && res.order.status === 'NEW') {
          await dispatchNewOrderAlert({
            id: res.order.id,
            externalOrderId: res.order.externalOrderId,
            orderNumber: res.order.orderNumber,
            customerName: res.order.customerName,
            preferredDeliveryTime: res.order.preferredDeliveryTime,
            itemsSummary: res.order.itemsSummary,
            specialInstructions: res.order.specialInstructions,
          });
        } else if (res.transitionedOutOfNew) {
          await dispatchOrderAcknowledgedSignal(res.order.id, res.order.orderNumber);
        }
      } catch (err: any) {
        errorCount += 1;
        const prev = this.retryQueue.get(extId)?.attempts ?? 0;
        const nextAttempts = prev + 1;
        const delayMs = Math.min(60000, 3000 * Math.pow(2, nextAttempts - 1));
        this.retryQueue.set(extId, {
          attempts: nextAttempts,
          nextRunAt: Date.now() + delayMs,
        });
        console.error(`[RedisSyncWorker] order ${extId} failed (attempt ${nextAttempts}):`, err?.message);
      }
    }

    if (errorCount > 0 || headIds.length > 0) {
      // Only log order sync rows when errors occur or new orders arrived (keep sync_logs clean)
      const latestCheckpoint = headIds[0] || null;
      if (errorCount > 0) {
        await prisma.syncLog.create({
          data: {
            workerName: WORKER_NAME,
            entityType: 'orders',
            status: syncedCount > 0 ? 'partial' : 'error',
            itemsScanned: idsToFetch.length,
            itemsSynced: syncedCount,
            checkpoint: latestCheckpoint,
            durationMs: Date.now() - startedAt.getTime(),
            errorMessage: `${errorCount} order(s) failed and scheduled for retry.`,
            startedAt,
            finishedAt: new Date(),
          },
        });
      }
    }
  }

  public async syncSubscriptionsAndDailyMeals(redis: Redis) {
    const startedAt = new Date();
    let synced = 0;

    // 1. Subscription Plans from siteData
    const siteData = parseJsonValue<any>(await redis.get('siteData'));
    if (siteData && Array.isArray(siteData.subscriptionPlans)) {
      for (const p of siteData.subscriptionPlans) {
        if (!p?.id) continue;
        await prisma.subscriptionPlan.upsert({
          where: { externalPlanId: String(p.id) },
          create: {
            externalPlanId: String(p.id),
            name: String(p.name || 'Plan'),
            price: Number(p.price || 0),
            durationLabel: String(p.duration || ''),
            basePlan: p.basePlan || null,
            mealType: p.mealType || null,
            totalMeals: Number(p.totalMeals || 0),
            lunchMeals: Number(p.lunchMeals || 0),
            dinnerMeals: Number(p.dinnerMeals || 0),
            breakfastMeals: Number(p.breakfastMeals || 0),
            validityDays: Number(p.validityDays || 30),
            isActive: p.isActive !== false,
            rawPayload: p as Prisma.InputJsonValue,
          },
          update: {
            name: String(p.name || 'Plan'),
            price: Number(p.price || 0),
            durationLabel: String(p.duration || ''),
            basePlan: p.basePlan || null,
            mealType: p.mealType || null,
            totalMeals: Number(p.totalMeals || 0),
            lunchMeals: Number(p.lunchMeals || 0),
            dinnerMeals: Number(p.dinnerMeals || 0),
            breakfastMeals: Number(p.breakfastMeals || 0),
            validityDays: Number(p.validityDays || 30),
            isActive: p.isActive !== false,
            rawPayload: p as Prisma.InputJsonValue,
            syncedAt: new Date(),
          },
        });
      }
    }

    // 2. Subscriptions
    const subIds = (await redis.lrange<string>('subscriptions:all', 0, -1)).map((x) =>
      String(x).replace(/^"|"$/g, '')
    );
    const subPayloads = await this.mgetParsed<any>(
      redis,
      subIds.map((id) => `subscription:${id}`)
    );

    const subDbMap = new Map<string, { id: string; raw: any }>();

    for (let i = 0; i < subIds.length; i++) {
      const s = subPayloads[i];
      if (!s || !s.id) continue;

      let customerId: string | null = null;
      if (s.userId && !String(s.userId).startsWith('offline_')) {
        const existingCustomer = await prisma.customer.findUnique({
          where: { externalUserId: String(s.userId) },
          select: { id: true },
        });
        if (existingCustomer) {
          customerId = existingCustomer.id;
        } else if (s.customerName || s.customerPhone) {
          const createdCust = await prisma.customer.create({
            data: {
              externalUserId: String(s.userId),
              name: String(s.customerName || 'Subscriber'),
              phone: String(s.customerPhone || ''),
              email: s.customerEmail ? String(s.customerEmail).toLowerCase() : null,
              address: s.address || null,
              sector: s.sector || null,
            },
          });
          customerId = createdCust.id;
        }
      }

      const validStatuses: SubscriptionStatus[] = ['pending', 'active', 'paused', 'expired', 'cancelled'];
      const status: SubscriptionStatus = validStatuses.includes(s.status) ? s.status : 'active';

      const upsertedSub = await prisma.subscription.upsert({
        where: { externalSubId: String(s.id) },
        create: {
          externalSubId: String(s.id),
          customerId,
          externalUserId: String(s.userId || ''),
          planId: String(s.planId || ''),
          planName: String(s.planName || 'Subscription Plan'),
          planPrice: s.planPrice !== undefined ? Number(s.planPrice) : null,
          basePlan: s.basePlan || null,
          mealType: s.mealType || null,
          status,
          startDate: String(s.startDate || ''),
          endDate: String(s.endDate || ''),
          renewalDate: s.endDate || null,
          validityDays: s.validityDays ? Number(s.validityDays) : null,
          totalMeals: Number(s.totalMeals || 0),
          usedMeals: Number(s.usedMeals || 0),
          skippedMeals: Number(s.skippedMeals || 0),
          transferredMeals: Number(s.transferredMeals || 0),
          expiredMeals: Number(s.expiredMeals || 0),
          lunchTotalMeals: Number(s.lunchTotalMeals || 0),
          lunchUsedMeals: Number(s.lunchUsedMeals || 0),
          dinnerTotalMeals: Number(s.dinnerTotalMeals || 0),
          dinnerUsedMeals: Number(s.dinnerUsedMeals || 0),
          breakfastTotalMeals: Number(s.breakfastTotalMeals || 0),
          breakfastUsedMeals: Number(s.breakfastUsedMeals || 0),
          customerName: s.customerName || null,
          customerPhone: s.customerPhone || null,
          customerEmail: s.customerEmail || null,
          address: s.address || null,
          sector: s.sector || null,
          landmark: s.landmark || null,
          deliveryType: s.deliveryType || null,
          deliveryTime: s.deliveryTime || null,
          deliveryPreference: s.deliveryPreference || null,
          deliveryInstructions: s.deliveryInstructions || s.notes || null,
          separateAddresses: Boolean(s.separateAddresses),
          breakfastDelivery: s.breakfastDelivery ?? Prisma.JsonNull,
          lunchDelivery: s.lunchDelivery ?? Prisma.JsonNull,
          dinnerDelivery: s.dinnerDelivery ?? Prisma.JsonNull,
          dailyDeliveryMap: s.dailyDeliveryMap ?? Prisma.JsonNull,
          dailyDeliveryTimestamps: s.dailyDeliveryTimestamps ?? Prisma.JsonNull,
          monthlySpecialEdits: s.monthlySpecialEdits ?? Prisma.JsonNull,
          paymentStatus: s.paymentStatus || null,
          paymentMethod: s.paymentMethod || null,
          isOffline: Boolean(s.isOffline),
          rawPayload: s as Prisma.InputJsonValue,
        },
        update: {
          customerId,
          planId: String(s.planId || ''),
          planName: String(s.planName || 'Subscription Plan'),
          planPrice: s.planPrice !== undefined ? Number(s.planPrice) : null,
          basePlan: s.basePlan || null,
          mealType: s.mealType || null,
          status,
          startDate: String(s.startDate || ''),
          endDate: String(s.endDate || ''),
          renewalDate: s.endDate || null,
          validityDays: s.validityDays ? Number(s.validityDays) : null,
          totalMeals: Number(s.totalMeals || 0),
          usedMeals: Number(s.usedMeals || 0),
          skippedMeals: Number(s.skippedMeals || 0),
          transferredMeals: Number(s.transferredMeals || 0),
          expiredMeals: Number(s.expiredMeals || 0),
          lunchTotalMeals: Number(s.lunchTotalMeals || 0),
          lunchUsedMeals: Number(s.lunchUsedMeals || 0),
          dinnerTotalMeals: Number(s.dinnerTotalMeals || 0),
          dinnerUsedMeals: Number(s.dinnerUsedMeals || 0),
          breakfastTotalMeals: Number(s.breakfastTotalMeals || 0),
          breakfastUsedMeals: Number(s.breakfastUsedMeals || 0),
          customerName: s.customerName || null,
          customerPhone: s.customerPhone || null,
          customerEmail: s.customerEmail || null,
          address: s.address || null,
          sector: s.sector || null,
          landmark: s.landmark || null,
          deliveryType: s.deliveryType || null,
          deliveryTime: s.deliveryTime || null,
          deliveryPreference: s.deliveryPreference || null,
          deliveryInstructions: s.deliveryInstructions || s.notes || null,
          separateAddresses: Boolean(s.separateAddresses),
          breakfastDelivery: s.breakfastDelivery ?? Prisma.JsonNull,
          lunchDelivery: s.lunchDelivery ?? Prisma.JsonNull,
          dinnerDelivery: s.dinnerDelivery ?? Prisma.JsonNull,
          dailyDeliveryMap: s.dailyDeliveryMap ?? Prisma.JsonNull,
          dailyDeliveryTimestamps: s.dailyDeliveryTimestamps ?? Prisma.JsonNull,
          monthlySpecialEdits: s.monthlySpecialEdits ?? Prisma.JsonNull,
          paymentStatus: s.paymentStatus || null,
          paymentMethod: s.paymentMethod || null,
          isOffline: Boolean(s.isOffline),
          rawPayload: s as Prisma.InputJsonValue,
          syncedAt: new Date(),
        },
      });
      subDbMap.set(String(s.id), { id: upsertedSub.id, raw: s });
      synced += 1;
    }

    // 3. Pending & historical Subscription Requests
    const reqIds = (await redis.lrange<string>('sub_requests:all', 0, 199)).map((x) =>
      String(x).replace(/^"|"$/g, '')
    );
    const reqPayloads = await this.mgetParsed<any>(
      redis,
      reqIds.map((id) => `sub_request:${id}`)
    );
    for (const r of reqPayloads) {
      if (!r || !r.id) continue;
      await prisma.subscriptionRequest.upsert({
        where: { externalReqId: String(r.id) },
        create: {
          externalReqId: String(r.id),
          externalUserId: String(r.userId || ''),
          customerName: String(r.name || ''),
          customerEmail: String(r.email || ''),
          customerPhone: String(r.phone || ''),
          planId: String(r.planId || ''),
          planName: String(r.planName || ''),
          planPrice: r.planPrice !== undefined ? Number(r.planPrice) : null,
          status: String(r.status || 'pending'),
          address: String(r.address || ''),
          sector: String(r.sector || ''),
          mealType: r.mealType || null,
          deliveryTime: r.deliveryTime || null,
          utr: r.utr || null,
          notes: r.notes || r.deliveryInstructions || null,
          rawPayload: r as Prisma.InputJsonValue,
        },
        update: {
          status: String(r.status || 'pending'),
          rawPayload: r as Prisma.InputJsonValue,
        },
      });
    }

    // 4. Daily Subscription Meals + Thali Selections (today & tomorrow IST)
    const todayIst = getIstDateStr();
    const tomorrowIst = addDaysIstDateStr(todayIst, 1);

    const thaliIds = (await redis.lrange<string>(`thali_selections:${todayIst}`, 0, 299)).map((x) =>
      String(x).replace(/^"|"$/g, '')
    );
    const thaliPayloads = await this.mgetParsed<any>(
      redis,
      thaliIds.map((id) => `thali_selection:${id}`)
    );
    const thaliByUserMeal = new Map<string, any>();
    for (const t of thaliPayloads) {
      if (t?.userId && t?.mealType) {
        thaliByUserMeal.set(`${t.userId}:${t.mealType}`, t);
      }
    }

    for (const targetDate of [todayIst, tomorrowIst]) {
      const mealIds = (await redis.lrange<string>(`meals:date:${targetDate}`, 0, 499)).map((x) =>
        String(x).replace(/^"|"$/g, '')
      );
      const mealPayloads = await this.mgetParsed<any>(
        redis,
        mealIds.map((id) => `meal:${id}`)
      );

      for (const m of mealPayloads) {
        if (!m || !m.id) continue;
        const linkedSub = subDbMap.get(String(m.subscriptionId));
        const subRaw = linkedSub?.raw;
        const slotQty =
          subRaw?.dailyDeliveryMap?.[targetDate]?.[m.mealType] ?? m.quantity ?? 1;
        const thaliMatch =
          targetDate === todayIst ? thaliByUserMeal.get(`${m.userId}:${m.mealType}`) : undefined;

        await prisma.subscriptionOrder.upsert({
          where: { externalMealId: String(m.id) },
          create: {
            externalMealId: String(m.id),
            subscriptionId: linkedSub?.id || null,
            externalSubId: String(m.subscriptionId || ''),
            externalUserId: String(m.userId || ''),
            scheduledDate: String(m.scheduledDate || targetDate),
            mealType: String(m.mealType || 'lunch'),
            status: String(m.status || 'scheduled'),
            menu: m.menu || null,
            quantity: Math.max(0, Number(slotQty)),
            customerName: subRaw?.customerName || m.customerName || null,
            customerPhone: subRaw?.customerPhone || m.customerPhone || null,
            deliveryAddress: m.deliveryAddress || subRaw?.address || null,
            sector: subRaw?.sector || null,
            deliveryPreference: m.deliveryPreference || subRaw?.deliveryPreference || 'gate',
            deliveryTime: m.deliveryTime || subRaw?.deliveryTime || null,
            specialInstructions: subRaw?.deliveryInstructions || subRaw?.notes || null,
            thaliCustomization: thaliMatch ?? Prisma.JsonNull,
            fulfilledAt:
              m.status === 'delivered' || m.status === 'consumed' ? new Date() : null,
            rawPayload: m as Prisma.InputJsonValue,
          },
          update: {
            subscriptionId: linkedSub?.id || null,
            status: String(m.status || 'scheduled'),
            menu: m.menu || null,
            quantity: Math.max(0, Number(slotQty)),
            customerName: subRaw?.customerName || m.customerName || null,
            customerPhone: subRaw?.customerPhone || m.customerPhone || null,
            deliveryAddress: m.deliveryAddress || subRaw?.address || null,
            sector: subRaw?.sector || null,
            deliveryPreference: m.deliveryPreference || subRaw?.deliveryPreference || 'gate',
            specialInstructions: subRaw?.deliveryInstructions || subRaw?.notes || null,
            thaliCustomization: thaliMatch ?? Prisma.JsonNull,
            rawPayload: m as Prisma.InputJsonValue,
          },
        });
      }
    }

    await prisma.syncLog.create({
      data: {
        workerName: WORKER_NAME,
        entityType: 'subscriptions',
        status: 'success',
        itemsScanned: subIds.length + reqIds.length,
        itemsSynced: synced,
        durationMs: Date.now() - startedAt.getTime(),
        startedAt,
        finishedAt: new Date(),
      },
    });
  }

  private async syncWebsiteSettings(redis: Redis) {
    const adminSettings = parseJsonValue<Record<string, any>>(await redis.get('admin:settings'));
    if (!adminSettings) return;
    if (typeof adminSettings.deliveryOpen === 'boolean') {
      await prisma.businessSetting.upsert({
        where: { key: 'default' },
        create: {
          key: 'default',
          deliveryOpen: adminSettings.deliveryOpen,
          deliverySyncedToWebsite: true,
        },
        update: {
          deliveryOpen: adminSettings.deliveryOpen,
          deliverySyncedToWebsite: true,
        },
      });
    }
  }
}

export const redisSyncWorker = new RedisSyncWorker();
