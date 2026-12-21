import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/session';
import { createOrder, getOrdersByUser, getMinOrderValue } from '@/lib/orders';
import { updateUser, getUserById } from '@/lib/auth';
import { sendOrderPlacedEmail, sendOwnerNewOrderEmail } from '@/lib/email';
import { getActiveSubscription } from '@/lib/subscriptions';
import { createNotification } from '@/lib/notifications';
import { redisGet, redisSet } from '@/lib/redis';
import { randomUUID } from 'crypto';
import { validateScheduledOrderDelivery, isAdvanceHalfDeliveryEligible } from '@/lib/delivery-timing';
import { buildGoogleMapsUrl, getDistanceKm, getDeliveryChargeByDistance, KITCHEN_ORIGIN, MAX_DELIVERY_RADIUS_KM, SECTOR_CHARGES } from '@/lib/delivery-locations';
import { sendOwnerWhatsAppOrderNotification } from '@/lib/whatsapp';
import type { OrderItem, SavedAddress } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const orders = await getOrdersByUser(session.userId);
  return NextResponse.json({ orders }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { items, subtotal, deliveryCharge, discount, couponCode, totalAmount,
      customerName, customerPhone, sector, address, landmark, deliveryType, deliveryTime,
      scheduledDate, scheduledSlot, paymentMethod, notes, customFields, utr, idempotencyKey, location } = body;

    // Mandatory live GPS location verification
    const lat = Number(location?.lat);
    const lng = Number(location?.lng);
    if (!location || !Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
      return NextResponse.json(
        { error: 'Location permission is mandatory to place an order. Please allow location access and try again.' },
        { status: 400 }
      );
    }

    const distanceKm = getDistanceKm(KITCHEN_ORIGIN.lat, KITCHEN_ORIGIN.lng, lat, lng);
    if (distanceKm > MAX_DELIVERY_RADIUS_KM) {
      return NextResponse.json(
        { error: `Sorry, your current location is ${distanceKm} km away (outside our ${MAX_DELIVERY_RADIUS_KM} km delivery radius).` },
        { status: 400 }
      );
    }
    const verifiedLocation = {
      lat,
      lng,
      distanceKm,
      mapsUrl: buildGoogleMapsUrl(lat, lng),
    };

    // Idempotency check
    if (idempotencyKey) {
      const isDuplicate = await redisGet(`idempotency:${idempotencyKey}`);
      if (isDuplicate) {
        return NextResponse.json({ error: 'Order already processing' }, { status: 409 });
      }
      await redisSet(`idempotency:${idempotencyKey}`, 'processing', 60 * 5); // lock for 5 mins
    }

    // Server-side validation
    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: 'No items in order.' }, { status: 400 });
    }
    if (typeof subtotal !== 'number' || subtotal < getMinOrderValue()) {
      return NextResponse.json({ error: `Minimum order value is ₹${getMinOrderValue()}.` }, { status: 400 });
    }

    // Delivery timing & advance schedule enforcement in IST
    const timingValidation = validateScheduledOrderDelivery(deliveryTime, scheduledDate, scheduledSlot);
    if (!timingValidation.valid) {
      return NextResponse.json({ error: timingValidation.reason || 'Ordering is closed for the selected delivery time.' }, { status: 400 });
    }
    const advanceCheck = isAdvanceHalfDeliveryEligible(
      timingValidation.resolvedDate,
      timingValidation.resolvedSlot
    );

    const user = await getUserById(session.userId);
    
    // Server-side discount recalculation based on active subscription
    const activeSub = await getActiveSubscription(session.userId);
    let subscriptionDiscount = 0;
    if (activeSub) {
       subscriptionDiscount = Math.floor(subtotal * (activeSub.discountPercentage / 100 || 0.10));
    }

    // Authoritative server delivery fee calculation (distance tier + doorstep + cart tier + 12h advance half-off)
    const totalItemQty = items.reduce((sum: number, it: any) => sum + Math.max(1, Number(it?.quantity) || 1), 0);
    const baseZoneCharge = distanceKm >= 0
      ? Math.max(0, getDeliveryChargeByDistance(distanceKm))
      : (SECTOR_CHARGES[String(sector || '106')] ?? 20);
    const doorstepPerItem = String(deliveryType || '').toLowerCase().includes('doorstep') ? 10 : 0;
    const rawDelivery = (baseZoneCharge + doorstepPerItem) * Math.max(1, totalItemQty);
    const tierDiscountRatio = subtotal >= 400 ? 1 : subtotal >= 200 ? 0.5 : 0;
    let computedDelivery = Math.floor(rawDelivery * (1 - tierDiscountRatio));
    let advanceHalfApplied = false;
    if (advanceCheck.eligible && computedDelivery > 0) {
      computedDelivery = Math.round(computedDelivery / 2);
      advanceHalfApplied = true;
    }

    // Loyalty Reward Integration
    const { useLoyaltyReward } = body;
    let loyaltyDiscount = 0;
    let finalDeliveryCharge = deliveryCharge !== undefined && !advanceCheck.eligible && totalItemQty > 0
      ? computedDelivery
      : computedDelivery;

    if (useLoyaltyReward) {
      const { validateAndApplyLoyaltyReward } = await import('@/lib/loyalty');
      const loyaltyResult = await validateAndApplyLoyaltyReward({
        email: session.email,
        subtotal: Number(subtotal),
        standardDelivery: finalDeliveryCharge,
      });

      if (loyaltyResult.applicable) {
        loyaltyDiscount = loyaltyResult.discount;
        finalDeliveryCharge = loyaltyResult.deliveryCharge; // ₹0
        advanceHalfApplied = false;
      }
    }

    const serverDiscount = (Number(discount) || 0) + loyaltyDiscount; 
    const finalTotal = subtotal + finalDeliveryCharge - subscriptionDiscount - serverDiscount;

    const cleanCustomerName = String(customerName || user?.name || '').trim();
    const cleanCustomerPhone = String(customerPhone || user?.phone || '').trim();
    const cleanAddress = String(address || '').trim();
    const cleanSector = String(sector || '').trim();
    const cleanLandmark = String(landmark || '').trim();
    const cleanDeliveryType = String(deliveryType || '').trim();

    const order = await createOrder({
      userId: session.userId,
      customerName: cleanCustomerName,
      customerEmail: session.email,
      customerPhone: cleanCustomerPhone,
      items: items as OrderItem[],
      subtotal: Number(subtotal),
      deliveryCharge: finalDeliveryCharge,
      discount: serverDiscount,
      subscriptionDiscount,
      couponCode: couponCode ?? (loyaltyDiscount > 0 ? 'LOYALTY_STREAK_4D' : undefined),
      totalAmount: Math.max(0, finalTotal),
      status: 'pending',
      sector: cleanSector,
      address: cleanAddress,
      landmark: cleanLandmark,
      deliveryType: cleanDeliveryType,
      deliveryTime: String(deliveryTime || ''),
      scheduledDate: timingValidation.resolvedDate,
      scheduledSlot: timingValidation.resolvedSlot,
      isAdvanceOrder: advanceCheck.eligible,
      advanceHalfDeliveryApplied: advanceHalfApplied,
      paymentMethod: String(paymentMethod || ''),
      notes: String(notes || ''),
      customFields: customFields || undefined,
      utr: utr ? String(utr) : undefined,
      idempotencyKey: idempotencyKey || undefined,
      location: verifiedLocation,
    });

    // Save customer's address & GPS details onto User profile automatically (Swiggy/Zomato style)
    if (user && cleanAddress) {
      const existingSaved: SavedAddress[] = Array.isArray(user.savedAddresses) ? [...user.savedAddresses] : [];
      const matchIdx = existingSaved.findIndex(
        (a) => a.address.toLowerCase() === cleanAddress.toLowerCase() && a.sector === cleanSector
      );
      const addrId = matchIdx >= 0 ? existingSaved[matchIdx].id : randomUUID();
      const addrEntry: SavedAddress = {
        id: addrId,
        label: matchIdx >= 0 ? existingSaved[matchIdx].label : 'Home',
        name: cleanCustomerName || user.name,
        phone: cleanCustomerPhone || user.phone,
        address: cleanAddress,
        sector: cleanSector,
        landmark: cleanLandmark,
        deliveryType: cleanDeliveryType || 'Office Gate',
        lat: verifiedLocation.lat,
        lng: verifiedLocation.lng,
        isDefault: true,
        updatedAt: new Date().toISOString(),
      };
      const updatedList = [
        addrEntry,
        ...existingSaved.filter((a) => a.id !== addrId).map((a) => ({ ...a, isDefault: false })),
      ].slice(0, 6);

      await updateUser(session.userId, {
        hasPlacedOrder: true,
        ...(cleanCustomerName ? { name: cleanCustomerName } : {}),
        ...(cleanCustomerPhone ? { phone: cleanCustomerPhone } : {}),
        address: cleanAddress,
        sector: cleanSector,
        landmark: cleanLandmark,
        deliveryType: cleanDeliveryType,
        location: verifiedLocation,
        savedAddresses: updatedList,
        defaultAddressId: addrId,
      });
    } else if (!user?.hasPlacedOrder) {
      await updateUser(session.userId, { hasPlacedOrder: true });
    }

    // Handle Loyalty Reward Redemption or Qualifying Order Recording
    if (useLoyaltyReward && loyaltyDiscount > 0) {
      const { redeemLoyaltyReward } = await import('@/lib/loyalty');
      await redeemLoyaltyReward(session.email, order.id);
    } else {
      const { recordQualifyingOrder } = await import('@/lib/loyalty');
      await recordQualifyingOrder(session.email, order.id, session.userId);
    }

    if (idempotencyKey) {
      await redisSet(`idempotency:${idempotencyKey}`, 'completed', 60 * 60 * 24); // 24h
    }

    // Fire-and-forget emails + WhatsApp notification to owner
    sendOrderPlacedEmail(order).catch(err => console.error(err));
    sendOwnerNewOrderEmail(order).catch(err => console.error(err));
    const waResult = await sendOwnerWhatsAppOrderNotification(order).catch(err => {
      console.error('[orders POST whatsapp]', err);
      return { sentServer: false, whatsappUrl: '', ownerWhatsapp: '' };
    });
    if (waResult.whatsappUrl) {
      await redisSet(`order:${order.id}`, { ...order, whatsappUrl: waResult.whatsappUrl }).catch(() => {});
    }
    
    // Create admin notification
    createNotification(
      'admin',
      'order_placed',
      'New Order Received',
      `Order ${order.orderNumber} placed for ₹${order.totalAmount}`,
      order.id
    ).catch(err => console.error(err));

    return NextResponse.json({
      success: true,
      orderId: order.id,
      orderNumber: order.orderNumber,
      whatsappUrl: waResult.whatsappUrl,
      whatsappSentServer: waResult.sentServer,
    });
  } catch (e: any) {
    console.error('[orders POST]', e);
    return NextResponse.json({ error: 'Failed to create order.' }, { status: 500 });
  }
}
