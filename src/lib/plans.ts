import type {
  BasePlanType,
  EmailTemplateKey,
  EmailTemplateOverride,
  SubscriptionPlan,
  TermsContentConfig,
} from './types';

export const MAX_MONTHLY_SPECIAL_MEAL_EDITS = 4;
export const DELIVERED_EDIT_LOCK_HOURS = 2;
export const DELIVERED_EDIT_LOCK_MS = DELIVERED_EDIT_LOCK_HOURS * 60 * 60 * 1000;

/**
 * Single source of truth for subscription plans across /subscription, /admin, and APIs.
 * Includes the Basic 12-Meal Plan (12 meals, 20 days validity, ₹1,080 = ₹90/meal).
 */
export const DEFAULT_SUBSCRIPTION_PLANS: SubscriptionPlan[] = [
  {
    id: 'plan-basic-12',
    name: 'Basic Plan (12 Meals)',
    price: 1080,
    duration: '20 Days (12 Meals)',
    totalMeals: 12,
    lunchMeals: 12,
    dinnerMeals: 0,
    breakfastMeals: 0,
    validityDays: 20,
    mealType: 'lunch',
    basePlan: 'basic',
    isMealBased: true,
    allowBreakfastAddon: false,
    recommended: false,
    isActive: true,
    savings: '₹90/meal',
    features: [
      '12 Fresh Homemade Meals (Lunch or Dinner choice)',
      '20 Days Extended Validity (no 12-day rush)',
      'Ideal starter / flexible 2-week tiffin pack',
      'Skip before cutoff (4 AM Lunch / 3 PM Dinner)',
      'Free Delivery within 4 KM of Sector 106',
    ],
  },
  {
    id: 'plan-lunch',
    name: 'Lunch Plan',
    price: 2099,
    duration: '56 Days (26 Meals)',
    totalMeals: 26,
    lunchMeals: 26,
    dinnerMeals: 0,
    breakfastMeals: 0,
    validityDays: 56,
    mealType: 'lunch',
    basePlan: 'lunch',
    isMealBased: true,
    allowBreakfastAddon: true,
    recommended: false,
    isActive: true,
    savings: '₹400',
    features: [
      '26 Fresh Homemade Lunches',
      '56 Days Extended Validity',
      'Skip before 4:00 AM IST',
      'Shift meals to dinner (up to 4 times/month)',
      'Free Delivery within 4 KM',
    ],
  },
  {
    id: 'plan-dinner',
    name: 'Dinner Plan',
    price: 2500,
    duration: '60 Days (30 Meals)',
    totalMeals: 30,
    lunchMeals: 0,
    dinnerMeals: 30,
    breakfastMeals: 0,
    validityDays: 60,
    mealType: 'dinner',
    basePlan: 'dinner',
    isMealBased: true,
    allowBreakfastAddon: true,
    recommended: false,
    isActive: true,
    savings: '₹500',
    features: [
      '30 Hot Homemade Dinners',
      'Full 60 Days Validity (valid across full 60 days)',
      'Skip before 3:00 PM IST',
      'Shift meals to lunch (up to 4 times/month)',
      'Free Delivery within 4 KM',
    ],
  },
  {
    id: 'plan-lunch-dinner',
    name: 'Lunch and Dinner Plan',
    price: 4399,
    duration: '60 Days (56 Meals)',
    totalMeals: 56,
    lunchMeals: 26,
    dinnerMeals: 30,
    breakfastMeals: 0,
    validityDays: 60,
    mealType: 'both',
    basePlan: 'lunch_and_dinner',
    isMealBased: true,
    allowBreakfastAddon: true,
    recommended: false,
    isActive: true,
    savings: '₹1,000',
    features: [
      '26 Lunches + 30 Dinners (56 Meals)',
      '60 Days Extended Validity',
      'Skip & shift lunch & dinner independently',
      'Priority On-Time Delivery',
      'Save over 20% on daily meal orders',
    ],
  },
  {
    id: 'plan-complete',
    name: 'Complete Plan',
    price: 5999,
    duration: '60 Days (82 Meals)',
    totalMeals: 82,
    lunchMeals: 26,
    dinnerMeals: 30,
    breakfastMeals: 26,
    validityDays: 60,
    mealType: 'both',
    basePlan: 'full',
    isMealBased: true,
    allowBreakfastAddon: false,
    recommended: true,
    isActive: true,
    savings: '₹1,800',
    features: [
      'All 3 Meals Included (Breakfast + Lunch + Dinner)',
      '26 Breakfasts + 26 Lunches + 30 Dinners (82 Meals)',
      'Breakfast Automatically Included',
      '60 Days Extended Validity',
      'Skip & shift individual meals independently',
      'VIP Priority Support & Delivery',
    ],
  },
];

