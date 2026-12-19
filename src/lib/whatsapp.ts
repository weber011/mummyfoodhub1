import fs from 'fs';
import path from 'path';
import { redisGet } from './redis';
import type { Order } from './types';

const DEFAULT_OWNER_WHATSAPP = '917065665988';

/**
 * Resolve the configured owner WhatsApp number dynamically from live siteData,
 * falling back to site.json / env / default.
 */
export async function getOwnerWhatsappNumber(): Promise<string> {
  try {
    const siteData = await redisGet<any>('siteData');
    const num = siteData?.settings?.whatsapp || siteData?.settings?.phone;
    if (num) return normalizeWhatsappNumber(String(num));
  } catch {
    // ignore and try file fallback
  }

  try {
    const dataPath = path.join(process.cwd(), 'public', 'data', 'site.json');
    const raw = fs.readFileSync(dataPath, 'utf-8');
    const json = JSON.parse(raw);
    const num = json?.settings?.whatsapp || json?.settings?.phone;
    if (num) return normalizeWhatsappNumber(String(num));
  } catch {
    // ignore
  }

  return normalizeWhatsappNumber(process.env.OWNER_WHATSAPP || DEFAULT_OWNER_WHATSAPP);
}

export function normalizeWhatsappNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits || DEFAULT_OWNER_WHATSAPP;
}

/**
 * Format a clean, detailed WhatsApp order notification message for the owner.
 */
export function formatOwnerOrderWhatsappMessage(order: Order): string {
  const itemsList = Array.isArray(order.items) ? order.items : [];
  const itemLines = itemsList
    .map((item, idx) => {
      const extras = Array.isArray(item.extras) ? item.extras : [];
      const sabjis = extras.filter((e) => e.price === 0).map((e) => e.name);
      const addons = extras.filter((e) => e.price > 0).map((e) => `${e.name} (+₹${e.price})`);
      const lineTotal = (item.price || 0) * (item.quantity || 1);
      const details = [
        sabjis.length > 0 ? `   Sabjis: ${sabjis.join(', ')}` : '',
        addons.length > 0 ? `   Add-ons: ${addons.join(', ')}` : '',
      ]
        .filter(Boolean)
        .join('\n');
      return `${idx + 1}. ${item.quantity}x ${item.title} - ₹${lineTotal}${details ? `\n${details}` : ''}`;
    })
    .join('\n');

  const lines = [
    `🍱 *NEW ORDER RECEIVED — Mummy Food Hub*`,
    `Order No: *${order.orderNumber}*`,
    ``,
    `👤 *Customer:* ${order.customerName}`,
    `📞 *Phone:* ${order.customerPhone}`,
    `📍 *Sector:* Sector ${order.sector}`,
    `🏠 *Address:* ${order.address}`,
    order.landmark ? `🗺️ *Landmark:* ${order.landmark}` : '',
    `🚚 *Delivery Type:* ${order.deliveryType}`,
    `⏰ *Slot:* ${order.deliveryTime}`,
    order.location?.mapsUrl
      ? `📌 *Exact GPS Pin:* ${order.location.mapsUrl}${
          order.location.distanceKm !== undefined ? ` (${order.location.distanceKm} km)` : ''
        }`
      : '',
    ``,
    `🍽️ *Items Ordered:*`,
    itemLines,
    ``,
    `Subtotal: ₹${order.subtotal}`,
    `Delivery: ₹${order.deliveryCharge}`,
    order.subscriptionDiscount > 0 ? `Sub Discount: -₹${order.subscriptionDiscount}` : '',
    order.discount > 0 ? `Discount: -₹${order.discount}` : '',
    `💰 *Total Payable: ₹${order.totalAmount}*`,
    `💳 *Payment:* ${order.paymentMethod}${order.utr ? ` (UTR: ${order.utr})` : ''}`,
    order.notes ? `📝 *Notes:* ${order.notes}` : '',
  ];

  return lines.filter((line) => line !== undefined && line !== '').join('\n');
}

export function buildOwnerWhatsAppUrl(order: Order, ownerWhatsapp: string): string {
  const normalized = normalizeWhatsappNumber(ownerWhatsapp);
  const message = formatOwnerOrderWhatsappMessage(order);
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

/**
 * Attempts automated server-side WhatsApp delivery if API credentials are configured:
 * - Meta WhatsApp Cloud API (WHATSAPP_CLOUD_API_TOKEN + WHATSAPP_PHONE_NUMBER_ID)
 * - CallMeBot (CALLMEBOT_API_KEY)
 * - Generic Webhook (WHATSAPP_WEBHOOK_URL)
 *
 * Always returns the `wa.me` URL so the client can also trigger/offer direct WhatsApp send
 * if automated server delivery is not configured yet.
 */
export async function sendOwnerWhatsAppOrderNotification(order: Order): Promise<{
  sentServer: boolean;
  provider?: string;
  whatsappUrl: string;
  ownerWhatsapp: string;
}> {
  const ownerWhatsapp = await getOwnerWhatsappNumber();
  const message = formatOwnerOrderWhatsappMessage(order);
  const whatsappUrl = `https://wa.me/${ownerWhatsapp}?text=${encodeURIComponent(message)}`;

  // 1. Meta WhatsApp Cloud API
  const metaToken = process.env.WHATSAPP_CLOUD_API_TOKEN;
  const metaPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (metaToken && metaPhoneId) {
    try {
      const res = await fetch(`https://graph.facebook.com/v19.0/${metaPhoneId}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${metaToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: ownerWhatsapp,
          type: 'text',
          text: { body: message },
        }),
      });
      if (res.ok) {
        return { sentServer: true, provider: 'meta-cloud-api', whatsappUrl, ownerWhatsapp };
      }
      console.error('[whatsapp meta] failed:', await res.text());
    } catch (e: any) {
      console.error('[whatsapp meta] error:', e?.message);
    }
  }

  // 2. CallMeBot personal WhatsApp notification
  const callMeBotKey = process.env.CALLMEBOT_API_KEY;
  if (callMeBotKey) {
    try {
      const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(
        ownerWhatsapp
      )}&text=${encodeURIComponent(message)}&apikey=${encodeURIComponent(callMeBotKey)}`;
      const res = await fetch(url);
      if (res.ok) {
        return { sentServer: true, provider: 'callmebot', whatsappUrl, ownerWhatsapp };
      }
      console.error('[whatsapp callmebot] failed:', res.status);
    } catch (e: any) {
      console.error('[whatsapp callmebot] error:', e?.message);
    }
  }

  // 3. Generic WhatsApp Webhook (UltraMsg / WATI / custom relay)
  const webhookUrl = process.env.WHATSAPP_WEBHOOK_URL;
  if (webhookUrl) {
    try {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(process.env.WHATSAPP_WEBHOOK_TOKEN
            ? { Authorization: `Bearer ${process.env.WHATSAPP_WEBHOOK_TOKEN}` }
            : {}),
        },
        body: JSON.stringify({
          to: ownerWhatsapp,
          phone: ownerWhatsapp,
          message,
          orderId: order.id,
          orderNumber: order.orderNumber,
          totalAmount: order.totalAmount,
        }),
      });
      if (res.ok) {
        return { sentServer: true, provider: 'webhook', whatsappUrl, ownerWhatsapp };
      }
      console.error('[whatsapp webhook] failed:', res.status);
    } catch (e: any) {
      console.error('[whatsapp webhook] error:', e?.message);
    }
  }

  return { sentServer: false, whatsappUrl, ownerWhatsapp };
}
