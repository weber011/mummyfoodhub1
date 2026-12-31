import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db/prisma';
import { getEnv, getRedisCredentials } from '../config/env';
import { AuthenticatedRequest, requireAuth } from '../middleware/requireAuth';
import {
  fetchWebsiteSettings,
  updateWebsiteDeliveryAvailability,
} from '../services/websiteClient';
import { getFcmStatus } from '../services/fcmService';

const router = Router();
router.use(requireAuth);

async function ensureBusinessSettings() {
  const env = getEnv();
  return prisma.businessSetting.upsert({
    where: { key: 'default' },
    create: {
      key: 'default',
      deliveryOpen: true,
      deliverySyncedToWebsite: false,
      repeatAlertIntervalSec: env.DEFAULT_REPEAT_ALERT_INTERVAL_SEC,
      soundEnabled: true,
      vibrationEnabled: true,
      kitchenLat: env.KITCHEN_LAT,
      kitchenLng: env.KITCHEN_LNG,
      kitchenLabel: env.KITCHEN_LABEL,
    },
    update: {},
  });
}

router.get('/', async (_req, res) => {
  const [settings, recentSyncs, websiteSettingsRes, activeTokensCount] = await Promise.all([
    ensureBusinessSettings(),
    prisma.syncLog.findMany({
      orderBy: { startedAt: 'desc' },
      take: 10,
    }),
    fetchWebsiteSettings(),
    prisma.deviceToken.count({ where: { isActive: true } }),
  ]);

  const lastSuccessfulSync = recentSyncs.find((s) => s.status === 'success');
  const websiteSupportsDeliveryToggle = Boolean(
    websiteSettingsRes.ok &&
      websiteSettingsRes.settings &&
      'deliveryOpen' in websiteSettingsRes.settings
  );

  res.json({
    settings,
    integrations: {
      redisConfigured: getRedisCredentials().configured,
      redisReadOnlyMode: getRedisCredentials().isReadOnlyToken,
      fcm: getFcmStatus(),
      registeredAndroidDevices: activeTokensCount,
      websiteReachable: websiteSettingsRes.ok,
      websiteSupportsDeliveryToggle,
      websiteDeliveryOpen: websiteSettingsRes.settings?.deliveryOpen ?? null,
    },
    lastSuccessfulSyncAt: lastSuccessfulSync?.finishedAt || null,
    recentSyncs,
  });
});

const patchPrefsSchema = z.object({
  repeatAlertIntervalSec: z.number().int().min(3).max(60).optional(),
  soundEnabled: z.boolean().optional(),
  vibrationEnabled: z.boolean().optional(),
});

router.patch('/', async (req: AuthenticatedRequest, res) => {
  const parsed = patchPrefsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings update.' });
    return;
  }

  await ensureBusinessSettings();
  const updated = await prisma.businessSetting.update({
    where: { key: 'default' },
    data: {
      ...parsed.data,
      updatedBy: req.admin?.username || 'admin',
    },
  });

  await prisma.auditLog.create({
    data: {
      adminId: req.admin?.id,
      adminUsername: req.admin?.username,
      action: 'NOTIFICATION_SETTINGS_UPDATED',
      targetType: 'business_settings',
      details: parsed.data,
      ipAddress: req.ip,
    },
  });

  res.json({ success: true, settings: updated });
});

router.post('/delivery-availability', async (req: AuthenticatedRequest, res) => {
  const deliveryOpen = req.body?.deliveryOpen;
  if (typeof deliveryOpen !== 'boolean') {
    res.status(400).json({ error: 'deliveryOpen boolean is required.' });
    return;
  }

  const websiteRes = await updateWebsiteDeliveryAvailability(deliveryOpen);
  if (!websiteRes.ok) {
    res.status(websiteRes.status || 502).json({
      error: `Could not update website delivery availability: ${websiteRes.error}`,
      syncedToWebsite: false,
      websiteSupportsDeliveryToggle: false,
    });
    return;
  }

  await ensureBusinessSettings();
  const updated = await prisma.businessSetting.update({
    where: { key: 'default' },
    data: {
      deliveryOpen,
      deliverySyncedToWebsite: websiteRes.supportedByWebsite,
      updatedBy: req.admin?.username || 'admin',
    },
  });

  await prisma.auditLog.create({
    data: {
      adminId: req.admin?.id,
      adminUsername: req.admin?.username,
      action: deliveryOpen ? 'DELIVERY_OPENED' : 'DELIVERY_CLOSED',
      targetType: 'business_settings',
      details: {
        deliveryOpen,
        syncedToWebsite: websiteRes.supportedByWebsite,
      },
      ipAddress: req.ip,
    },
  });

  res.json({
    success: true,
    settings: updated,
    syncedToWebsite: websiteRes.supportedByWebsite,
    warning: websiteRes.supportedByWebsite
      ? null
      : 'Saved on website settings, but the live website checkout/orders route does not yet enforce deliveryOpen until the minimal website patch is applied.',
  });
});

export default router;