export const CURRENT_PLANS_SCHEMA_VERSION = 2;

export function getCanonicalPlans(
  storedPlans?: SubscriptionPlan[] | null,
  plansSeedVersion?: number
): SubscriptionPlan[] {
  if (!Array.isArray(storedPlans) || storedPlans.length === 0) {
    return DEFAULT_SUBSCRIPTION_PLANS;
  }

  let plans = storedPlans;
  // Auto-upgrade legacy production siteData that predates the Basic 12-Meal Plan (v2)
  if ((plansSeedVersion ?? 0) < CURRENT_PLANS_SCHEMA_VERSION) {
    const hasBasic = plans.some(
      (p) => p?.id === 'plan-basic-12' || (p?.name || '').toLowerCase().includes('basic')
    );
    const basicPlan = DEFAULT_SUBSCRIPTION_PLANS.find((p) => p.id === 'plan-basic-12')!;
    plans = hasBasic ? plans : [basicPlan, ...plans];
  }

  return plans.filter((p) => p && p.isActive !== false);
}

export function formatSavingsBadge(savings?: string | number | null): string {
  const raw = String(savings ?? '').trim();
  if (!raw) return '';
  if (raw.includes('₹') || raw.includes('%')) return raw;
  if (/^(rs\.?|inr)\s*/i.test(raw)) {
    return '₹' + raw.replace(/^(rs\.?|inr)\s*/i, '');
  }
  if (/^\d/.test(raw)) return `₹${raw}`;
  return raw;
}

/**
 * Normalizes siteData returned by /api/admin so live Upstash Redis records saved before
 * v2 automatically include the Basic 12-Meal Plan, emailTemplates, and termsContent.
 */
export function normalizeLiveSiteData(siteData: any): any {
  if (!siteData || typeof siteData !== 'object') return siteData;

  let plans: any[] = Array.isArray(siteData.subscriptionPlans)
    ? [...siteData.subscriptionPlans]
    : [];

  if (plans.length === 0) {
    plans = [...DEFAULT_SUBSCRIPTION_PLANS];
  } else if ((siteData.plansSeedVersion ?? 0) < CURRENT_PLANS_SCHEMA_VERSION) {
    const hasBasic = plans.some(
      (p) => p?.id === 'plan-basic-12' || (p?.name || '').toLowerCase().includes('basic')
    );
    if (!hasBasic) {
      const basicPlan = DEFAULT_SUBSCRIPTION_PLANS.find((p) => p.id === 'plan-basic-12')!;
      plans.unshift(basicPlan);
    }
    // Backfill missing canonical metadata (validityDays, totalMeals, basePlan) onto legacy plans
    plans = plans.map((p) => {
      const def = DEFAULT_SUBSCRIPTION_PLANS.find(
        (d) => d.id === p.id || d.name.toLowerCase() === (p.name || '').toLowerCase()
      );
      const baseMerged = def
        ? { ...def, ...p, validityDays: p.validityDays ?? def.validityDays, totalMeals: p.totalMeals ?? def.totalMeals, basePlan: p.basePlan ?? def.basePlan, mealType: p.mealType ?? def.mealType }
        : { ...p };
      if (baseMerged.savings) {
        baseMerged.savings = formatSavingsBadge(baseMerged.savings);
      }
      return baseMerged;
    });
  } else {
    plans = plans.map((p) =>
      p?.savings ? { ...p, savings: formatSavingsBadge(p.savings) } : p
    );
  }

  return {
    ...siteData,
    subscriptionPlans: plans,
    emailTemplates: {
      ...DEFAULT_EMAIL_TEMPLATES,
      ...(siteData.emailTemplates || {}),
    },
    termsContent: {
      ...DEFAULT_TERMS_CONTENT,
      ...(siteData.termsContent || {}),
    },
  };
}

