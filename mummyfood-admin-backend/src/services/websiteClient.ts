import { AdminOrderStatus } from '@prisma/client';
import { getEnv } from '../config/env';

/**
 * Maps internal Admin App status values to the existing website's OrderStatus values.
 * Website supports: pending | confirmed | preparing | out_for_delivery | delivered | cancelled
 */
export function mapAdminStatusToWebsite(status: AdminOrderStatus): string {
  switch (status) {
    case 'NEW':
      return 'pending';
    case 'ACCEPTED':
      return 'confirmed';
    case 'PREPARING':
    case 'READY':
      return 'preparing';
    case 'OUT_FOR_DELIVERY':
      return 'out_for_delivery';
    case 'DELIVERED':
      return 'delivered';
    case 'REJECTED':
      return 'cancelled';
    default:
      return 'pending';
  }
}

export function mapWebsiteStatusToAdmin(
  websiteStatus: string | undefined,
  existingStatus?: AdminOrderStatus
): AdminOrderStatus {
  switch ((websiteStatus || '').toLowerCase()) {
    case 'confirmed':
      return 'ACCEPTED';
    case 'preparing':
      // Preserve READY if admin advanced locally while website only knows 'preparing'
      return existingStatus === 'READY' ? 'READY' : 'PREPARING';
    case 'out_for_delivery':
      return 'OUT_FOR_DELIVERY';
    case 'delivered':
      return 'DELIVERED';
    case 'cancelled':
      return 'REJECTED';
    case 'pending':
    case 'placed':
    default:
      return 'NEW';
  }
}

function getWebsiteHeaders() {
  const env = getEnv();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (env.WEBSITE_ADMIN_USER && env.WEBSITE_ADMIN_PASS) {
    const basic = Buffer.from(`${env.WEBSITE_ADMIN_USER}:${env.WEBSITE_ADMIN_PASS}`).toString('base64');
    headers.Authorization = `Basic ${basic}`;
  }
  return { baseUrl: env.WEBSITE_BASE_URL.replace(/\/$/, ''), headers, configured: Boolean(env.WEBSITE_ADMIN_USER && env.WEBSITE_ADMIN_PASS) };
}

