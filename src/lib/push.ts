import webpush from 'web-push';
import { deletePushSubscription, listPushSubscriptions } from './db';
import type { JobRecord, PushSubscriptionRecord } from './types';

let configured = false;

export function isPushConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

function configureWebPush(): boolean {
  if (configured) return true;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return false;

  const subject = process.env.VAPID_SUBJECT || 'mailto:alerts@canadajobradar.app';
  webpush.setVapidDetails(subject, publicKey, privateKey);
  configured = true;
  return true;
}

async function deliverToSub(
  sub: PushSubscriptionRecord,
  payload: { title: string; body: string; url: string; tag?: string }
): Promise<boolean> {
  try {
    await webpush.sendNotification(
      {
        endpoint: sub.endpoint,
        keys: {
          p256dh: sub.p256dh,
          auth: sub.auth,
        },
      },
      JSON.stringify(payload)
    );
    return true;
  } catch (err: unknown) {
    const statusCode =
      typeof err === 'object' && err !== null && 'statusCode' in err
        ? Number((err as { statusCode?: number }).statusCode)
        : 0;
    if (statusCode === 404 || statusCode === 410) {
      await deletePushSubscription(sub.endpoint);
    } else {
      console.error('Web Push delivery error:', err);
    }
    return false;
  }
}

export async function sendNewJobsPush(newJobs: JobRecord[]): Promise<number> {
  if (newJobs.length === 0 || !configureWebPush()) return 0;

  const subs = await listPushSubscriptions();
  if (subs.length === 0) return 0;

  const cyberCount = newJobs.filter((j) => j.category === 'cybersecurity' || j.category === 'both').length;
  const pmCount = newJobs.filter((j) => j.category === 'project_manager' || j.category === 'both').length;

  const parts: string[] = [];
  if (cyberCount > 0) parts.push(`${cyberCount} Cybersecurity`);
  if (pmCount > 0) parts.push(`${pmCount} Project Manager`);

  const top = newJobs[0];
  const title =
    newJobs.length === 1
      ? `New Canada Role: ${top.title}`
      : `${newJobs.length} New Canadian Job Openings`;

  const body =
    newJobs.length === 1
      ? `${top.company} • ${top.location}`
      : `${parts.join(' & ')} — starting with ${top.title} at ${top.company}`;

  let sent = 0;
  for (const sub of subs) {
    const ok = await deliverToSub(sub, {
      title,
      body,
      url: '/?filter=new',
      tag: 'canada-job-radar-new-jobs',
    });
    if (ok) sent++;
  }
  return sent;
}

export async function sendTestPush(sub: PushSubscriptionRecord): Promise<boolean> {
  if (!configureWebPush()) return false;
  return deliverToSub(sub, {
    title: 'Canada Job Radar Alerts Active',
    body: 'You will be notified whenever new Cybersecurity or Project Manager openings appear across Canada.',
    url: '/',
    tag: 'canada-job-radar-test',
  });
}
