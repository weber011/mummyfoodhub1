import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/session';
import { getUserById, updateUser } from '@/lib/auth';
import { getUserSubscriptions, updateSubscription } from '@/lib/subscriptions';
import { redisGet, redisSet } from '@/lib/redis';

import { randomUUID } from 'crypto';
import type { SavedAddress } from '@/lib/types';

/**
 * GET /api/account/profile
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSessionFromRequest(req);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const user = await getUserById(session.userId);
    if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 });

    const subs = await getUserSubscriptions(session.userId);
    const activeSub = subs.find((s) => s.status === 'active');

    return NextResponse.json({
      success: true,
      user,
      activeSubscription: activeSub || null,
    });
  } catch (error: any) {
    return NextResponse.json({ error: 'Failed to load profile' }, { status: 500 });
  }
}

/**
 * PATCH /api/account/profile
 * Updates customer contact info, Swiggy/Zomato-style saved addresses, GPS pin, and delivery preferences.
 */
export async function PATCH(req: NextRequest) {
  try {
    const session = await getSessionFromRequest(req);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const existingUser = await getUserById(session.userId);
    if (!existingUser) return NextResponse.json({ error: 'User not found' }, { status: 404 });

    const body = await req.json();
    const {
      name,
      phone,
      deliveryPreference,
      deliveryInstructions,
      houseNumber,
      building,
      address,
      sector,
      landmark,
      deliveryType,
      location,
      savedAddresses,
      defaultAddressId,
      upsertAddress,
      deleteAddressId,
    } = body;

    const updates: any = {};
    if (typeof name === 'string' && name.trim()) updates.name = name.trim();
    if (typeof phone === 'string') updates.phone = phone.trim();
    if (deliveryPreference === 'doorstep' || deliveryPreference === 'gate') {
      updates.deliveryPreference = deliveryPreference;
    }
    if (typeof deliveryInstructions === 'string') updates.deliveryInstructions = deliveryInstructions.trim();
    if (typeof houseNumber === 'string') updates.houseNumber = houseNumber.trim();
    if (typeof building === 'string') updates.building = building.trim();
    if (typeof address === 'string') updates.address = address.trim();
    if (typeof sector === 'string') updates.sector = sector.trim();
    if (typeof landmark === 'string') updates.landmark = landmark.trim();
    if (typeof deliveryType === 'string') updates.deliveryType = deliveryType.trim();
    if (location && typeof location.lat === 'number' && typeof location.lng === 'number') {
      updates.location = location;
    }

    // Manage Saved Addresses array like Swiggy/Zomato
    let nextSaved: SavedAddress[] = Array.isArray(existingUser.savedAddresses)
      ? [...existingUser.savedAddresses]
      : [];

    if (Array.isArray(savedAddresses)) {
      nextSaved = savedAddresses.slice(0, 8);
    }

    if (deleteAddressId) {
      nextSaved = nextSaved.filter((a) => a.id !== deleteAddressId);
      if (existingUser.defaultAddressId === deleteAddressId) {
        updates.defaultAddressId = nextSaved[0]?.id || undefined;
      }
    }

    if (upsertAddress && typeof upsertAddress.address === 'string' && upsertAddress.address.trim()) {
      const addrId = upsertAddress.id || randomUUID();
      const entry: SavedAddress = {
        id: addrId,
        label: String(upsertAddress.label || 'Home').trim(),
        name: upsertAddress.name || updates.name || existingUser.name,
        phone: upsertAddress.phone || updates.phone || existingUser.phone,
        address: upsertAddress.address.trim(),
        floor: upsertAddress.floor ? String(upsertAddress.floor).trim() : '',
        sector: String(upsertAddress.sector || '106').trim(),
        landmark: upsertAddress.landmark ? String(upsertAddress.landmark).trim() : '',
        deliveryType: upsertAddress.deliveryType || 'Office Gate',
        lat: typeof upsertAddress.lat === 'number' ? upsertAddress.lat : undefined,
        lng: typeof upsertAddress.lng === 'number' ? upsertAddress.lng : undefined,
        isDefault: Boolean(upsertAddress.isDefault) || nextSaved.length === 0,
        updatedAt: new Date().toISOString(),
      };
      const existingIdx = nextSaved.findIndex((a) => a.id === addrId);
      if (existingIdx >= 0) nextSaved[existingIdx] = entry;
      else nextSaved.unshift(entry);

      if (entry.isDefault || !existingUser.defaultAddressId) {
        nextSaved = nextSaved.map((a) => ({ ...a, isDefault: a.id === addrId }));
        updates.defaultAddressId = addrId;
        updates.address = entry.address;
        updates.sector = entry.sector;
        updates.landmark = entry.landmark || '';
        updates.deliveryType = entry.deliveryType;
        if (entry.phone) updates.phone = entry.phone;
        if (entry.lat && entry.lng) {
          updates.location = { lat: entry.lat, lng: entry.lng };
        }
      }
    }

    if (typeof defaultAddressId === 'string') {
      updates.defaultAddressId = defaultAddressId;
      const chosen = nextSaved.find((a) => a.id === defaultAddressId);
      if (chosen) {
        nextSaved = nextSaved.map((a) => ({ ...a, isDefault: a.id === defaultAddressId }));
        updates.address = chosen.address;
        updates.sector = chosen.sector;
        updates.landmark = chosen.landmark || '';
        updates.deliveryType = chosen.deliveryType;
        if (chosen.lat && chosen.lng) updates.location = { lat: chosen.lat, lng: chosen.lng };
      }
    }

    updates.savedAddresses = nextSaved;

    const updatedUser = await updateUser(session.userId, updates);

    // Sync active subscriptions details if updated
    const subs = await getUserSubscriptions(session.userId);
    for (const sub of subs) {
      if (sub.status === 'active') {
        await updateSubscription(sub.id, {
          ...(updates.deliveryPreference ? { deliveryPreference: updates.deliveryPreference } : {}),
          ...(updates.deliveryInstructions !== undefined ? { deliveryInstructions: updates.deliveryInstructions } : {}),
          ...(updates.houseNumber !== undefined ? { houseNumber: updates.houseNumber } : {}),
          ...(updates.building !== undefined ? { building: updates.building } : {}),
          ...(updates.phone ? { customerPhone: updates.phone } : {}),
          ...(updates.name ? { customerName: updates.name } : {}),
          ...(updates.address ? { address: updates.address } : {}),
          ...(updates.sector ? { sector: updates.sector } : {}),
          ...(updates.landmark !== undefined ? { landmark: updates.landmark } : {}),
        });
      }
    }

    return NextResponse.json({
      success: true,
      message: 'Profile and saved address updated successfully.',
      user: updatedUser,
    });
  } catch (error: any) {
    console.error('[account/profile PATCH]', error);
    return NextResponse.json({ error: 'Failed to update profile' }, { status: 500 });
  }
}
