import { NextRequest } from 'next/server';
import { z } from 'zod';
import { updateJobStatus } from '@/lib/db';

const PatchSchema = z.object({
  userStatus: z.enum(['new', 'saved', 'applied', 'dismissed']),
  notes: z.string().max(1000).nullable().optional(),
});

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
