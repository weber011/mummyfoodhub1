import { Router } from 'express';
import { prisma } from '../db/prisma';
import { requireAuth } from '../middleware/requireAuth';
import { COMPASS_DIRECTIONS, DEFAULT_KITCHEN_ORIGIN } from '../utils/geo';
import { ReportRangePreset, resolveReportUtcBounds } from '../utils/ist';
import { generateOrdersExcelBuffer, generateOrdersPdfBuffer } from '../services/exportService';

const router = Router();
router.use(requireAuth);

function parseBounds(query: Record<string, unknown>) {
  const presetRaw = String(query.preset || 'today').toLowerCase();
  const valid: ReportRangePreset[] = ['today', 'yesterday', 'week', 'month', 'year', 'custom'];
  const preset: ReportRangePreset = valid.includes(presetRaw as ReportRangePreset)
    ? (presetRaw as ReportRangePreset)
    : 'today';
  const customStart = typeof query.start === 'string' ? query.start : undefined;
  const customEnd = typeof query.end === 'string' ? query.end : undefined;
  return { preset, ...resolveReportUtcBounds(preset, customStart, customEnd) };
}

router.get('/summary', async (req, res) => {
  const bounds = parseBounds(req.query as Record<string, unknown>);
  const [orders, settings] = await Promise.all([
    prisma.order.findMany({
      where: {
        orderCreatedAt: { gte: bounds.startUtc, lte: bounds.endUtc },
      },
      select: {
        id: true,
        status: true,
        orderType: true,
        sector: true,
        locality: true,
        distanceKm: true,
        directionFromKitchen: true,
        locationVerified: true,
      },
    }),
    prisma.businessSetting.findUnique({ where: { key: 'default' } }),
  ]);

  const totalOrders = orders.length;
  const pendingOrders = orders.filter((o) => o.status === 'NEW').length;
  const acceptedOrders = orders.filter((o) =>
    ['ACCEPTED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY'].includes(o.status)
  ).length;
  const completedOrders = orders.filter((o) => o.status === 'DELIVERED').length;
  const rejectedOrders = orders.filter((o) => o.status === 'REJECTED').length;
  const subscriptionOrders = orders.filter((o) => o.orderType === 'subscription').length;
  const regularOrders = orders.filter((o) => o.orderType === 'regular').length;

  // Noida Sector-wise breakdown
  const sectorMap = new Map<string, { sector: string; count: number; distSum: number; distCount: number }>();
  const localityMap = new Map<string, { locality: string; sector: string; count: number }>();
  const dirMap = new Map<string, number>();
  for (const d of COMPASS_DIRECTIONS) dirMap.set(d, 0);
  dirMap.set('Unverified', 0);

  for (const o of orders) {
    const sKey = o.sector || 'Unverified Sector';
    const curS = sectorMap.get(sKey) ?? { sector: sKey, count: 0, distSum: 0, distCount: 0 };
    curS.count += 1;
    if (typeof o.distanceKm === 'number' && Number.isFinite(o.distanceKm)) {
      curS.distSum += o.distanceKm;
      curS.distCount += 1;
    }
    sectorMap.set(sKey, curS);

    if (o.locality) {
      const lKey = `${o.locality}::${sKey}`;
      const curL = localityMap.get(lKey) ?? { locality: o.locality, sector: sKey, count: 0 };
      curL.count += 1;
      localityMap.set(lKey, curL);
    }

    const dir = o.directionFromKitchen || 'Unverified';
    dirMap.set(dir, (dirMap.get(dir) ?? 0) + 1);
  }

  const sectorBreakdown = Array.from(sectorMap.values())
    .map((s) => ({
      sector: s.sector,
      count: s.count,
      avgDistanceKm: s.distCount > 0 ? Math.round((s.distSum / s.distCount) * 100) / 100 : null,
    }))
    .sort((a, b) => b.count - a.count);

  const localityBreakdown = Array.from(localityMap.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 20);

  const directionBreakdown = [...COMPASS_DIRECTIONS, 'Unverified'].map((direction) => ({
    direction,
    count: dirMap.get(direction) ?? 0,
  }));

  res.json({
    range: {
      preset: bounds.preset,
      startDateIst: bounds.startDateIst,
      endDateIst: bounds.endDateIst,
    },
    counts: {
      totalOrders,
      pendingOrders,
      acceptedOrders,
      completedOrders,
      rejectedOrders,
      subscriptionOrders,
      regularOrders,
    },
    kitchen: {
      lat: settings?.kitchenLat ?? DEFAULT_KITCHEN_ORIGIN.lat,
      lng: settings?.kitchenLng ?? DEFAULT_KITCHEN_ORIGIN.lng,
      label: settings?.kitchenLabel ?? DEFAULT_KITCHEN_ORIGIN.label,
    },
    sectorBreakdown,
    localityBreakdown,
    directionBreakdown,
  });
});

router.get('/export/excel', async (req, res) => {
  const bounds = parseBounds(req.query as Record<string, unknown>);
  const orders = await prisma.order.findMany({
    where: { orderCreatedAt: { gte: bounds.startUtc, lte: bounds.endUtc } },
    include: { items: true },
    orderBy: { orderCreatedAt: 'desc' },
  });

  const label = `${bounds.startDateIst}_to_${bounds.endDateIst}`;
  const buffer = await generateOrdersExcelBuffer(orders, `${bounds.startDateIst} to ${bounds.endDateIst}`);

  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader('Content-Disposition', `attachment; filename="mummyfood_orders_${label}.xlsx"`);
  res.send(buffer);
});

router.get('/export/pdf', async (req, res) => {
  const bounds = parseBounds(req.query as Record<string, unknown>);
  const orders = await prisma.order.findMany({
    where: { orderCreatedAt: { gte: bounds.startUtc, lte: bounds.endUtc } },
    include: { items: true },
    orderBy: { orderCreatedAt: 'desc' },
  });

  const label = `${bounds.startDateIst}_to_${bounds.endDateIst}`;
  const buffer = await generateOrdersPdfBuffer(orders, `${bounds.startDateIst} to ${bounds.endDateIst}`);

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="mummyfood_orders_${label}.pdf"`);
  res.send(buffer);
});

export default router;
