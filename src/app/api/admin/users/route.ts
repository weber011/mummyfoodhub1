import { NextRequest, NextResponse } from 'next/server';
import { getAllUsers, getUserById, getUserByEmail } from '@/lib/auth';
import { isAuthorizedAdmin } from '@/lib/admin-auth';
import { redisSet, redisDel } from '@/lib/redis';
import { getUserSubscriptions, updateSubscription } from '@/lib/subscriptions';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!(await isAuthorizedAdmin(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const users = await getAllUsers();
  return NextResponse.json({ users }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function PATCH(req: NextRequest) {
  if (!(await isAuthorizedAdmin(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { userId, updates } = body;
    if (!userId || !updates) {
      return NextResponse.json({ error: 'Missing userId or updates' }, { status: 400 });
    }

    const existing = await getUserById(userId);
    if (!existing) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const oldEmail = existing.email.toLowerCase().trim();
    const newEmail = typeof updates.email === 'string' && updates.email.trim()
      ? updates.email.toLowerCase().trim()
      : oldEmail;

    if (newEmail !== oldEmail) {
      const collision = await getUserByEmail(newEmail);
      if (collision && collision.id !== userId) {
        return NextResponse.json({ error: `Another account already uses ${newEmail}.` }, { status: 409 });
      }
      await redisDel(`email_to_id:${oldEmail}`);
      await redisSet(`email_to_id:${newEmail}`, userId);
    }

    const updatedUser = {
      ...existing,
      ...(typeof updates.name === 'string' && updates.name.trim() ? { name: updates.name.trim() } : {}),
      email: newEmail,
      ...(typeof updates.phone === 'string' ? { phone: updates.phone.trim() } : {}),
      ...(typeof updates.address === 'string' ? { address: updates.address.trim() } : {}),
      ...(typeof updates.sector === 'string' ? { sector: updates.sector.trim() } : {}),
      ...(typeof updates.landmark === 'string' ? { landmark: updates.landmark.trim() } : {}),
      ...(typeof updates.deliveryType === 'string' ? { deliveryType: updates.deliveryType.trim() } : {}),
      ...(typeof updates.deliveryInstructions === 'string' ? { deliveryInstructions: updates.deliveryInstructions.trim() } : {}),
    };

    await redisSet(`user:${userId}`, updatedUser);

    // Sync active/pending customer subscriptions too
    const subs = await getUserSubscriptions(userId);
    for (const sub of subs) {
      await updateSubscription(sub.id, {
        customerName: updatedUser.name,
        customerEmail: updatedUser.email,
        ...(updatedUser.phone ? { customerPhone: updatedUser.phone } : {}),
        ...(updatedUser.address ? { address: updatedUser.address } : {}),
        ...(updatedUser.sector ? { sector: updatedUser.sector } : {}),
        ...(updatedUser.landmark !== undefined ? { landmark: updatedUser.landmark } : {}),
      });
    }

    return NextResponse.json({ success: true, user: updatedUser });
  } catch (e: any) {
    console.error('[admin/users PATCH]', e);
    return NextResponse.json({ error: 'Failed to update customer details.' }, { status: 500 });
  }
}
