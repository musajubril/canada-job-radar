import { NextRequest } from 'next/server';
import { z } from 'zod';
import { deletePushSubscription, savePushSubscription } from '@/lib/db';
import { isPushConfigured, sendTestPush } from '@/lib/push';

const SubscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
  sendTest: z.boolean().optional(),
});

const UnsubscribeSchema = z.object({
  endpoint: z.string().url(),
});

export async function POST(request: NextRequest) {
  try {
    if (!isPushConfigured()) {
      return Response.json(
        { error: 'Web Push VAPID keys are not configured on the server.' },
        { status: 503 }
      );
    }

    const body = await request.json();
    const parsed = SubscribeSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json({ error: 'Invalid push subscription' }, { status: 400 });
    }

    const record = {
      endpoint: parsed.data.endpoint,
      p256dh: parsed.data.keys.p256dh,
      auth: parsed.data.keys.auth,
      userAgent: request.headers.get('user-agent'),
      createdAt: new Date().toISOString(),
    };

    await savePushSubscription(record);

    let testSent = false;
    if (parsed.data.sendTest) {
      testSent = await sendTestPush(record);
    }

    return Response.json({ ok: true, testSent });
  } catch (err) {
    console.error('POST /api/push/subscribe error:', err);
    return Response.json(
      { error: err instanceof Error ? err.message : 'Failed to save subscription' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = UnsubscribeSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json({ error: 'Invalid endpoint' }, { status: 400 });
    }

    await deletePushSubscription(parsed.data.endpoint);
    return Response.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/push/subscribe error:', err);
    return Response.json({ error: 'Failed to remove subscription' }, { status: 500 });
  }
}
