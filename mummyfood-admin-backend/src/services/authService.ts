import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../db/prisma';
import { getEnv } from '../config/env';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;
const ACCESS_TOKEN_TTL = '15m';
const REFRESH_TOKEN_DAYS = 30;

export interface AccessTokenPayload {
  sub: string;
  username: string;
  displayName: string;
  type: 'access';
}

interface RefreshTokenPayload {
  sub: string;
  sid: string;
  jti: string;
  type: 'refresh';
}

function sha256(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export async function ensureInitialAdminFromEnv(): Promise<{
  created: boolean;
  username?: string;
  reason?: string;
}> {
  const env = getEnv();
  const username = env.ADMIN_USERNAME?.trim();
  if (!username) {
    return { created: false, reason: 'ADMIN_USERNAME not configured' };
  }

  const existing = await prisma.admin.findUnique({ where: { username } });
  if (existing) {
    return { created: false, username };
  }

  let passwordHash = env.ADMIN_PASSWORD_HASH?.trim();
  if (!passwordHash && env.ADMIN_INITIAL_PASSWORD) {
    passwordHash = await bcrypt.hash(env.ADMIN_INITIAL_PASSWORD, 12);
  }

  if (!passwordHash) {
    return { created: false, reason: 'ADMIN_PASSWORD_HASH or ADMIN_INITIAL_PASSWORD required for bootstrap' };
  }

  await prisma.admin.create({
    data: {
      username,
      passwordHash,
      displayName: 'MummyFood Owner',
    },
  });

  return { created: true, username };
}

function issueAccessToken(admin: { id: string; username: string; displayName: string }): string {
  const env = getEnv();
  const payload: AccessTokenPayload = {
    sub: admin.id,
    username: admin.username,
    displayName: admin.displayName,
    type: 'access',
  };
  return jwt.sign(payload, env.JWT_SECRET, { expiresIn: ACCESS_TOKEN_TTL });
}

async function createSessionTokens(
  admin: { id: string; username: string; displayName: string },
  deviceInfo?: string
) {
  const env = getEnv();
  const sessionId = crypto.randomUUID();
  const jti = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000);

  const refreshPayload: RefreshTokenPayload = {
    sub: admin.id,
    sid: sessionId,
    jti,
    type: 'refresh',
  };

  const refreshToken = jwt.sign(refreshPayload, env.JWT_REFRESH_SECRET, {
    expiresIn: `${REFRESH_TOKEN_DAYS}d`,
  });

  await prisma.adminSession.create({
    data: {
      id: sessionId,
      adminId: admin.id,
      tokenHash: sha256(refreshToken),
      deviceInfo: deviceInfo?.slice(0, 200) || null,
      expiresAt,
    },
  });

  return {
    accessToken: issueAccessToken(admin),
    refreshToken,
    expiresInSec: 15 * 60,
  };
}

export async function loginAdmin(
  username: string,
  password: string,
  ipAddress?: string,
  deviceInfo?: string
): Promise<
  | {
      ok: true;
      admin: { id: string; username: string; displayName: string };
      accessToken: string;
      refreshToken: string;
      expiresInSec: number;
    }
  | { ok: false; status: number; error: string }
> {
  const cleanUser = username.trim();
  const admin = await prisma.admin.findUnique({ where: { username: cleanUser } });

  if (!admin) {
    await prisma.auditLog.create({
      data: {
        adminUsername: cleanUser,
        action: 'LOGIN_FAILED',
        details: { reason: 'unknown_username' },
        ipAddress,
      },
    });
    return { ok: false, status: 401, error: 'Invalid username or password.' };
  }

  if (admin.lockedUntil && admin.lockedUntil > new Date()) {
    const minsLeft = Math.max(1, Math.ceil((admin.lockedUntil.getTime() - Date.now()) / 60000));
    return {
      ok: false,
      status: 423,
      error: `Account temporarily locked due to repeated failed attempts. Try again in ${minsLeft} minute(s).`,
    };
  }

  const valid = await bcrypt.compare(password, admin.passwordHash);
  if (!valid) {
    const nextFailed = admin.failedAttempts + 1;
    const lockUntil =
      nextFailed >= MAX_FAILED_ATTEMPTS
        ? new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000)
        : null;

    await prisma.admin.update({
      where: { id: admin.id },
      data: {
        failedAttempts: nextFailed,
        lockedUntil: lockUntil,
      },
    });

    await prisma.auditLog.create({
      data: {
        adminId: admin.id,
        adminUsername: admin.username,
        action: lockUntil ? 'ACCOUNT_LOCKED' : 'LOGIN_FAILED',
        details: { failedAttempts: nextFailed },
        ipAddress,
      },
    });

    if (lockUntil) {
      return {
        ok: false,
        status: 423,
        error: `Too many failed attempts. Account locked for ${LOCKOUT_MINUTES} minutes.`,
      };
    }

    return { ok: false, status: 401, error: 'Invalid username or password.' };
  }

  await prisma.admin.update({
    where: { id: admin.id },
    data: {
      failedAttempts: 0,
      lockedUntil: null,
      lastLoginAt: new Date(),
    },
  });

  const tokens = await createSessionTokens(admin, deviceInfo);

  await prisma.auditLog.create({
    data: {
      adminId: admin.id,
      adminUsername: admin.username,
      action: 'LOGIN_SUCCESS',
      details: { deviceInfo: deviceInfo || 'mobile' },
      ipAddress,
    },
  });

  return {
    ok: true,
    admin: { id: admin.id, username: admin.username, displayName: admin.displayName },
    ...tokens,
  };
}

