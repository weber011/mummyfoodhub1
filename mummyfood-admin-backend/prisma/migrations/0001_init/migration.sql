-- MummyFood Hub Phase 2 PostgreSQL Schema (Migration 0001_init)
-- Optimized for 1,000+ concurrent subscribers and high-volume permanent order history.

CREATE TYPE "AdminOrderStatus" AS ENUM (
  'NEW',
  'ACCEPTED',
  'REJECTED',
  'PREPARING',
  'READY',
  'OUT_FOR_DELIVERY',
  'DELIVERED'
);

CREATE TYPE "OrderType" AS ENUM ('regular', 'subscription');

CREATE TYPE "SubscriptionStatus" AS ENUM (
  'pending',
  'active',
  'paused',
  'expired',
  'cancelled'
);

CREATE TABLE "admins" (
  "id" TEXT NOT NULL,
  "username" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "displayName" TEXT NOT NULL DEFAULT 'MummyFood Owner',
  "failedAttempts" INTEGER NOT NULL DEFAULT 0,
  "lockedUntil" TIMESTAMP(3),
  "lastLoginAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "admins_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "admins_username_key" ON "admins"("username");

CREATE TABLE "admin_sessions" (
  "id" TEXT NOT NULL,
  "adminId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "deviceInfo" TEXT,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "admin_sessions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "admin_sessions_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "admins"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "admin_sessions_tokenHash_key" ON "admin_sessions"("tokenHash");
CREATE INDEX "admin_sessions_adminId_revokedAt_idx" ON "admin_sessions"("adminId", "revokedAt");
CREATE INDEX "admin_sessions_expiresAt_idx" ON "admin_sessions"("expiresAt");

CREATE TABLE "customers" (
  "id" TEXT NOT NULL,
  "externalUserId" TEXT,
  "name" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "email" TEXT,
  "address" TEXT,
  "sector" TEXT,
  "locality" TEXT,
  "latitude" DOUBLE PRECISION,
  "longitude" DOUBLE PRECISION,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "customers_externalUserId_key" ON "customers"("externalUserId");
CREATE INDEX "customers_phone_idx" ON "customers"("phone");
CREATE INDEX "customers_email_idx" ON "customers"("email");
CREATE INDEX "customers_sector_idx" ON "customers"("sector");

CREATE TABLE "orders" (
  "id" TEXT NOT NULL,
  "externalOrderId" TEXT NOT NULL,
  "orderNumber" TEXT NOT NULL,
  "customerId" TEXT,
  "customerName" TEXT NOT NULL,
  "customerPhone" TEXT NOT NULL,
  "customerEmail" TEXT,
  "deliveryAddress" TEXT NOT NULL,
  "sector" TEXT NOT NULL DEFAULT 'Unknown',
  "locality" TEXT,
  "landmark" TEXT,
  "latitude" DOUBLE PRECISION,
  "longitude" DOUBLE PRECISION,
  "distanceKm" DOUBLE PRECISION,
  "directionFromKitchen" TEXT NOT NULL DEFAULT 'Unverified',
  "locationVerified" BOOLEAN NOT NULL DEFAULT false,
  "specialInstructions" TEXT,
  "preferredDeliveryTime" TEXT NOT NULL DEFAULT '',
  "deliverySlot" TEXT,
  "orderType" "OrderType" NOT NULL DEFAULT 'regular',
  "subscriptionRef" TEXT,
  "status" "AdminOrderStatus" NOT NULL DEFAULT 'NEW',
  "websiteStatus" TEXT NOT NULL DEFAULT 'pending',
  "paymentMethod" TEXT NOT NULL DEFAULT '',
  "paymentStatus" TEXT NOT NULL DEFAULT 'pending',
  "utr" TEXT,
  "rawPayload" JSONB NOT NULL,
  "acknowledgedAt" TIMESTAMP(3),
  "deliveredAt" TIMESTAMP(3),
  "rejectedAt" TIMESTAMP(3),
  "orderCreatedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "orders_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "orders_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "orders_externalOrderId_key" ON "orders"("externalOrderId");
CREATE UNIQUE INDEX "orders_orderNumber_key" ON "orders"("orderNumber");
CREATE INDEX "orders_status_orderCreatedAt_idx" ON "orders"("status", "orderCreatedAt" DESC);
CREATE INDEX "orders_orderCreatedAt_idx" ON "orders"("orderCreatedAt" DESC);
CREATE INDEX "orders_sector_idx" ON "orders"("sector");
CREATE INDEX "orders_directionFromKitchen_idx" ON "orders"("directionFromKitchen");
CREATE INDEX "orders_customerPhone_idx" ON "orders"("customerPhone");
CREATE INDEX "orders_orderType_idx" ON "orders"("orderType");

CREATE TABLE "order_items" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "externalItemId" TEXT,
  "title" TEXT NOT NULL,
  "quantity" INTEGER NOT NULL,
  "extras" JSONB,
  CONSTRAINT "order_items_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "order_items_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "order_items_orderId_idx" ON "order_items"("orderId");

CREATE TABLE "subscription_plans" (
  "id" TEXT NOT NULL,
  "externalPlanId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "price" DOUBLE PRECISION NOT NULL,
  "durationLabel" TEXT NOT NULL,
  "basePlan" TEXT,
  "mealType" TEXT,
  "totalMeals" INTEGER NOT NULL DEFAULT 0,
  "lunchMeals" INTEGER NOT NULL DEFAULT 0,
  "dinnerMeals" INTEGER NOT NULL DEFAULT 0,
  "breakfastMeals" INTEGER NOT NULL DEFAULT 0,
  "validityDays" INTEGER NOT NULL DEFAULT 30,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "rawPayload" JSONB NOT NULL,
  "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "subscription_plans_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "subscription_plans_externalPlanId_key" ON "subscription_plans"("externalPlanId");

CREATE TABLE "subscriptions" (
  "id" TEXT NOT NULL,
  "externalSubId" TEXT NOT NULL,
  "customerId" TEXT,
  "externalUserId" TEXT NOT NULL,
  "planId" TEXT NOT NULL,
  "planName" TEXT NOT NULL,
  "planPrice" DOUBLE PRECISION,
  "basePlan" TEXT,
  "mealType" TEXT,
  "status" "SubscriptionStatus" NOT NULL DEFAULT 'active',
  "startDate" TEXT NOT NULL,
  "endDate" TEXT NOT NULL,
  "renewalDate" TEXT,
  "validityDays" INTEGER,
  "totalMeals" INTEGER NOT NULL DEFAULT 0,
  "usedMeals" INTEGER NOT NULL DEFAULT 0,
  "skippedMeals" INTEGER NOT NULL DEFAULT 0,
  "transferredMeals" INTEGER NOT NULL DEFAULT 0,
  "expiredMeals" INTEGER NOT NULL DEFAULT 0,
  "lunchTotalMeals" INTEGER NOT NULL DEFAULT 0,
  "lunchUsedMeals" INTEGER NOT NULL DEFAULT 0,
  "dinnerTotalMeals" INTEGER NOT NULL DEFAULT 0,
  "dinnerUsedMeals" INTEGER NOT NULL DEFAULT 0,
  "breakfastTotalMeals" INTEGER NOT NULL DEFAULT 0,
  "breakfastUsedMeals" INTEGER NOT NULL DEFAULT 0,
  "customerName" TEXT,
  "customerPhone" TEXT,
  "customerEmail" TEXT,
  "address" TEXT,
  "sector" TEXT,
  "landmark" TEXT,
  "deliveryType" TEXT,
  "deliveryTime" TEXT,
  "deliveryPreference" TEXT,
  "deliveryInstructions" TEXT,
  "separateAddresses" BOOLEAN NOT NULL DEFAULT false,
  "breakfastDelivery" JSONB,
  "lunchDelivery" JSONB,
  "dinnerDelivery" JSONB,
  "dailyDeliveryMap" JSONB,
  "dailyDeliveryTimestamps" JSONB,
  "monthlySpecialEdits" JSONB,
  "paymentStatus" TEXT,
  "paymentMethod" TEXT,
  "isOffline" BOOLEAN NOT NULL DEFAULT false,
  "rawPayload" JSONB NOT NULL,
  "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "subscriptions_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "subscriptions_externalSubId_key" ON "subscriptions"("externalSubId");
CREATE INDEX "subscriptions_status_endDate_idx" ON "subscriptions"("status", "endDate");
CREATE INDEX "subscriptions_customerPhone_idx" ON "subscriptions"("customerPhone");
CREATE INDEX "subscriptions_externalUserId_idx" ON "subscriptions"("externalUserId");

CREATE TABLE "subscription_requests" (
  "id" TEXT NOT NULL,
  "externalReqId" TEXT NOT NULL,
  "externalUserId" TEXT NOT NULL,
  "customerName" TEXT NOT NULL,
  "customerEmail" TEXT NOT NULL,
  "customerPhone" TEXT NOT NULL,
  "planId" TEXT NOT NULL,
  "planName" TEXT NOT NULL,
  "planPrice" DOUBLE PRECISION,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "address" TEXT NOT NULL,
  "sector" TEXT NOT NULL,
  "mealType" TEXT,
  "deliveryTime" TEXT,
  "utr" TEXT,
  "notes" TEXT,
  "rawPayload" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "subscription_requests_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "subscription_requests_externalReqId_key" ON "subscription_requests"("externalReqId");
CREATE INDEX "subscription_requests_status_createdAt_idx" ON "subscription_requests"("status", "createdAt" DESC);

CREATE TABLE "subscription_orders" (
  "id" TEXT NOT NULL,
  "externalMealId" TEXT NOT NULL,
  "subscriptionId" TEXT,
  "externalSubId" TEXT NOT NULL,
  "externalUserId" TEXT NOT NULL,
  "scheduledDate" TEXT NOT NULL,
  "mealType" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'scheduled',
  "menu" TEXT,
  "quantity" INTEGER NOT NULL DEFAULT 1,
  "customerName" TEXT,
  "customerPhone" TEXT,
  "deliveryAddress" TEXT,
  "sector" TEXT,
  "deliveryPreference" TEXT,
  "deliveryTime" TEXT,
  "specialInstructions" TEXT,
  "thaliCustomization" JSONB,
  "fulfilledAt" TIMESTAMP(3),
  "rawPayload" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "subscription_orders_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "subscription_orders_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "subscriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "subscription_orders_externalMealId_key" ON "subscription_orders"("externalMealId");
CREATE INDEX "subscription_orders_scheduledDate_mealType_idx" ON "subscription_orders"("scheduledDate", "mealType");
CREATE INDEX "subscription_orders_externalSubId_scheduledDate_idx" ON "subscription_orders"("externalSubId", "scheduledDate");
CREATE INDEX "subscription_orders_status_idx" ON "subscription_orders"("status");

CREATE TABLE "order_status_history" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "fromStatus" "AdminOrderStatus",
  "toStatus" "AdminOrderStatus" NOT NULL,
  "websiteStatus" TEXT,
  "actorAdminId" TEXT,
  "actorName" TEXT NOT NULL,
  "note" TEXT,
  "syncedToWebsite" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "order_status_history_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "order_status_history_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "order_status_history_orderId_createdAt_idx" ON "order_status_history"("orderId", "createdAt");

CREATE TABLE "notifications" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "type" TEXT NOT NULL DEFAULT 'NEW_ORDER',
  "channel" TEXT NOT NULL DEFAULT 'MUMMYFOOD_NEW_ORDERS',
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "attemptCount" INTEGER NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'queued',
  "errorMessage" TEXT,
  "sentAt" TIMESTAMP(3),
  "acknowledgedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notifications_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "notifications_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "notifications_orderId_status_idx" ON "notifications"("orderId", "status");

CREATE TABLE "device_tokens" (
  "id" TEXT NOT NULL,
  "adminId" TEXT NOT NULL,
  "fcmToken" TEXT NOT NULL,
  "platform" TEXT NOT NULL DEFAULT 'android',
  "deviceName" TEXT,
  "appVersion" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "device_tokens_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "device_tokens_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "admins"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "device_tokens_fcmToken_key" ON "device_tokens"("fcmToken");
CREATE INDEX "device_tokens_adminId_isActive_idx" ON "device_tokens"("adminId", "isActive");

CREATE TABLE "sync_logs" (
  "id" TEXT NOT NULL,
  "workerName" TEXT NOT NULL,
  "entityType" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "itemsScanned" INTEGER NOT NULL DEFAULT 0,
  "itemsSynced" INTEGER NOT NULL DEFAULT 0,
  "checkpoint" TEXT,
  "durationMs" INTEGER NOT NULL DEFAULT 0,
  "errorMessage" TEXT,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sync_logs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "sync_logs_workerName_entityType_startedAt_idx" ON "sync_logs"("workerName", "entityType", "startedAt" DESC);

CREATE TABLE "business_settings" (
  "id" TEXT NOT NULL,
  "key" TEXT NOT NULL DEFAULT 'default',
  "deliveryOpen" BOOLEAN NOT NULL DEFAULT true,
  "deliverySyncedToWebsite" BOOLEAN NOT NULL DEFAULT false,
  "repeatAlertIntervalSec" INTEGER NOT NULL DEFAULT 8,
  "soundEnabled" BOOLEAN NOT NULL DEFAULT true,
  "vibrationEnabled" BOOLEAN NOT NULL DEFAULT true,
  "kitchenLat" DOUBLE PRECISION NOT NULL DEFAULT 28.5357,
  "kitchenLng" DOUBLE PRECISION NOT NULL DEFAULT 77.3926,
  "kitchenLabel" TEXT NOT NULL DEFAULT 'Sector 106, Noida, UP',
  "updatedBy" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "business_settings_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "business_settings_key_key" ON "business_settings"("key");

CREATE TABLE "audit_logs" (
  "id" TEXT NOT NULL,
  "adminId" TEXT,
  "adminUsername" TEXT,
  "action" TEXT NOT NULL,
  "targetType" TEXT,
  "targetId" TEXT,
  "details" JSONB,
  "ipAddress" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "audit_logs_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "admins"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "audit_logs_action_createdAt_idx" ON "audit_logs"("action", "createdAt" DESC);
