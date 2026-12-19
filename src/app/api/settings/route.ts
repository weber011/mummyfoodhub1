import { NextRequest, NextResponse } from 'next/server';
import { getAdminSettings, updateAdminSettings } from '@/lib/settings';
import { isAuthorizedAdmin } from '@/lib/admin-auth';

/**
 * GET /api/settings
 * Public/Customer accessible - returns current operational settings (cutoffs, times)
 */
export async function GET() {
  try {
    const settings = await getAdminSettings();
    return NextResponse.json({ success: true, settings });
  } catch (error: any) {
    console.error('[settings GET]', error);
    return NextResponse.json({ error: 'Failed to fetch settings' }, { status: 500 });
  }
}

/**
 * POST /api/settings
 * Admin only - updates operational parameters
 */
export async function POST(req: NextRequest) {
  try {
    if (!(await isAuthorizedAdmin(req))) {
      return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
    }

    const updates = await req.json();
    const updated = await updateAdminSettings(updates);

    return NextResponse.json({
      success: true,
      message: 'Operational settings updated successfully.',
      settings: updated,
    });
  } catch (error: any) {
    console.error('[settings POST]', error);
    return NextResponse.json({ error: 'Failed to update settings' }, { status: 500 });
  }
}
