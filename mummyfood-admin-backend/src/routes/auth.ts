import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import {
  loginAdmin,
  logoutAdmin,
  rotateRefreshToken,
} from '../services/authService';
import { AuthenticatedRequest, requireAuth } from '../middleware/requireAuth';
import { prisma } from '../db/prisma';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 12,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts from this network. Please wait 15 minutes.' },
});

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
  deviceInfo: z.string().optional(),
});

router.post('/login', loginLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Username and password are required.' });
    return;
  }

  const result = await loginAdmin(
    parsed.data.username,
    parsed.data.password,
    req.ip,
    parsed.data.deviceInfo || req.headers['user-agent']
  );

  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }

  res.json({
    admin: result.admin,
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    expiresInSec: result.expiresInSec,
  });
});

router.post('/refresh', async (req, res) => {
  const refreshToken = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : '';
  if (!refreshToken) {
    res.status(400).json({ error: 'refreshToken is required.' });
    return;
  }

  const result = await rotateRefreshToken(
    refreshToken,
    req.ip,
    req.headers['user-agent']
  );

  if (!result.ok) {
    res.status(401).json({ error: result.error });
    return;
  }

  res.json({
    admin: result.admin,
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    expiresInSec: result.expiresInSec,
  });
});

router.post('/logout', requireAuth, async (req: AuthenticatedRequest, res) => {
  if (!req.admin) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const refreshToken = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : undefined;
  const revokeAll = Boolean(req.body?.revokeAll);
  await logoutAdmin(req.admin.id, refreshToken, revokeAll, req.ip);
  res.json({ success: true });
});

router.get('/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  res.json({ admin: req.admin });
});

const deviceTokenSchema = z.object({
  fcmToken: z.string().min(10),
  platform: z.enum(['android', 'ios']).default('android'),
  deviceName: z.string().optional(),
  appVersion: z.string().optional(),
});

router.post('/device-token', requireAuth, async (req: AuthenticatedRequest, res) => {
  if (!req.admin) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const parsed = deviceTokenSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid device token payload.' });
    return;
  }

  const { fcmToken, platform, deviceName, appVersion } = parsed.data;
  await prisma.deviceToken.upsert({
    where: { fcmToken },
    create: {
      adminId: req.admin.id,
      fcmToken,
      platform,
      deviceName: deviceName || null,
      appVersion: appVersion || null,
      isActive: true,
      lastSeenAt: new Date(),
    },
    update: {
      adminId: req.admin.id,
      platform,
      deviceName: deviceName || null,
      appVersion: appVersion || null,
      isActive: true,
      lastSeenAt: new Date(),
    },
  });

  res.json({ success: true });
});

export default router;
