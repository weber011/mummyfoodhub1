export type AdminOrderStatus =
  | 'NEW'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'PREPARING'
  | 'READY'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED';

export type OrderType = 'regular' | 'subscription';

export interface OrderItem {
  id: string;
  externalItemId?: string | null;
  title: string;
  quantity: number;
  extras?: unknown;
}

export interface OrderStatusEvent {
  id: string;
  fromStatus?: AdminOrderStatus | null;
  toStatus: AdminOrderStatus;
  websiteStatus?: string | null;
  actorName: string;
  note?: string | null;
  syncedToWebsite: boolean;
  createdAt: string;
}

export interface Order {
  id: string;
  externalOrderId: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  deliveryAddress: string;
  sector: string;
  locality?: string | null;
  landmark?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  distanceKm?: number | null;
  directionFromKitchen: string;
  locationVerified: boolean;
  specialInstructions?: string | null;
  preferredDeliveryTime: string;
  deliverySlot?: string | null;
  orderType: OrderType;
  subscriptionRef?: string | null;
  status: AdminOrderStatus;
  websiteStatus: string;
  paymentMethod: string;
  paymentStatus: string;
  utr?: string | null;
  acknowledgedAt?: string | null;
  deliveredAt?: string | null;
  rejectedAt?: string | null;
  orderCreatedAt: string;
  createdAt: string;
  updatedAt: string;
  items: OrderItem[];
  statusHistory?: OrderStatusEvent[];
}

export interface SubscriptionPlan {
  id: string;
  externalPlanId: string;
  name: string;
  price: number;
  durationLabel: string;
  basePlan?: string | null;
  mealType?: string | null;
  totalMeals: number;
  lunchMeals: number;
  dinnerMeals: number;
  breakfastMeals: number;
  validityDays: number;
  isActive: boolean;
  rawPayload?: Record<string, any>;
}

export interface Subscription {
  id: string;
  externalSubId: string;
  externalUserId: string;
  planId: string;
  planName: string;
  planPrice?: number | null;
  basePlan?: string | null;
  mealType?: string | null;
  status: 'pending' | 'active' | 'paused' | 'expired' | 'cancelled';
  startDate: string;
  endDate: string;
  renewalDate?: string | null;
  validityDays?: number | null;
  totalMeals: number;
  usedMeals: number;
  skippedMeals: number;
  transferredMeals: number;
  expiredMeals: number;
  remainingMeals: number;
  daysRemaining: number;
  lunchTotalMeals: number;
  lunchUsedMeals: number;
  dinnerTotalMeals: number;
  dinnerUsedMeals: number;
  breakfastTotalMeals: number;
  breakfastUsedMeals: number;
  customerName?: string | null;
  customerPhone?: string | null;
  customerEmail?: string | null;
  address?: string | null;
  sector?: string | null;
  landmark?: string | null;
  deliveryType?: string | null;
  deliveryTime?: string | null;
  deliveryPreference?: string | null;
  deliveryInstructions?: string | null;
  dailyDeliveryMap?: Record<string, { breakfast?: number; lunch?: number; dinner?: number }> | null;
  dailyDeliveryTimestamps?: Record<string, { breakfast?: string; lunch?: string; dinner?: string }> | null;
  monthlySpecialEdits?: Record<string, number> | null;
  paymentStatus?: string | null;
  paymentMethod?: string | null;
  isOffline: boolean;
  hasBreakfastAddon?: boolean;
  isExpiredByValidity?: boolean;
  separateAddresses?: boolean;
  breakfastDelivery?: { address?: string; sector?: string; deliveryType?: string } | null;
  lunchDelivery?: { address?: string; sector?: string; deliveryType?: string } | null;
  dinnerDelivery?: { address?: string; sector?: string; deliveryType?: string } | null;
}

export interface SubscriberCalendarDay {
  date: string;
  dayNumber: number;
  withinValidity: boolean;
  isToday: boolean;
  isFuture: boolean;
  slots: { breakfast: number; lunch: number; dinner: number };
  skippedSlots: string[];
  timestamps: { breakfast?: string; lunch?: string; dinner?: string };
  logs: Array<{ mealType: string; status: string; quantity: number; notes?: string }>;
}

export interface SubscriberCalendarResponse {
  year: number;
  month: number;
  firstDayOfWeek: number;
  todayIst: string;
  subscription: {
    externalSubId: string;
    customerName?: string | null;
    planName: string;
    basePlan?: string | null;
    mealType?: string | null;
    status: string;
    isExpiredByValidity: boolean;
    startDate: string;
    endDate: string;
    validityDays?: number | null;
    totalMeals: number;
    usedMeals: number;
    skippedMeals: number;
    remainingMeals: number;
    monthlySpecialEdits?: Record<string, number>;
  };
  days: SubscriberCalendarDay[];
}

