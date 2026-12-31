import { NativeEventEmitter, NativeModules, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { Order } from '../types/order';
import { getOrderItemsSummary } from '../utils/formatters';

interface NativeOrderAlertModuleType {
  syncPendingOrders(ordersJson: string): void;
  acknowledgeOrder(orderId: string): void;
  setAlertPreferences(soundEnabled: boolean, vibrationEnabled: boolean, repeatIntervalSec: number): void;
  consumeInitialOpenedOrderId(): Promise<string | null>;
  getPendingAlertCount(): Promise<number>;
}

const NativeOrderAlert = NativeModules.OrderAlertModule as NativeOrderAlertModuleType | undefined;
const alertEmitter =
  Platform.OS === 'android' && NativeOrderAlert
    ? new NativeEventEmitter(NativeModules.OrderAlertModule)
    : null;

export async function ensureAndroidPermissionsAndFcmToken(): Promise<{
  permissionStatus: string;
  fcmToken: string | null;
  fcmError: string | null;
}> {
  if (Platform.OS === 'web') {
    return { permissionStatus: 'web-unsupported', fcmToken: null, fcmError: 'Web preview does not receive Android FCM pushes.' };
  }

  let permissionStatus = 'unknown';
  try {
    const existing = await Notifications.getPermissionsAsync();
    if (existing.granted) {
      permissionStatus = 'granted';
    } else {
      const req = await Notifications.requestPermissionsAsync();
      permissionStatus = req.granted ? 'granted' : req.status;
    }
  } catch {
    permissionStatus = 'unavailable';
  }

  if (Platform.OS === 'android') {
    try {
      await Notifications.setNotificationChannelAsync('MUMMYFOOD_NEW_ORDERS', {
        name: 'MummyFood New Orders',
        description: 'High-priority repeating alerts for incoming orders',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 450, 200, 450],
        lightColor: '#E0532A',
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        sound: 'order_alert.wav',
        enableVibrate: true,
        enableLights: true,
      });
    } catch {
      // Handled by native service too
    }
  }

  try {
    const tokenRes = await Notifications.getDevicePushTokenAsync();
    if (tokenRes && typeof tokenRes.data === 'string' && tokenRes.data.length > 0) {
      return { permissionStatus, fcmToken: tokenRes.data, fcmError: null };
    }
    return {
      permissionStatus,
      fcmToken: null,
      fcmError: 'Device push token returned empty (ensure google-services.json is configured).',
    };
  } catch (err: any) {
    return {
      permissionStatus,
      fcmToken: null,
      fcmError: err?.message || 'Firebase/FCM is not initialized (missing google-services.json).',
    };
  }
}

export function syncNativePendingOrderAlerts(pendingNewOrders: Order[]) {
  if (Platform.OS !== 'android' || !NativeOrderAlert) return;
  const payload = pendingNewOrders.map((o) => ({
    orderId: o.id,
    orderNumber: o.orderNumber,
    customerName: o.customerName,
    itemsSummary: getOrderItemsSummary(o.items),
    preferredDeliveryTime: o.preferredDeliveryTime || 'ASAP',
  }));
  NativeOrderAlert.syncPendingOrders(JSON.stringify(payload));
}

export function acknowledgeNativeOrderAlert(orderId: string) {
  if (Platform.OS !== 'android' || !NativeOrderAlert) return;
  NativeOrderAlert.acknowledgeOrder(orderId);
}

export function applyNativeAlertPreferences(prefs: {
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  repeatAlertIntervalSec: number;
}) {
  if (Platform.OS !== 'android' || !NativeOrderAlert) return;
  NativeOrderAlert.setAlertPreferences(
    prefs.soundEnabled,
    prefs.vibrationEnabled,
    prefs.repeatAlertIntervalSec
  );
}

export async function consumeInitialOpenedOrderId(): Promise<string | null> {
  if (Platform.OS !== 'android' || !NativeOrderAlert) return null;
  return NativeOrderAlert.consumeInitialOpenedOrderId();
}

export function subscribeToOrderNotificationOpens(onOpenOrder: (orderId: string) => void) {
  const subs: Array<{ remove: () => void }> = [];

  if (alertEmitter) {
    subs.push(
      alertEmitter.addListener('OrderNotificationOpened', (orderId: unknown) => {
        if (typeof orderId === 'string' && orderId) onOpenOrder(orderId);
      })
    );
  }

  if (Platform.OS !== 'web') {
    subs.push(
      Notifications.addNotificationResponseReceivedListener((resp) => {
        const data = resp.notification.request.content.data as Record<string, unknown> | undefined;
        if (data && typeof data.orderId === 'string') {
          onOpenOrder(data.orderId);
        }
      })
    );
  }

  return () => {
    subs.forEach((s) => s.remove());
  };
}

export function subscribeToPendingNativeUpdates(onTriggerRefresh: () => void) {
  if (!alertEmitter) return () => {};
  const sub = alertEmitter.addListener('OrderAlertPendingUpdated', () => {
    onTriggerRefresh();
  });
  return () => sub.remove();
}
