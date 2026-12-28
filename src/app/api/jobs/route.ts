import { NextRequest } from 'next/server';
import { getDatabaseKind, listJobs, listRecentScanRuns } from '@/lib/db';
import { isAiEnricherEnabled } from '@/lib/ai-enricher';
import { isPushConfigured } from '@/lib/push';
import { getSourcesStatus } from '@/lib/sources';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const category = (sp.get('category') || 'all') as 'all' | 'cybersecurity' | 'project_manager';
    const experienceLevel = sp.get('experienceLevel') || 'all';
    const province = sp.get('province') || 'ALL';
    const workMode = sp.get('workMode') || 'all';
    const status = (sp.get('status') || 'active') as
      | 'active'
      | 'saved'
      | 'applied'
      | 'dismissed'
      | 'all';
    const q = sp.get('q') || undefined;
    const since = sp.get('since') || undefined;
    const limit = sp.get('limit') ? Number(sp.get('limit')) : 200;

    const [{ jobs, counts }, recentScans] = await Promise.all([
      listJobs({ category, experienceLevel, province, workMode, status, q, since, limit }),
      listRecentScanRuns(8),
    ]);

    return Response.json({
      jobs,
      counts,
      lastScan: recentScans[0] || null,
      recentScans,
      meta: {
        database: getDatabaseKind(),
        aiEnabled: isAiEnricherEnabled(),
        pushConfigured: isPushConfigured(),
        vapidPublicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || null,
        sources: getSourcesStatus(),
        scheduleCadence: 'Every 4 hours (America/Toronto)',
      },
    });
  } catch (err) {
    console.error('GET /api/jobs error:', err);
    return Response.json(
      { error: err instanceof Error ? err.message : 'Failed to load jobs' },
      { status: 500 }
    );
  }
}
