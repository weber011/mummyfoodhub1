import fs from 'fs';
import admin from 'firebase-admin';
import { prisma } from '../db/prisma';
import { getEnv } from '../config/env';

let fcmApp: admin.app.App | null = null;
let initError: string | null = null;

export function getFcmStatus(): { configured: boolean; error: string | null } {
  initFirebaseIfNeeded();
  return { configured: Boolean(fcmApp), error: initError };
}

function initFirebaseIfNeeded() {
  if (fcmApp || initError) return;
  const env = getEnv();

  let serviceAccountRaw = env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (!serviceAccountRaw && env.FIREBASE_SERVICE_ACCOUNT_PATH) {
    try {
      serviceAccountRaw = fs.readFileSync(env.FIREBASE_SERVICE_ACCOUNT_PATH, 'utf-8');
    } catch (err: any) {
      initError = `Failed reading FIREBASE_SERVICE_ACCOUNT_PATH: ${err?.message}`;
      return;
    }
  }

  if (!serviceAccountRaw) {
    initError = 'FIREBASE_SERVICE_ACCOUNT not configured.';
    return;
  }

  try {
    const parsed = JSON.parse(serviceAccountRaw);
    fcmApp = admin.initializeApp({
      credential: admin.credential.cert(parsed),
    });
  } catch (err: any) {
    initError = `Invalid FIREBASE_SERVICE_ACCOUNT JSON: ${err?.message}`;
  }
}

export async function dispatchNewOrderAlert(order: {
  id: string;
  externalOrderId: string;
  orderNumber: string;
  customerName: string;
  preferredDeliveryTime: string;
  itemsSummary: string;
  specialInstructions?: string | null;
}) {
  initFirebaseIfNeeded();

  const title = 'NEW ORDER RECEIVED!';
  const body = `Customer: ${order.customerName}\nItems: ${order.itemsSummary}\nDelivery: ${order.preferredDeliveryTime || 'ASAP'}\nORDER ID: ${order.orderNumber}`;

  const notificationRecord = await prisma.notification.create({
    data: {
      orderId: order.id,
      type: 'NEW_ORDER',
      channel: 'MUMMYFOOD_NEW_ORDERS',
      title,
      body,
      payload: {
        type: 'NEW_ORDER',
        orderId: order.id,
        externalOrderId: order.externalOrderId,
        orderNumber: order.orderNumber,
        customerName: order.customerName,
        itemsSummary: order.itemsSummary,
        preferredDeliveryTime: order.preferredDeliveryTime,
        specialInstructions: order.specialInstructions || '',
      },
      status: 'queued',
    },
  });

  if (!fcmApp) {
    await prisma.notification.update({
      where: { id: notificationRecord.id },
      data: {
        status: 'failed',
        attemptCount: 1,
        errorMessage: initError || 'FCM not configured',
      },
    });
    return { delivered: false, reason: initError || 'FCM not configured' };
  }

  const tokens = await prisma.deviceToken.findMany({
    where: { isActive: true, platform: 'android' },
  });

  if (tokens.length === 0) {
    await prisma.notification.update({
      where: { id: notificationRecord.id },
      data: {
        status: 'failed',
        attemptCount: 1,
        errorMessage: 'No active Android device tokens registered.',
      },
    });
    return { delivered: false, reason: 'No active device tokens' };
  }

  const tokenList = tokens.map((t) => t.fcmToken);

  // Send high-priority DATA-ONLY FCM message so our native OrderAlertFirebaseService
  // wakes up even when app is terminated/background/locked and starts the repeating alarm!
  const response = await admin.messaging(fcmApp).sendEachForMulticast({
    tokens: tokenList,
    android: {
      priority: 'high',
      ttl: 120 * 1000,
    },
    data: {
      type: 'NEW_ORDER',
      channelId: 'MUMMYFOOD_NEW_ORDERS',
      orderId: order.id,
      externalOrderId: order.externalOrderId,
      orderNumber: order.orderNumber,
      customerName: order.customerName,
      itemsSummary: order.itemsSummary,
      preferredDeliveryTime: order.preferredDeliveryTime || 'ASAP',
      specialInstructions: order.specialInstructions || '',
      title,
      body,
    },
  });

  const invalidTokens: string[] = [];
  response.responses.forEach((resp, idx) => {
    const code = resp.error?.code;
    if (
      code === 'messaging/registration-token-not-registered' ||
      code === 'messaging/invalid-registration-token'
    ) {
      invalidTokens.push(tokenList[idx]);
    }
  });

  if (invalidTokens.length > 0) {
    await prisma.deviceToken.updateMany({
      where: { fcmToken: { in: invalidTokens } },
      data: { isActive: false },
    });
  }

  const status =
    response.successCount === tokenList.length
      ? 'sent'
      : response.successCount > 0
        ? 'partial_fail'
        : 'failed';

  await prisma.notification.update({
    where: { id: notificationRecord.id },
    data: {
      status,
      attemptCount: 1,
      sentAt: response.successCount > 0 ? new Date() : null,
      errorMessage:
        response.failureCount > 0
          ? `${response.failureCount}/${tokenList.length} device deliveries failed`
          : null,
    },
  });

  return {
    delivered: response.successCount > 0,
    successCount: response.successCount,
    failureCount: response.failureCount,
  };
}

export async function dispatchOrderAcknowledgedSignal(orderId: string, orderNumber: string) {
  await prisma.notification.updateMany({
    where: { orderId, acknowledgedAt: null },
    data: { status: 'acknowledged', acknowledgedAt: new Date() },
  });

  initFirebaseIfNeeded();
  if (!fcmApp) return;

  const tokens = await prisma.deviceToken.findMany({
    where: { isActive: true, platform: 'android' },
  });
  if (tokens.length === 0) return;

  await admin
    .messaging(fcmApp)
    .sendEachForMulticast({
      tokens: tokens.map((t) => t.fcmToken),
      android: { priority: 'high', ttl: 60 * 1000 },
      data: {
        type: 'ORDER_ACKNOWLEDGED',
        orderId,
        orderNumber,
      },
    })
    .catch((err) => console.error('[fcm ack signal]', err?.message));
}
