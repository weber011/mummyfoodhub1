import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/session';
import { getUserById } from '@/lib/auth';

export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ user: null }, { status: 200 });
  }
  const user = await getUserById(session.userId);
  if (!user) {
    return NextResponse.json({ user: null }, { status: 200 });
  }
  return NextResponse.json({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      hasPlacedOrder: user.hasPlacedOrder,
      address: user.address,
      sector: user.sector,
      landmark: user.landmark,
      deliveryType: user.deliveryType,
      deliveryPreference: user.deliveryPreference,
      deliveryInstructions: user.deliveryInstructions,
      location: user.location,
      savedAddresses: user.savedAddresses || [],
      defaultAddressId: user.defaultAddressId,
    },
  });
}
