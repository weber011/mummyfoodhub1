import { Router } from 'express';
import { prisma } from '../db/prisma';
import { getRedisCredentials } from '../config/env';
import { getFcmStatus } from '../services/fcmService';

const router = Router();

router.get('/', async (_req, res) => {
  let dbOk = false;
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbOk = true;
  } catch {
    dbOk = false;
  }

  const lastSync = dbOk
    ? await prisma.syncLog.findFirst({
        where: { status: { in: ['success', 'partial'] } },
        orderBy: { finishedAt: 'desc' },
      })
    : null;

  res.status(dbOk ? 200 : 503).json({
    status: dbOk ? 'ok' : 'degraded',
    postgres: dbOk ? 'connected' : 'unavailable',
    redisWorkerConfigured: getRedisCredentials().configured,
    fcmConfigured: getFcmStatus().configured,
    lastSyncAt: lastSync?.finishedAt || null,
    timestamp: new Date().toISOString(),
  });
});

export default router;
