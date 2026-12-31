import { Router } from 'express';
import { AdminOrderStatus, Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../db/prisma';
import { AuthenticatedRequest, requireAuth } from '../middleware/requireAuth';
import { mapAdminStatusToWebsite, pushOrderStatusToWebsite } from '../services/websiteClient';
import { dispatchOrderAcknowledgedSignal } from '../services/fcmService';
import { redisSyncWorker } from '../worker/redisSyncWorker';
import { getIstDateStr, getUtcRangeForIstDates } from '../utils/ist';

const router = Router();
router.use(requireAuth);

const ACTIVE_STATUSES: AdminOrderStatus[] = [
  'ACCEPTED',
  'PREPARING',
  'READY',
  'OUT_FOR_DELIVERY',
];
const COMPLETED_STATUSES: AdminOrderStatus[] = ['DELIVERED', 'REJECTED'];

router.get('/', async (req, res) => {
  const filter = String(req.query.filter || 'all').toLowerCase();
  const search = String(req.query.search || '').trim();
  const limit = Math.min(200, Math.max(1, Number(req.query.limit || 80)));
  const offset = Math.max(0, Number(req.query.offset || 0));

  const where: Prisma.OrderWhereInput = {};
  if (filter === 'new') {
    where.status = 'NEW';
  } else if (filter === 'active') {
    where.status = { in: ACTIVE_STATUSES };
  } else if (filter === 'completed') {
    where.status = { in: COMPLETED_STATUSES };
  }

  if (search) {
    where.OR = [
      { orderNumber: { contains: search, mode: 'insensitive' } },
      { customerName: { contains: search, mode: 'insensitive' } },
      { customerPhone: { contains: search, mode: 'insensitive' } },
      { sector: { contains: search, mode: 'insensitive' } },
    ];
  }

  const todayIst = getIstDateStr();
  const { startUtc, endUtc } = getUtcRangeForIstDates(todayIst, todayIst);

  const [orders, newCount, activeCount, completedCount, todayTotal] = await Promise.all([
    prisma.order.findMany({
      where,
      include: { items: true },
      orderBy: { orderCreatedAt: 'desc' },
      take: limit,
      skip: offset,
    }),
    prisma.order.count({ where: { status: 'NEW' } }),
    prisma.order.count({ where: { status: { in: ACTIVE_STATUSES } } }),
    prisma.order.count({ where: { status: { in: COMPLETED_STATUSES } } }),
    prisma.order.count({ where: { orderCreatedAt: { gte: startUtc, lte: endUtc } } }),
  ]);

  res.json({
    orders,
    counts: {
      newCount,
      activeCount,
      completedCount,
      todayTotal,
    },
  });
});

router.post('/sync', async (_req, res) => {
  if (!redisSyncWorker.isConfigured()) {
    res.status(503).json({ error: 'Redis Sync Worker is not configured on backend.' });
    return;
  }
  await redisSyncWorker.runTick();
  res.json({ success: true });
});

router.get('/:id', async (req, res) => {
  const orderId = String(req.params.id);
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      items: true,
      statusHistory: { orderBy: { createdAt: 'asc' } },
      notifications: { orderBy: { createdAt: 'desc' }, take: 10 },
    },
  });

  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }

  res.json({ order });
});

router.post('/:id/accept', async (req: AuthenticatedRequest, res) => {
  const orderId = String(req.params.id);
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  if (order.status !== 'NEW') {
    res.status(409).json({ error: `Order is already ${order.status}.` });
    return;
  }

  const websiteSync = await pushOrderStatusToWebsite(order.externalOrderId, 'ACCEPTED');
  if (!websiteSync.ok) {
    res.status(websiteSync.status || 502).json({
      error: `Failed to sync Accept with website backend: ${websiteSync.error}. Alert kept active — please retry.`,
      syncedToWebsite: false,
    });
    return;
  }

  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.order.update({
      where: { id: order.id },
      data: {
        status: 'ACCEPTED',
        websiteStatus: 'confirmed',
        acknowledgedAt: now,
      },
      include: {
        items: true,
        statusHistory: { orderBy: { createdAt: 'asc' } },
      },
    });

    await tx.orderStatusHistory.create({
      data: {
        orderId: order.id,
        fromStatus: order.status,
        toStatus: 'ACCEPTED',
        websiteStatus: 'confirmed',
        actorAdminId: req.admin?.id,
        actorName: req.admin?.displayName || req.admin?.username || 'Admin',
        note: 'Order accepted by administrator',
        syncedToWebsite: true,
      },
    });

    await tx.auditLog.create({
      data: {
        adminId: req.admin?.id,
        adminUsername: req.admin?.username,
        action: 'ORDER_ACCEPTED',
        targetType: 'order',
        targetId: order.id,
        details: { orderNumber: order.orderNumber, externalOrderId: order.externalOrderId },
        ipAddress: req.ip,
      },
    });

    return row;
  });

  await dispatchOrderAcknowledgedSignal(order.id, order.orderNumber);
  res.json({ success: true, order: updated, syncedToWebsite: true });
});

