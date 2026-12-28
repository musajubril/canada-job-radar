import { NextRequest } from 'next/server';
import { z } from 'zod';
import { listPushSubscriptions } from '@/lib/db';
import { isPushConfigured, sendTestPush } from '@/lib/push';

const BodySchema = z.object({
  endpoint: z.string().url().optional(),
});

export async function POST(request: NextRequest) {
  try {
    if (!isPushConfigured()) {
      return Response.json(
        { error: 'Web Push VAPID keys are not configured.' },
        { status: 503 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const parsed = BodySchema.safeParse(body);
    const endpoint = parsed.success ? parsed.data.endpoint : undefined;

    const subs = await listPushSubscriptions();
    const target = endpoint ? subs.filter((s) => s.endpoint === endpoint) : subs;

    if (target.length === 0) {
      return Response.json(
        { error: 'No active push subscription found for this device.' },
        { status: 404 }
      );
    }

    let sent = 0;
    for (const sub of target) {
      if (await sendTestPush(sub)) sent++;
    }

    return Response.json({ ok: sent > 0, sent });
  } catch (err) {
    console.error('POST /api/push/test error:', err);
    return Response.json({ error: 'Failed to send test notification' }, { status: 500 });
  }
}
