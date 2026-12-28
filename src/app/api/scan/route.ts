import { NextRequest } from 'next/server';
import { listRecentScanRuns } from '@/lib/db';
import { runJobScan } from '@/lib/scanner';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET() {
  try {
    const runs = await listRecentScanRuns(10);
    return Response.json({ runs });
  } catch (err) {
    console.error('GET /api/scan error:', err);
    return Response.json({ error: 'Failed to load scan history' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const requiredKey = process.env.SCAN_API_KEY;
    if (requiredKey) {
      const provided =
        request.headers.get('x-scan-key') ||
        request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
      if (provided !== requiredKey) {
        return Response.json({ error: 'Unauthorized' }, { status: 401 });
      }
    }

    const run = await runJobScan({ trigger: 'manual' });
    return Response.json({ run });
  } catch (err) {
    console.error('POST /api/scan error:', err);
    return Response.json(
      { error: err instanceof Error ? err.message : 'Scan failed' },
      { status: 500 }
    );
  }
}