export interface SubscriptionRequest {
  id: string;
  externalReqId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  planId: string;
  planName: string;
  planPrice?: number | null;
  status: string;
  address: string;
  sector: string;
  mealType?: string | null;
  deliveryTime?: string | null;
  utr?: string | null;
  notes?: string | null;
  createdAt: string;
}

export interface DailySubscriptionOrder {
  id: string;
  externalMealId: string;
  externalSubId: string;
  externalUserId: string;
  scheduledDate: string;
  mealType: 'lunch' | 'dinner' | 'breakfast';
  status: string;
  menu?: string | null;
  quantity: number;
  customerName?: string | null;
  customerPhone?: string | null;
  deliveryAddress?: string | null;
  sector?: string | null;
  deliveryPreference?: string | null;
  deliveryTime?: string | null;
  specialInstructions?: string | null;
  thaliCustomization?: {
    selectedSabjis?: string[];
    breadOrRice?: string;
    extras?: string[];
    notes?: string;
  } | null;
  subscription?: {
    planName?: string;
    dailyDeliveryMap?: Record<string, { breakfast?: number; lunch?: number; dinner?: number }>;
    monthlySpecialEdits?: Record<string, number>;
    totalMeals?: number;
    usedMeals?: number;
    skippedMeals?: number;
  } | null;
}

export interface ThaliSelection {
  id: string;
  date: string;
  mealType: 'lunch' | 'dinner';
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  thaliTitle: string;
  selectedSabjis: string[];
  breadOrRice?: string;
  extras?: string[];
  notes?: string;
  createdAt: string;
}

export interface BusinessSettings {
  deliveryOpen: boolean;
  deliverySyncedToWebsite: boolean;
  repeatAlertIntervalSec: number;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  kitchenLat: number;
  kitchenLng: number;
  kitchenLabel: string;
}

export interface ReportsSummary {
  range: {
    preset: string;
    startDateIst: string;
    endDateIst: string;
  };
  counts: {
    totalOrders: number;
    pendingOrders: number;
    acceptedOrders: number;
    completedOrders: number;
    rejectedOrders: number;
    subscriptionOrders: number;
    regularOrders: number;
  };
  kitchen: {
    lat: number;
    lng: number;
    label: string;
  };
  sectorBreakdown: Array<{ sector: string; count: number; avgDistanceKm: number | null }>;
  localityBreakdown: Array<{ locality: string; sector: string; count: number }>;
  directionBreakdown: Array<{ direction: string; count: number }>;
}

export type MainTab = 'home' | 'orders' | 'subscriptions' | 'reports' | 'settings';
export type OrdersFilter = 'new' | 'active' | 'completed';
export type ReportPreset = 'today' | 'yesterday' | 'week' | 'month' | 'year' | 'custom';

export const STATUS_META: Record<
  AdminOrderStatus,
  { label: string; shortLabel: string; bg: string; text: string; border: string }
> = {
  NEW: {
    label: 'New Order • Action Needed',
    shortLabel: 'NEW ORDER',
    bg: '#FEF3C7',
    text: '#92400E',
    border: '#F59E0B',
  },
  ACCEPTED: {
    label: 'Accepted',
    shortLabel: 'ACCEPTED',
    bg: '#EFF6FF',
    text: '#1D4ED8',
    border: '#93C5FD',
  },
  PREPARING: {
    label: 'Preparing in Kitchen',
    shortLabel: 'PREPARING',
    bg: '#FFF0EA',
    text: '#B83B17',
    border: '#FDBA74',
  },
  READY: {
    label: 'Ready for Delivery',
    shortLabel: 'READY',
    bg: '#F3E8FF',
    text: '#6D28D9',
    border: '#C4B5FD',
  },
  OUT_FOR_DELIVERY: {
    label: 'Out for Delivery',
    shortLabel: 'OUT FOR DELIVERY',
    bg: '#E0F2FE',
    text: '#0369A1',
    border: '#7DD3FC',
  },
  DELIVERED: {
    label: 'Delivered',
    shortLabel: 'DELIVERED',
    bg: '#EAF5EA',
    text: '#2F6F31',
    border: '#86EFAC',
  },
  REJECTED: {
    label: 'Rejected / Cancelled',
    shortLabel: 'REJECTED',
    bg: '#FEF2F2',
    text: '#DC2626',
    border: '#FCA5A5',
  },
};
