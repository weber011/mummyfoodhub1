import { AdminOrderStatus, OrderType, Prisma } from '@prisma/client';
import { prisma } from '../db/prisma';
import { analyzeCustomerGeo, DEFAULT_KITCHEN_ORIGIN, normalizeNoidaSector } from '../utils/geo';
import { mapWebsiteStatusToAdmin } from './websiteClient';

export interface WebsiteOrderPayload {
  id: string;
  orderNumber: string;
  userId?: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  items?: Array<{
    id?: string;
    title?: string;
    price?: number;
    quantity?: number;
    extras?: unknown;
  }>;
  status?: string;
  sector?: string;
  address?: string;
  landmark?: string;
  deliveryType?: string;
  deliveryTime?: string;
  scheduledDate?: string;
  scheduledSlot?: string;
  paymentMethod?: string;
  notes?: string;
  utr?: string;
  subscriptionId?: string;
  subscriptionRef?: string;
  orderType?: string;
  location?: {
    lat?: number;
    lng?: number;
    distanceKm?: number;
    mapsUrl?: string;
  };
  createdAt?: string;
  updatedAt?: string;
  approvedAt?: string;
  deliveredAt?: string;
  cancelledAt?: string;
}

export function formatItemsSummary(items: WebsiteOrderPayload['items']): string {
  if (!Array.isArray(items) || items.length === 0) return 'Order items';
  return items
    .map((it) => `${Math.max(1, Number(it.quantity) || 1)} x ${it.title || 'Item'}`)
    .join(', ');
}