export async function rotateRefreshToken(
  rawRefreshToken: string,
  ipAddress?: string,
  deviceInfo?: string
): Promise<
  | {
      ok: true;
      admin: { id: string; username: string; displayName: string };
      accessToken: string;
      refreshToken: string;
      expiresInSec: number;
    }
  | { ok: false; error: string }
> {
  const env = getEnv();
  let decoded: RefreshTokenPayload;
  try {
    decoded = jwt.verify(rawRefreshToken, env.JWT_REFRESH_SECRET) as RefreshTokenPayload;
    if (decoded.type !== 'refresh') {
      return { ok: false, error: 'Invalid refresh token type.' };
    }
  } catch {
    return { ok: false, error: 'Expired or invalid refresh token.' };
  }

  const tokenHash = sha256(rawRefreshToken);
  const session = await prisma.adminSession.findUnique({
    where: { tokenHash },
    include: { admin: true },
  });

  if (!session || session.expiresAt <= new Date()) {
    return { ok: false, error: 'Session expired.' };
  }

  // Detect token reuse of a revoked session -> revoke all active sessions for this admin
  if (session.revokedAt) {
    await prisma.adminSession.updateMany({
      where: { adminId: session.adminId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await prisma.auditLog.create({
      data: {
        adminId: session.adminId,
        adminUsername: session.admin.username,
        action: 'REFRESH_TOKEN_REUSE_DETECTED',
        ipAddress,
      },
    });
    return { ok: false, error: 'Session revoked for security.' };
  }

  const newSessionId = crypto.randomUUID();
  const newJti = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000);
  const newRefresh = jwt.sign(
    {
      sub: session.admin.id,
      sid: newSessionId,
      jti: newJti,
      type: 'refresh',
    } satisfies RefreshTokenPayload,
    env.JWT_REFRESH_SECRET,
    { expiresIn: `${REFRESH_TOKEN_DAYS}d` }
  );

  await prisma.$transaction([
    prisma.adminSession.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    }),
    prisma.adminSession.create({
      data: {
        id: newSessionId,
        adminId: session.admin.id,
        tokenHash: sha256(newRefresh),
        deviceInfo: deviceInfo || session.deviceInfo,
        expiresAt,
      },
    }),
  ]);

  return {
    ok: true,
    admin: {
      id: session.admin.id,
      username: session.admin.username,
      displayName: session.admin.displayName,
    },
    accessToken: issueAccessToken(session.admin),
    refreshToken: newRefresh,
    expiresInSec: 15 * 60,
  };
}

export async function logoutAdmin(
  adminId: string,
  refreshToken?: string,
  revokeAll = false,
  ipAddress?: string
) {
  if (revokeAll) {
    await prisma.adminSession.updateMany({
      where: { adminId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  } else if (refreshToken) {
    await prisma.adminSession.updateMany({
      where: { adminId, tokenHash: sha256(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  await prisma.auditLog.create({
    data: {
      adminId,
      action: revokeAll ? 'LOGOUT_ALL_SESSIONS' : 'LOGOUT',
      ipAddress,
    },
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload | null {
  try {
    const env = getEnv();
    const decoded = jwt.verify(token, env.JWT_SECRET) as AccessTokenPayload;
    if (decoded.type !== 'access') return null;
    return decoded;
  } catch {
    return null;
  }
}