/**
 * Resolve exact meal entitlements and validityDays for any plan (default or admin-created custom).
 */
export function resolvePlanEntitlements(plan: Partial<SubscriptionPlan> & { name?: string; price?: number }) {
  const lowerName = (plan.name || '').toLowerCase();
  const isFull = plan.basePlan === 'full' || plan.id === 'plan-complete' || (lowerName.includes('complete') && Number(plan.price) === 5999);
  const isLunchAndDinner =
    !isFull &&
    (plan.basePlan === 'lunch_and_dinner' ||
      plan.basePlan === 'complete' ||
      plan.id === 'plan-lunch-dinner' ||
      lowerName.includes('lunch and dinner') ||
      plan.mealType === 'both');
  const isDinner = !isFull && !isLunchAndDinner && (plan.basePlan === 'dinner' || plan.mealType === 'dinner' || lowerName.includes('dinner'));
  const isBasic = plan.basePlan === 'basic' || plan.id === 'plan-basic-12' || (lowerName.includes('basic') && Number(plan.totalMeals) === 12);

  const totalMeals = Math.max(
    1,
    Number(
      plan.totalMeals ??
        (isFull ? 82 : isLunchAndDinner ? 56 : isDinner ? 30 : isBasic ? 12 : 26)
    )
  );
  const validityDays = Math.max(
    1,
    Number(
      plan.validityDays ??
        (isFull || isLunchAndDinner || isDinner ? 60 : isBasic ? 20 : 56)
    )
  );

  const breakfastMeals = isFull ? Number(plan.breakfastMeals ?? 26) : Number(plan.breakfastMeals ?? 0);
  const lunchMeals =
    plan.lunchMeals !== undefined
      ? Number(plan.lunchMeals)
      : isFull || isLunchAndDinner
        ? 26
        : isDinner
          ? 0
          : totalMeals;
  const dinnerMeals =
    plan.dinnerMeals !== undefined
      ? Number(plan.dinnerMeals)
      : isFull || isLunchAndDinner
        ? 30
        : isDinner
          ? totalMeals
          : 0;

  const basePlan: BasePlanType =
    plan.basePlan ||
    (isFull ? 'full' : isLunchAndDinner ? 'lunch_and_dinner' : isDinner ? 'dinner' : isBasic ? 'basic' : 'lunch');

  const mealType: 'lunch' | 'dinner' | 'both' =
    plan.mealType || (isFull || isLunchAndDinner ? 'both' : isDinner ? 'dinner' : 'lunch');

  return {
    totalMeals,
    validityDays,
    breakfastMeals,
    lunchMeals,
    dinnerMeals,
    basePlan,
    mealType,
  };
}

export const DEFAULT_EMAIL_TEMPLATES: Record<EmailTemplateKey, EmailTemplateOverride> = {
  order_confirmed: {
    subject: 'Order Confirmed! 🎉 — {{orderNumber}}',
    heading: 'Order Confirmed! 🎉',
    intro: 'Hi {{customerName}}, great news! Our kitchen has confirmed your order {{orderNumber}} and started preparing your meal with care.',
    pricingNote: 'Total Paid / Payable: ₹{{totalAmount}} (Delivery: ₹{{deliveryCharge}})',
    footerNote: 'Track your live status anytime on our website.',
  },
  order_delivered: {
    subject: 'Order Delivered! 🍱 — {{orderNumber}}',
    heading: 'Order Delivered! 🍱',
    intro: 'Hi {{customerName}}, your order {{orderNumber}} has been delivered! Enjoy your fresh homemade food.',
    pricingNote: 'Order Total: ₹{{totalAmount}}',
    footerNote: 'Thank you for ordering from Mummy Food Hub!',
  },
  subscription_activated: {
    subject: 'Your {{planName}} is Now Active! ❤️',
    heading: 'Subscription Activated! ❤️',
    intro: 'Hi {{customerName}}, welcome to your homemade meal family! Your {{planName}} ({{totalMeals}} meals, {{validityDays}} days validity) is now active.',
    pricingNote: 'Plan Amount: ₹{{planPrice}} • Valid from {{startDate}} to {{endDate}}',
    footerNote: 'Manage skips, multi-day leave & meal history from your dashboard anytime.',
  },
  daily_menu_broadcast: {
    subject: "Today's {{mealLabel}} Menu — Mummy Food Hub",
    heading: "Today's Homemade {{mealLabel}} Menu",
    intro: 'Hi {{customerName}}, here is today’s freshly cooked {{mealLabel}} menu! Select your preferred Sabjis for your Thali before cooking wraps up.',
    pricingNote: 'Daily Fresh Thali starting at ₹99 • Subscription members get priority delivery',
    footerNote: 'Homemade • Less Oil • Less Masala • Noida Sector 106',
  },
  custom_notice: {
    subject: 'Update from Mummy Food Hub 🍱',
    heading: 'Hello {{customerName}}!',
    intro: 'We have an important update regarding our tiffin plans & pricing at Mummy Food Hub.',
    pricingNote: 'Plans start from ₹1,080 (Basic 12 Meals • 20 Days Validity).',
    footerNote: 'Reply on WhatsApp +91 70656 65988 for quick help.',
  },
};