const rejectSchema = z.object({
  reason: z.string().trim().min(2, 'Please provide a rejection reason.'),
});

router.post('/:id/reject', async (req: AuthenticatedRequest, res) => {
  const parsed = rejectSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Reason required.' });
    return;
  }

  const orderId = String(req.params.id);
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  if (order.status === 'DELIVERED' || order.status === 'REJECTED') {
    res.status(409).json({ error: `Order is already ${order.status}.` });
    return;
  }

  const websiteSync = await pushOrderStatusToWebsite(order.externalOrderId, 'REJECTED');
  if (!websiteSync.ok) {
    res.status(websiteSync.status || 502).json({
      error: `Failed to sync Reject with website backend: ${websiteSync.error}. Please retry.`,
      syncedToWebsite: false,
    });
    return;
  }

  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.order.update({
      where: { id: order.id },
      data: {
        status: 'REJECTED',
        websiteStatus: 'cancelled',
        acknowledgedAt: order.acknowledgedAt || now,
        rejectedAt: now,
      },
      include: {
        items: true,
        statusHistory: { orderBy: { createdAt: 'asc' } },
      },
    });

    await tx.orderStatusHistory.create({
      data: {
        orderId: order.id,
        fromStatus: order.status,
        toStatus: 'REJECTED',
        websiteStatus: 'cancelled',
        actorAdminId: req.admin?.id,
        actorName: req.admin?.displayName || req.admin?.username || 'Admin',
        note: parsed.data.reason,
        syncedToWebsite: true,
      },
    });

    await tx.auditLog.create({
      data: {
        adminId: req.admin?.id,
        adminUsername: req.admin?.username,
        action: 'ORDER_REJECTED',
        targetType: 'order',
        targetId: order.id,
        details: { orderNumber: order.orderNumber, reason: parsed.data.reason },
        ipAddress: req.ip,
      },
    });

    return row;
  });

  await dispatchOrderAcknowledgedSignal(order.id, order.orderNumber);
  res.json({ success: true, order: updated, syncedToWebsite: true });
});

const statusUpdateSchema = z.object({
  status: z.enum(['PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'DELIVERED']),
  note: z.string().optional(),
});

const ALLOWED_TRANSITIONS: Record<AdminOrderStatus, AdminOrderStatus[]> = {
  NEW: ['ACCEPTED', 'REJECTED'],
  ACCEPTED: ['PREPARING', 'REJECTED'],
  PREPARING: ['READY', 'OUT_FOR_DELIVERY', 'REJECTED'],
  READY: ['OUT_FOR_DELIVERY', 'REJECTED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'REJECTED'],
  DELIVERED: [],
  REJECTED: [],
};

router.patch('/:id/status', async (req: AuthenticatedRequest, res) => {
  const parsed = statusUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid target status.' });
    return;
  }

  const orderId = String(req.params.id);
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }

  const nextStatus = parsed.data.status;
  if (!ALLOWED_TRANSITIONS[order.status].includes(nextStatus)) {
    res.status(409).json({
      error: `Cannot transition order from ${order.status} to ${nextStatus}.`,
    });
    return;
  }

  const websiteStatus = mapAdminStatusToWebsite(nextStatus);
  const websiteSync = await pushOrderStatusToWebsite(order.externalOrderId, nextStatus);
  if (!websiteSync.ok) {
    res.status(websiteSync.status || 502).json({
      error: `Failed to sync status with website: ${websiteSync.error}`,
      syncedToWebsite: false,
    });
    return;
  }

  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.order.update({
      where: { id: order.id },
      data: {
        status: nextStatus,
        websiteStatus,
        ...(nextStatus === 'DELIVERED'
          ? {
              deliveredAt: now,
              paymentStatus: order.paymentStatus === 'pending_cod' ? 'paid' : order.paymentStatus,
            }
          : {}),
      },
      include: {
        items: true,
        statusHistory: { orderBy: { createdAt: 'asc' } },
      },
    });

    await tx.orderStatusHistory.create({
      data: {
        orderId: order.id,
        fromStatus: order.status,
        toStatus: nextStatus,
        websiteStatus,
        actorAdminId: req.admin?.id,
        actorName: req.admin?.displayName || req.admin?.username || 'Admin',
        note: parsed.data.note?.trim() || null,
        syncedToWebsite: true,
      },
    });

    await tx.auditLog.create({
      data: {
        adminId: req.admin?.id,
        adminUsername: req.admin?.username,
        action: 'ORDER_STATUS_UPDATED',
        targetType: 'order',
        targetId: order.id,
        details: { from: order.status, to: nextStatus, websiteStatus },
        ipAddress: req.ip,
      },
    });

    return row;
  });

  res.json({ success: true, order: updated, syncedToWebsite: true });
});

export default router;
