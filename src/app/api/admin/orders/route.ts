import { NextRequest, NextResponse } from 'next/server';
import { getAllOrders, updateOrderStatus, approveOrder, getOrderById } from '@/lib/orders';
import { sendOrderConfirmedEmail } from '@/lib/email';
import { createNotification } from '@/lib/notifications';
import { isAuthorizedAdmin } from '@/lib/admin-auth';
import { isWithinDeliveredEditWindow } from '@/lib/plans';
import { redisSet } from '@/lib/redis';
import { ORDER_STATUS_LABELS, type OrderStatus } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!(await isAuthorizedAdmin(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { searchParams } = new URL(req.url);
  const status = searchParams.get('status');
  const search = searchParams.get('search')?.toLowerCase();

  let orders = await getAllOrders();

  if (status && status !== 'all') {
    orders = orders.filter(o => o.status === status);
  }

  if (search) {
    orders = orders.filter(o => 
      o.orderNumber?.toLowerCase().includes(search) ||
      o.customerName?.toLowerCase().includes(search) ||
      o.customerPhone?.includes(search)
    );
  }

  return NextResponse.json({ orders }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function PATCH(req: NextRequest) {
  if (!(await isAuthorizedAdmin(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { orderId, action, status, customerDetails } = body;

    if (!orderId) {
      return NextResponse.json({ error: 'Missing orderId' }, { status: 400 });
    }

    const existingOrder = await getOrderById(orderId);
    if (!existingOrder) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    // Admin edits order customer/delivery details (wrong email, address, phone, etc.)
    if (action === 'edit_details' && customerDetails) {
      const updated = {
        ...existingOrder,
        ...(typeof customerDetails.customerName === 'string' && customerDetails.customerName.trim()
          ? { customerName: customerDetails.customerName.trim() }
          : {}),
        ...(typeof customerDetails.customerEmail === 'string' && customerDetails.customerEmail.trim()
          ? { customerEmail: customerDetails.customerEmail.trim().toLowerCase() }
          : {}),
        ...(typeof customerDetails.customerPhone === 'string' && customerDetails.customerPhone.trim()
          ? { customerPhone: customerDetails.customerPhone.trim() }
          : {}),
        ...(typeof customerDetails.address === 'string' ? { address: customerDetails.address.trim() } : {}),
        ...(typeof customerDetails.sector === 'string' ? { sector: customerDetails.sector.trim() } : {}),
        ...(typeof customerDetails.landmark === 'string' ? { landmark: customerDetails.landmark.trim() } : {}),
        ...(typeof customerDetails.notes === 'string' ? { notes: customerDetails.notes.trim() } : {}),
        updatedAt: new Date().toISOString(),
      };
      await redisSet(`order:${orderId}`, updated);
      return NextResponse.json({ success: true, order: updated }, { headers: { 'Cache-Control': 'no-store' } });
    }

    // 2-hour edit lock check once order was marked Delivered
    if (existingOrder.status === 'delivered' && (action === 'approve' || (status && status !== 'delivered'))) {
      const win = isWithinDeliveredEditWindow(existingOrder.deliveredAt || existingOrder.updatedAt);
      if (!win.editable) {
        return NextResponse.json(
          { error: 'Locked: Order was marked Delivered over 2 hours ago and can no longer be modified.', locked: true },
          { status: 403 }
        );
      }
    }

    let order;

    if (action === 'approve') {
      order = await approveOrder(orderId);
      if (!order) {
         return NextResponse.json({ error: 'Order not found' }, { status: 404 });
      }
      
      // Send confirmation email
      sendOrderConfirmedEmail(order).catch(e => console.error(e));
      createNotification(order.userId, 'order_confirmed', 'Order Confirmed', `Your order ${order.orderNumber} has been confirmed.`, order.id).catch(e => console.error(e));

    } else if (status) {
      order = await updateOrderStatus(orderId, status as OrderStatus);
      if (!order) {
        return NextResponse.json({ error: 'Order not found' }, { status: 404 });
      }
      const statusLabel = ORDER_STATUS_LABELS[status as OrderStatus] || status;
      createNotification(order.userId, `order_${status}` as any, statusLabel, `Your order ${order.orderNumber}: ${statusLabel}.`, order.id).catch(e => console.error(e));

    } else {
      return NextResponse.json({ error: 'Missing action or status' }, { status: 400 });
    }

    return NextResponse.json({ success: true, order }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e: any) {
    console.error('[admin/orders PATCH]', e);
    return NextResponse.json({ error: 'Failed to update order.' }, { status: 500 });
  }
}