async function websiteFetch<T = any>(
  path: string,
  options: { method?: string; body?: unknown; timeoutMs?: number } = {}
): Promise<{ ok: boolean; status: number; data?: T; error?: string }> {
  const { baseUrl, headers, configured } = getWebsiteHeaders();
  if (!configured) {
    return {
      ok: false,
      status: 503,
      error: 'WEBSITE_ADMIN_USER / WEBSITE_ADMIN_PASS not configured on admin backend.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 12000);
  try {
    let targetUrl = `${baseUrl}${path}`;
    let res: Response | null = null;
    for (let hop = 0; hop < 3; hop++) {
      res = await fetch(targetUrl, {
        method: options.method || 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        redirect: 'manual',
        signal: controller.signal,
      });
      if ([301, 302, 307, 308].includes(res.status)) {
        const loc = res.headers.get('location');
        if (!loc) break;
        targetUrl = new URL(loc, targetUrl).toString();
        continue;
      }
      break;
    }
    if (!res) {
      return { ok: false, status: 502, error: 'Website request failed.' };
    }
    const text = await res.text();
    let json: any;
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      json = { raw: text };
    }
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        data: json,
        error: json?.error || `Website returned HTTP ${res.status}`,
      };
    }
    return { ok: true, status: res.status, data: json as T };
  } catch (err: any) {
    return {
      ok: false,
      status: 502,
      error: err?.name === 'AbortError' ? 'Website API timed out.' : err?.message || 'Website request failed.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function pushOrderStatusToWebsite(externalOrderId: string, nextStatus: AdminOrderStatus) {
  if (nextStatus === 'ACCEPTED') {
    return websiteFetch('/api/admin/orders', {
      method: 'PATCH',
      body: { orderId: externalOrderId, action: 'approve' },
    });
  }
  const websiteStatus = mapAdminStatusToWebsite(nextStatus);
  return websiteFetch('/api/admin/orders', {
    method: 'PATCH',
    body: { orderId: externalOrderId, status: websiteStatus },
  });
}

export async function fetchWebsiteSettings() {
  const { baseUrl } = getWebsiteHeaders();
  try {
    const res = await fetch(`${baseUrl}/api/settings`);
    const json = (await res.json()) as any;
    return { ok: res.ok, settings: json?.settings || null };
  } catch (err: any) {
    return { ok: false, settings: null, error: err?.message };
  }
}

export async function updateWebsiteDeliveryAvailability(deliveryOpen: boolean) {
  const res = await websiteFetch<{ success?: boolean; settings?: Record<string, any> }>('/api/settings', {
    method: 'POST',
    body: { deliveryOpen },
  });
  return {
    ...res,
    supportedByWebsite: Boolean(res.ok && res.data?.settings && 'deliveryOpen' in res.data.settings),
  };
}

// ── Website Subscription Admin API Proxies ────────────────────────────────────

export const websiteSubscriptionsApi = {
  listRequests: () => websiteFetch('/api/admin/subscription-requests'),
  handleRequest: (payload: {
    requestId: string;
    action: 'approve' | 'reject';
    startDate?: string;
    endDate?: string;
    totalMeals?: number;
    mealType?: string;
    deliveryPreference?: string;
  }) => websiteFetch('/api/admin/subscription-requests', { method: 'PATCH', body: payload }),

  createOfflineSubscriber: (payload: Record<string, unknown>) =>
    websiteFetch('/api/admin/subscriptions/offline', { method: 'POST', body: payload }),

  updateSubscription: (id: string, updates: Record<string, unknown>) =>
    websiteFetch('/api/admin/subscriptions', { method: 'PATCH', body: { id, updates } }),

  setDailyMealSlotCount: (payload: {
    subscriptionId: string;
    userId?: string;
    date: string;
    mealType: 'breakfast' | 'lunch' | 'dinner';
    count: number;
    notes?: string;
    notifyCustomer?: boolean;
  }) =>
    websiteFetch('/api/admin/subscriptions/delivery', {
      method: 'POST',
      body: { action: 'set_slot_count', ...payload },
    }),

  logDelivery: (payload: Record<string, unknown>) =>
    websiteFetch('/api/admin/subscriptions/delivery', { method: 'POST', body: payload }),

  getDeliveryLogs: (subscriptionId: string) =>
    websiteFetch(`/api/admin/subscriptions/delivery?subscriptionId=${encodeURIComponent(subscriptionId)}`),

  recordMultiDaySkip: (payload: {
    subscriptionId: string;
    startDate?: string;
    days: number;
    mealType: 'lunch' | 'dinner' | 'all';
    reason?: string;
  }) => websiteFetch('/api/admin/subscriptions/skip', { method: 'POST', body: payload }),

  getDailyMeals: (date: string, mealType?: string, status?: string) => {
    const q = new URLSearchParams({ date });
    if (mealType) q.set('mealType', mealType);
    if (status) q.set('status', status);
    return websiteFetch(`/api/admin/meals?${q.toString()}`);
  },

  updateDailyMeal: (payload: {
    mealId: string;
    status: string;
    quantity?: number;
    notifyCustomer?: boolean;
  }) => websiteFetch('/api/admin/meals', { method: 'PATCH', body: payload }),

  getThaliSelections: (date: string) =>
    websiteFetch(`/api/thali-selection?admin=1&date=${encodeURIComponent(date)}`),

  pushDailyMenuEmail: (payload: {
    mealType: 'lunch' | 'dinner';
    audience?: string;
    date?: string;
  }) => websiteFetch('/api/admin/daily-menu-email', { method: 'POST', body: payload }),

  getSiteData: async () => {
    const { baseUrl } = getWebsiteHeaders();
    try {
      const res = await fetch(`${baseUrl}/api/admin`);
      const data = await res.json();
      return { ok: res.ok, status: res.status, data };
    } catch (e: any) {
      return { ok: false, status: 502, error: e?.message };
    }
  },

  savePlansToSiteData: async (subscriptionPlans: unknown[]) => {
    const current = await websiteSubscriptionsApi.getSiteData();
    if (!current.ok || !current.data) {
      return { ok: false, status: current.status, error: current.error || 'Could not fetch website siteData' };
    }
    const env = getEnv();
    const { baseUrl } = getWebsiteHeaders();
    try {
      const res = await fetch(`${baseUrl}/api/admin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save',
          username: env.WEBSITE_ADMIN_USER,
          password: env.WEBSITE_ADMIN_PASS,
          data: {
            ...current.data,
            subscriptionPlans,
          },
        }),
      });
      const json = (await res.json()) as any;
      return { ok: res.ok, status: res.status, data: json, error: json?.error };
    } catch (e: any) {
      return { ok: false, status: 502, error: e?.message };
    }
  },
};
