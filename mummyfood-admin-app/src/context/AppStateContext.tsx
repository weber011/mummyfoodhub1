import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AppState, Platform, ToastAndroid } from 'react-native';
import {
  apiRequest,
  clearSessionTokens,
  getApiBaseUrl,
  getCurrentRefreshToken,
  hydrateAuthStorage,
  saveSessionTokens,
  setApiBaseUrl,
  setAuthExpiredCallback,
} from '../services/apiClient';
import {
  acknowledgeNativeOrderAlert,
  applyNativeAlertPreferences,
  consumeInitialOpenedOrderId,
  ensureAndroidPermissionsAndFcmToken,
  subscribeToOrderNotificationOpens,
  subscribeToPendingNativeUpdates,
  syncNativePendingOrderAlerts,
} from '../services/orderAlerts';
import {
  AdminOrderStatus,
  BusinessSettings,
  MainTab,
  Order,
  OrdersFilter,
} from '../types/order';

interface AdminUser {
  id: string;
  username: string;
  displayName: string;
}

interface OrderCounts {
  newCount: number;
  activeCount: number;
  completedCount: number;
  todayTotal: number;
}

interface IntegrationHealth {
  redisConfigured: boolean;
  redisReadOnlyMode: boolean;
  fcm: { configured: boolean; error: string | null };
  registeredAndroidDevices: number;
  websiteReachable: boolean;
  websiteSupportsDeliveryToggle: boolean;
  websiteDeliveryOpen: boolean | null;
}

interface AppStateValue {
  isHydrated: boolean;
  isAuthenticated: boolean;
  admin: AdminUser | null;
  serverUrl: string;
  updateServerUrl: (url: string) => Promise<void>;
  loginLoading: boolean;
  loginError: string | null;
  signIn: (username: string, password: string) => Promise<boolean>;
  signOut: (revokeAll?: boolean) => Promise<void>;

  activeTab: MainTab;
  setActiveTab: (tab: MainTab) => void;
  ordersFilter: OrdersFilter;
  setOrdersFilter: (filter: OrdersFilter) => void;
  selectedOrderId: string | null;
  openOrderDetails: (orderId: string) => void;
  closeOrderDetails: () => void;
  handleHardwareBack: () => boolean;

  orders: Order[];
  orderCounts: OrderCounts;
  ordersLoading: boolean;
  connectionError: string | null;
  refreshOrders: (triggerRedisSync?: boolean) => Promise<void>;
  fetchOrderDetail: (orderId: string) => Promise<Order | null>;
  acceptOrder: (orderId: string) => Promise<{ ok: boolean; error?: string }>;
  rejectOrder: (orderId: string, reason: string) => Promise<{ ok: boolean; error?: string }>;
  advanceOrderStatus: (
    orderId: string,
    nextStatus: 'PREPARING' | 'READY' | 'OUT_FOR_DELIVERY' | 'DELIVERED',
    note?: string
  ) => Promise<{ ok: boolean; error?: string }>;

  businessSettings: BusinessSettings | null;
  integrations: IntegrationHealth | null;
  lastSuccessfulSyncAt: string | null;
  refreshSettings: () => Promise<void>;
  toggleDeliveryAvailability: (
    deliveryOpen: boolean
  ) => Promise<{ ok: boolean; warning?: string | null; error?: string }>;
  updateNotificationPrefs: (patch: {
    soundEnabled?: boolean;
    vibrationEnabled?: boolean;
    repeatAlertIntervalSec?: number;
  }) => Promise<{ ok: boolean; error?: string }>;

  notificationPermissionStatus: string;
  fcmTokenError: string | null;
  refreshDeviceRegistration: () => Promise<void>;

  activePopupOrder: Order | null;
  dismissPopupOrder: () => void;
}

