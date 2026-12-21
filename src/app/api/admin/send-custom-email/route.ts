import { NextRequest, NextResponse } from 'next/server';
import { isAuthorizedAdmin } from '@/lib/admin-auth';
import { sendCustomAdminEmail } from '@/lib/email';

export const dynamic = 'force-dynamic';

/**
 * POST /api/admin/send-custom-email
 * Sends customized email (updated pricing, custom message, or promo) from Admin Panel.
 */
export async function POST(req: NextRequest) {
  if (!(await isAuthorizedAdmin(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { recipients, subject, heading, bodyText, pricingNote, footerNote } = body;

    if (!Array.isArray(recipients) || recipients.length === 0) {
      return NextResponse.json({ error: 'At least one recipient email is required.' }, { status: 400 });
    }
    if (!subject || !bodyText) {
      return NextResponse.json({ error: 'Subject and email body are required.' }, { status: 400 });
    }

    const res = await sendCustomAdminEmail({
      recipients,
      subject,
      heading: heading || subject,
      bodyText,
      pricingNote,
      footerNote,
    });

    return NextResponse.json({
      success: true,
      sent: res.sent,
      failed: res.failed,
      message: `Sent ${res.sent} email(s)${res.failed > 0 ? ` (${res.failed} failed)` : ''}.`,
    });
  } catch (e: any) {
    console.error('[admin/send-custom-email POST]', e);
    return NextResponse.json({ error: 'Failed to send custom email.' }, { status: 500 });
  }
}
