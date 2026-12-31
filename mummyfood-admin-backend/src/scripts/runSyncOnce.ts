import '../config/env';
import { prisma } from '../db/prisma';
import { redisSyncWorker } from '../worker/redisSyncWorker';

async function main() {
  await prisma.$connect();
  await redisSyncWorker.runTick();

  const [orders, customers, items, plans, subs, reqs, subOrders, logs, sectors] = await Promise.all([
    prisma.order.count(),
    prisma.customer.count(),
    prisma.orderItem.count(),
    prisma.subscriptionPlan.count(),
    prisma.subscription.count(),
    prisma.subscriptionRequest.count(),
    prisma.subscriptionOrder.count(),
    prisma.syncLog.count(),
    prisma.order.groupBy({ by: ['sector'], _count: { id: true } }),
  ]);

  console.log('LIVE_SYNC_COUNTS:', JSON.stringify({
    orders,
    customers,
    items,
    plans,
    subs,
    reqs,
    subOrders,
    logs,
    sectorsCount: sectors.length,
  }));

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error('Sync check failed:', err?.message || err);
  process.exit(1);
});