export const DEFAULT_TERMS_CONTENT: TermsContentConfig = {
  subscriptionsTerms:
    '• Meal Skip Cutoffs: Lunch skip requests must be placed before 4:00 AM IST, and Dinner skip requests before 3:00 PM IST.\n' +
    '• Multi-Day Leave: Customers can skip upcoming days in bulk (leave) directly from their Dashboard without losing meals.\n' +
    '• Full Plan Validity: Meals remain usable throughout the entire plan validity window (e.g., 20 days for Basic 12 Meals, 56 days for Lunch, 60 days for 30-Meal Dinner/Combo/Complete plans — no 30-day premature expiry). Unused meals expire once total validity ends.\n' +
    '• Meal Shifting & Extra Meals: Shifting between Lunch/Dinner or ordering extra meals on the same day is permitted up to 4 times per month (subject to remaining balance).\n' +
    '• Payment: Subscription amount is payable in advance via UPI, Bank Transfer, or Cash.',
  ordersDeliveryTerms:
    '• Service Radius: We serve Sectors within ~5–10 km of Sector 106, Noida with mandatory live GPS location verification.\n' +
    '• Delivery Charges: ₹10 / ₹20 / ₹30 per item based on distance & sector zone (Doorstep +₹10/item where applicable).\n' +
    '• Advance Order Benefit: Orders placed at least 12 hours in advance for a scheduled future slot receive 50% OFF delivery charges automatically.\n' +
    '• Minimum Order Value: ₹79 subtotal required for checkout.',
  skipAndShiftTerms:
    '• Skipped meals are NEVER deducted from your remaining meal balance during your active validity period.\n' +
    '• Once a delivery is marked Delivered in Admin, edits are allowed only for 2 hours to prevent accidental changes; afterward the record locks.',
  refundAndCancellationTerms:
    '• Single Orders: Cancellations are allowed up to 2 hours before the selected delivery slot.\n' +
    '• Subscriptions: If cancelled midway, consumed meals are calculated at standard per-meal pricing and eligible balance is settled within 5–7 working days.',
  generalTerms:
    'Welcome to Mummy Food Hub. By ordering or subscribing through our website or WhatsApp, you agree to our homemade kitchen schedules, delivery zones, and billing policies.',
};

export function renderTemplateVariables(template: string, vars: Record<string, string | number | undefined>): string {
  return String(template || '').replace(/\{\{(\w+)\}\}/g, (_, key) => {
    const val = vars[key];
    return val !== undefined && val !== null ? String(val) : '';
  });
}

/**
 * Checks whether a delivered timestamp is still inside the 2-hour edit window.
 */
export function isWithinDeliveredEditWindow(deliveredAt?: string | null, nowMs: number = Date.now()): {
  editable: boolean;
  minutesRemaining: number;
} {
  if (!deliveredAt) return { editable: true, minutesRemaining: 120 };
  const ts = new Date(deliveredAt).getTime();
  if (Number.isNaN(ts)) return { editable: true, minutesRemaining: 120 };
  const elapsed = nowMs - ts;
  if (elapsed <= DELIVERED_EDIT_LOCK_MS) {
    return {
      editable: true,
      minutesRemaining: Math.max(1, Math.ceil((DELIVERED_EDIT_LOCK_MS - elapsed) / 60000)),
    };
  }
  return { editable: false, minutesRemaining: 0 };
}
