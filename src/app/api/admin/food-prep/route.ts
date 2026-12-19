import { NextRequest, NextResponse } from 'next/server';
import { getFoodPrepReport } from '@/lib/reports';
import { getIstDateString } from '@/lib/settings';
import { isAuthorizedAdmin } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/food-prep?date=YYYY-MM-DD
 * Calculates food preparation requirement for lunch & dinner in real-time.
 */
export async function GET(req: NextRequest) {
  try {
    if (!(await isAuthorizedAdmin(req))) {
      return NextResponse.json({ error: 'Unauthorized admin access.' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const date = searchParams.get('date') || getIstDateString();

    const report = await getFoodPrepReport(date);

    return NextResponse.json({
      success: true,
      report,
    });
  } catch (error: any) {
    console.error('[admin/food-prep GET]', error);
    return NextResponse.json({ error: 'Failed to generate food prep report.' }, { status: 500 });
  }
}
