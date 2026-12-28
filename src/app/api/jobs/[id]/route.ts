import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getJobById, saveJobDetails, updateJobStatus } from '@/lib/db';
import {
  extractStructuredJobDetails,
  fetchFullJobDescription,
} from '@/lib/job-details';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const PatchSchema = z.object({
  userStatus: z.enum(['new', 'saved', 'applied', 'dismissed']),
  notes: z.string().max(1000).nullable().optional(),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const refresh = request.nextUrl.searchParams.get('refresh') === '1';

    const job = await getJobById(id);
    if (!job) {
      return Response.json({ error: 'Job not found' }, { status: 404 });
    }

    if (job.details && !refresh) {
      return Response.json({ job });
    }

    const fullText = await fetchFullJobDescription(job, refresh);
    const structured = await extractStructuredJobDetails(job, fullText);
    const updated = await saveJobDetails(id, fullText || null, structured);

    return Response.json({ job: updated || { ...job, fullDescription: fullText, details: structured } });
  } catch (err) {
    console.error('GET /api/jobs/[id] error:', err);
    return Response.json(
      { error: err instanceof Error ? err.message : 'Failed to load job details' },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = PatchSchema.safeParse(body);

    if (!parsed.success) {
      return Response.json(
        { error: 'Invalid payload', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const updated = await updateJobStatus(id, parsed.data.userStatus, parsed.data.notes);
    if (!updated) {
      return Response.json({ error: 'Job not found' }, { status: 404 });
    }

    return Response.json({ job: updated });
  } catch (err) {
    console.error('PATCH /api/jobs/[id] error:', err);
    return Response.json(
      { error: err instanceof Error ? err.message : 'Failed to update job' },
      { status: 500 }
    );
  }
}