const AppStateContext = createContext<AppStateValue | null>(null);

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const [isHydrated, setIsHydrated] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [serverUrl, setServerUrl] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [activeTab, setActiveTabState] = useState<MainTab>('home');
  const [tabHistory, setTabHistory] = useState<MainTab[]>([]);
  const [ordersFilter, setOrdersFilter] = useState<OrdersFilter>('new');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  const [orders, setOrders] = useState<Order[]>([]);
  const [orderCounts, setOrderCounts] = useState<OrderCounts>({
    newCount: 0,
    activeCount: 0,
    completedCount: 0,
    todayTotal: 0,
  });
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  const [businessSettings, setBusinessSettings] = useState<BusinessSettings | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationHealth | null>(null);
  const [lastSuccessfulSyncAt, setLastSuccessfulSyncAt] = useState<string | null>(null);

  const [notificationPermissionStatus, setNotificationPermissionStatus] = useState('checking');
  const [fcmTokenError, setFcmTokenError] = useState<string | null>(null);
  const [activePopupOrder, setActivePopupOrder] = useState<Order | null>(null);

  const lastSeenNewIdsRef = useRef<Set<string>>(new Set());
  const firstFetchDoneRef = useRef(false);
  const lastBackPressRef = useRef<number>(0);

  const handleForcedLogout = useCallback(() => {
    setIsAuthenticated(false);
    setAdmin(null);
    setOrders([]);
    setSelectedOrderId(null);
    setActivePopupOrder(null);
    syncNativePendingOrderAlerts([]);
  }, []);

  useEffect(() => {
    setAuthExpiredCallback(handleForcedLogout);
  }, [handleForcedLogout]);

  // Hydrate server URL & encrypted JWT session on boot
  useEffect(() => {
    let mounted = true;
    (async () => {
      const { baseUrl, hasTokens } = await hydrateAuthStorage();
      if (!mounted) return;
      setServerUrl(baseUrl);
      if (baseUrl && hasTokens) {
        try {
          const me = await apiRequest<{ admin: AdminUser }>('/api/auth/me');
          if (!mounted) return;
          setAdmin(me.admin);
          setIsAuthenticated(true);
        } catch {
          await clearSessionTokens();
        }
      }
      if (mounted) setIsHydrated(true);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const updateServerUrl = async (url: string) => {
    const clean = await setApiBaseUrl(url);
    setServerUrl(clean);
  };

  const refreshOrders = useCallback(async (triggerRedisSync = false) => {
    if (!getApiBaseUrl()) return;
    try {
      setOrdersLoading(true);
      if (triggerRedisSync) {
        await apiRequest('/api/orders/sync', { method: 'POST' }).catch(() => {});
      }
      const res = await apiRequest<{ orders: Order[]; counts: OrderCounts }>(
        '/api/orders?filter=all&limit=150'
      );
      setOrders(res.orders);
      setOrderCounts(res.counts);
      setConnectionError(null);

      const newOrders = res.orders.filter((o) => o.status === 'NEW');
      syncNativePendingOrderAlerts(newOrders);

      if (firstFetchDoneRef.current) {
        const brandNew = newOrders.find((o) => !lastSeenNewIdsRef.current.has(o.id));
        if (brandNew) {
          setActivePopupOrder(brandNew);
        }
      }
      firstFetchDoneRef.current = true;
      lastSeenNewIdsRef.current = new Set(newOrders.map((o) => o.id));
    } catch (err: any) {
      setConnectionError(err?.message || 'Unable to sync orders from backend.');
    } finally {
      setOrdersLoading(false);
    }
  }, []);

  const refreshSettings = useCallback(async () => {
    if (!getApiBaseUrl()) return;
    try {
      const res = await apiRequest<{
        settings: BusinessSettings;
        integrations: IntegrationHealth;
        lastSuccessfulSyncAt: string | null;
      }>('/api/settings');
      setBusinessSettings(res.settings);
      setIntegrations(res.integrations);
      setLastSuccessfulSyncAt(res.lastSuccessfulSyncAt);
      applyNativeAlertPreferences({
        soundEnabled: res.settings.soundEnabled,
        vibrationEnabled: res.settings.vibrationEnabled,
        repeatAlertIntervalSec: res.settings.repeatAlertIntervalSec,
      });
    } catch {
      // Handled via connectionError on Home/Orders
    }
  }, []);

  const refreshDeviceRegistration = useCallback(async () => {
    const info = await ensureAndroidPermissionsAndFcmToken();
    setNotificationPermissionStatus(info.permissionStatus);
    setFcmTokenError(info.fcmError);
    if (info.fcmToken && getApiBaseUrl()) {
      await apiRequest('/api/auth/device-token', {
        method: 'POST',
        body: {
          fcmToken: info.fcmToken,
          platform: 'android',
          deviceName: Platform.OS,
          appVersion: '2.0.0',
        },
      }).catch(() => {});
    }
  }, []);

  // Poll orders & settings while authenticated and handle notification deep links
  useEffect(() => {
    if (!isAuthenticated) return;

    refreshOrders(false);
    refreshSettings();
    refreshDeviceRegistration();

    consumeInitialOpenedOrderId().then((id) => {
      if (id) {
        setActiveTabState('orders');
        setSelectedOrderId(id);
      }
    });

    const unsubOpen = subscribeToOrderNotificationOpens((orderId) => {
      setActiveTabState('orders');
      setSelectedOrderId(orderId);
      refreshOrders(false);
    });

    const unsubPending = subscribeToPendingNativeUpdates(() => {
      refreshOrders(false);
    });

    const pollTimer = setInterval(() => {
      refreshOrders(false);
    }, 5000);

    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refreshOrders(false);
        refreshSettings();
      }
    });

    return () => {
      clearInterval(pollTimer);
      unsubOpen();
      unsubPending();
      appStateSub.remove();
    };
  }, [isAuthenticated, refreshOrders, refreshSettings, refreshDeviceRegistration]);

  const signIn = async (username: string, password: string): Promise<boolean> => {
    if (!getApiBaseUrl()) {
      setLoginError('Please set your Admin Backend HTTPS URL before signing in.');
      return false;
    }
    setLoginLoading(true);
    setLoginError(null);
    try {
      const res = await apiRequest<{
        admin: AdminUser;
        accessToken: string;
        refreshToken: string;
      }>('/api/auth/login', {
        method: 'POST',
        skipAuth: true,
        body: {
          username: username.trim(),
          password,
          deviceInfo: `Android ${Platform.Version}`,
        },
      });
      await saveSessionTokens(res.accessToken, res.refreshToken);
      setAdmin(res.admin);
      firstFetchDoneRef.current = false;
      setIsAuthenticated(true);
      return true;
    } catch (err: any) {
      setLoginError(err?.message || 'Sign in failed.');
      return false;
    } finally {
      setLoginLoading(false);
    }
  };

  const signOut = async (revokeAll = false) => {
    try {
      await apiRequest('/api/auth/logout', {
        method: 'POST',
        body: { refreshToken: getCurrentRefreshToken(), revokeAll },
      });
    } catch {
      // Clear local session regardless
    }
    await clearSessionTokens();
    handleForcedLogout();
    setActiveTabState('home');
    setTabHistory([]);
  };

  const setActiveTab = useCallback((tab: MainTab) => {
    setActiveTabState((prev) => {
      if (prev === tab) return prev;
      if (tab === 'home') {
        setTabHistory([]);
      } else {
        setTabHistory((hist) => [...hist.slice(-8), prev]);
      }
      return tab;
    });
  }, []);

  const openOrderDetails = (orderId: string) => setSelectedOrderId(orderId);
  const closeOrderDetails = () => setSelectedOrderId(null);
  const dismissPopupOrder = () => setActivePopupOrder(null);

  const fetchOrderDetail = async (orderId: string): Promise<Order | null> => {
    try {
      const res = await apiRequest<{ order: Order }>(`/api/orders/${orderId}`);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
      return res.order;
    } catch {
      return null;
    }
  };

  const acceptOrder = async (orderId: string) => {
    try {
      const res = await apiRequest<{ order: Order }>(`/api/orders/${orderId}/accept`, {
        method: 'POST',
      });
      // ONLY acknowledge native alarm AFTER authoritative backend commits & syncs with website
      acknowledgeNativeOrderAlert(orderId);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
      setActivePopupOrder((curr) => (curr?.id === orderId ? null : curr));
      refreshOrders(false);
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Failed to accept order.' };
    }
  };

  const rejectOrder = async (orderId: string, reason: string) => {
    try {
      const res = await apiRequest<{ order: Order }>(`/api/orders/${orderId}/reject`, {
        method: 'POST',
        body: { reason },
      });
      acknowledgeNativeOrderAlert(orderId);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
      setActivePopupOrder((curr) => (curr?.id === orderId ? null : curr));
      refreshOrders(false);
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Failed to reject order.' };
    }
  };

  const advanceOrderStatus = async (
    orderId: string,
    nextStatus: 'PREPARING' | 'READY' | 'OUT_FOR_DELIVERY' | 'DELIVERED',
    note?: string
  ) => {
    try {
      const res = await apiRequest<{ order: Order }>(`/api/orders/${orderId}/status`, {
        method: 'PATCH',
        body: { status: nextStatus, note },
      });
      setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
      refreshOrders(false);
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Failed to update status.' };
    }
  };

  const toggleDeliveryAvailability = async (deliveryOpen: boolean) => {
    try {
      const res = await apiRequest<{
        settings: BusinessSettings;
        syncedToWebsite: boolean;
        warning?: string | null;
      }>('/api/settings/delivery-availability', {
        method: 'POST',
        body: { deliveryOpen },
      });
      setBusinessSettings(res.settings);
      refreshSettings();
      return { ok: true, warning: res.warning };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Failed to update delivery status.' };
    }
  };

  const updateNotificationPrefs = async (patch: {
    soundEnabled?: boolean;
    vibrationEnabled?: boolean;
    repeatAlertIntervalSec?: number;
  }) => {
    try {
      const res = await apiRequest<{ settings: BusinessSettings }>('/api/settings', {
        method: 'PATCH',
        body: patch,
      });
      setBusinessSettings(res.settings);
      applyNativeAlertPreferences({
        soundEnabled: res.settings.soundEnabled,
        vibrationEnabled: res.settings.vibrationEnabled,
        repeatAlertIntervalSec: res.settings.repeatAlertIntervalSec,
      });
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Failed to save notification settings.' };
    }
  };

  const handleHardwareBack = useCallback((): boolean => {
    if (activePopupOrder) {
      setActivePopupOrder(null);
      return true;
    }
    if (selectedOrderId) {
      setSelectedOrderId(null);
      return true;
    }
    if (tabHistory.length > 0) {
      const prevTab = tabHistory[tabHistory.length - 1];
      setTabHistory((hist) => hist.slice(0, -1));
      setActiveTabState(prevTab);
      return true;
    }
    if (activeTab !== 'home') {
      setActiveTabState('home');
      return true;
    }
    const now = Date.now();
    if (now - lastBackPressRef.current < 2000) {
      return false;
    }
    lastBackPressRef.current = now;
    if (Platform.OS === 'android') {
      ToastAndroid.show('Press Back again to exit app', ToastAndroid.SHORT);
    }
    return true;
  }, [activePopupOrder, selectedOrderId, tabHistory, activeTab]);

  return (
    <AppStateContext.Provider
      value={{
        isHydrated,
        isAuthenticated,
        admin,
        serverUrl,
        updateServerUrl,
        loginLoading,
        loginError,
        signIn,
        signOut,
        activeTab,
        setActiveTab,
        ordersFilter,
        setOrdersFilter,
        selectedOrderId,
        openOrderDetails,
        closeOrderDetails,
        handleHardwareBack,
        orders,
        orderCounts,
        ordersLoading,
        connectionError,
        refreshOrders,
        fetchOrderDetail,
        acceptOrder,
        rejectOrder,
        advanceOrderStatus,
        businessSettings,
        integrations,
        lastSuccessfulSyncAt,
        refreshSettings,
        toggleDeliveryAvailability,
        updateNotificationPrefs,
        notificationPermissionStatus,
        fcmTokenError,
        refreshDeviceRegistration,
        activePopupOrder,
        dismissPopupOrder,
      }}
    >
      {children}
    </AppStateContext.Provider>
  );
}

export function useAppState() {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error('useAppState must be used within AppStateProvider');
  return ctx;
}