export async function upsertNormalizedWebsiteOrder(raw: WebsiteOrderPayload): Promise<{
  created: boolean;
  transitionedOutOfNew: boolean;
  order: {
    id: string;
    externalOrderId: string;
    orderNumber: string;
    status: AdminOrderStatus;
    customerName: string;
    preferredDeliveryTime: string;
    specialInstructions: string | null;
    itemsSummary: string;
  };
}> {
  if (!raw || !raw.id || !raw.orderNumber) {
    throw new Error('Malformed website order payload: missing id or orderNumber.');
  }

  const businessSettings = await prisma.businessSetting.findUnique({ where: { key: 'default' } });
  const kitchen = businessSettings
    ? {
        lat: businessSettings.kitchenLat,
        lng: businessSettings.kitchenLng,
        label: businessSettings.kitchenLabel,
      }
    : DEFAULT_KITCHEN_ORIGIN;

  const { sector, locality } = normalizeNoidaSector(raw.sector, raw.address);
  const geo = analyzeCustomerGeo(
    raw.location?.lat,
    raw.location?.lng,
    raw.location?.distanceKm,
    kitchen
  );

  const normalizedWebsiteStatus = (raw.status === 'placed' ? 'pending' : raw.status || 'pending').toLowerCase();
  const orderCreatedAt = raw.createdAt ? new Date(raw.createdAt) : new Date();
  const isSubscriptionOrder =
    raw.orderType === 'subscription' || Boolean(raw.subscriptionId || raw.subscriptionRef);
  const orderType: OrderType = isSubscriptionOrder ? 'subscription' : 'regular';
  const items = Array.isArray(raw.items) ? raw.items : [];
  const itemsSummary = formatItemsSummary(items);

  const result = await prisma.$transaction(async (tx) => {
    let customerId: string | null = null;
    const extUserId = raw.userId?.trim();

    if (extUserId) {
      const cust = await tx.customer.upsert({
        where: { externalUserId: extUserId },
        create: {
          externalUserId: extUserId,
          name: (raw.customerName || 'Customer').trim(),
          phone: (raw.customerPhone || '').trim(),
          email: raw.customerEmail?.trim().toLowerCase() || null,
          address: raw.address?.trim() || null,
          sector,
          locality,
          latitude: geo.latitude,
          longitude: geo.longitude,
        },
        update: {
          name: (raw.customerName || 'Customer').trim(),
          phone: (raw.customerPhone || '').trim(),
          ...(raw.customerEmail ? { email: raw.customerEmail.trim().toLowerCase() } : {}),
          ...(raw.address ? { address: raw.address.trim() } : {}),
          sector,
          ...(locality ? { locality } : {}),
          ...(geo.locationVerified ? { latitude: geo.latitude, longitude: geo.longitude } : {}),
        },
      });
      customerId = cust.id;
    }

    const existing = await tx.order.findUnique({
      where: { externalOrderId: raw.id },
      select: { id: true, status: true, websiteStatus: true, acknowledgedAt: true },
    });

    if (!existing) {
      const initialAdminStatus = mapWebsiteStatusToAdmin(normalizedWebsiteStatus);
      const created = await tx.order.create({
        data: {
          externalOrderId: raw.id,
          orderNumber: raw.orderNumber,
          customerId,
          customerName: (raw.customerName || 'Customer').trim(),
          customerPhone: (raw.customerPhone || '').trim(),
          customerEmail: raw.customerEmail?.trim().toLowerCase() || null,
          deliveryAddress: (raw.address || '').trim(),
          sector,
          locality,
          landmark: raw.landmark?.trim() || null,
          latitude: geo.latitude,
          longitude: geo.longitude,
          distanceKm: geo.distanceKm,
          directionFromKitchen: geo.directionFromKitchen,
          locationVerified: geo.locationVerified,
          specialInstructions: raw.notes?.trim() || null,
          preferredDeliveryTime: raw.deliveryTime || raw.scheduledSlot || '',
          deliverySlot: raw.scheduledSlot || null,
          orderType,
          subscriptionRef: raw.subscriptionRef || raw.subscriptionId || null,
          status: initialAdminStatus,
          websiteStatus: normalizedWebsiteStatus,
          paymentMethod: raw.paymentMethod || '',
          paymentStatus: raw.utr ? 'utr_submitted' : raw.paymentMethod?.toLowerCase().includes('cod') ? 'pending_cod' : 'recorded',
          utr: raw.utr || null,
          rawPayload: raw as unknown as Prisma.InputJsonValue,
          acknowledgedAt:
            initialAdminStatus !== 'NEW'
              ? raw.approvedAt
                ? new Date(raw.approvedAt)
                : new Date()
              : null,
          deliveredAt: raw.deliveredAt ? new Date(raw.deliveredAt) : null,
          rejectedAt: raw.cancelledAt ? new Date(raw.cancelledAt) : null,
          orderCreatedAt,
          items: {
            create: items.map((it) => ({
              externalItemId: it.id || null,
              title: String(it.title || 'Item'),
              quantity: Math.max(1, Number(it.quantity) || 1),
              extras: it.extras ? (it.extras as Prisma.InputJsonValue) : Prisma.JsonNull,
            })),
          },
          statusHistory: {
            create: {
              fromStatus: null,
              toStatus: initialAdminStatus,
              websiteStatus: normalizedWebsiteStatus,
              actorName: 'Redis Sync Worker',
              note: 'Synced from MummyFood Hub website order store',
              syncedToWebsite: true,
            },
          },
        },
      });

      return {
        created: true,
        transitionedOutOfNew: false,
        order: {
          id: created.id,
          externalOrderId: created.externalOrderId,
          orderNumber: created.orderNumber,
          status: created.status,
          customerName: created.customerName,
          preferredDeliveryTime: created.preferredDeliveryTime,
          specialInstructions: created.specialInstructions,
          itemsSummary,
        },
      };
    }

    // Existing order: check if website admin updated status or details
    const nextAdminStatus = mapWebsiteStatusToAdmin(normalizedWebsiteStatus, existing.status);
    const statusChanged = nextAdminStatus !== existing.status || normalizedWebsiteStatus !== existing.websiteStatus;
    const transitionedOutOfNew = existing.status === 'NEW' && nextAdminStatus !== 'NEW';

    const updated = await tx.order.update({
      where: { id: existing.id },
      data: {
        customerId,
        customerName: (raw.customerName || 'Customer').trim(),
        customerPhone: (raw.customerPhone || '').trim(),
        customerEmail: raw.customerEmail?.trim().toLowerCase() || null,
        deliveryAddress: (raw.address || '').trim(),
        sector,
        locality,
        landmark: raw.landmark?.trim() || null,
        specialInstructions: raw.notes?.trim() || null,
        status: nextAdminStatus,
        websiteStatus: normalizedWebsiteStatus,
        rawPayload: raw as unknown as Prisma.InputJsonValue,
        ...(transitionedOutOfNew && !existing.acknowledgedAt ? { acknowledgedAt: new Date() } : {}),
        ...(nextAdminStatus === 'DELIVERED' && raw.deliveredAt ? { deliveredAt: new Date(raw.deliveredAt) } : {}),
        ...(nextAdminStatus === 'REJECTED' && raw.cancelledAt ? { rejectedAt: new Date(raw.cancelledAt) } : {}),
      },
    });

    if (statusChanged) {
      await tx.orderStatusHistory.create({
        data: {
          orderId: updated.id,
          fromStatus: existing.status,
          toStatus: nextAdminStatus,
          websiteStatus: normalizedWebsiteStatus,
          actorName: 'Website Admin Sync',
          note: `Synchronized website status (${normalizedWebsiteStatus})`,
          syncedToWebsite: true,
        },
      });
    }

    return {
      created: false,
      transitionedOutOfNew,
      order: {
        id: updated.id,
        externalOrderId: updated.externalOrderId,
        orderNumber: updated.orderNumber,
        status: updated.status,
        customerName: updated.customerName,
        preferredDeliveryTime: updated.preferredDeliveryTime,
        specialInstructions: updated.specialInstructions,
        itemsSummary,
      },
    };
  });

  return result;
}
