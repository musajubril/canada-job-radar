import { handleSchedule } from '@vercel/schedules';
import { runJobScan } from '@/lib/scanner';

export const maxDuration = 300;

export const POST = handleSchedule(async (metadata) => {
  console.log(
    `[Vercel Schedule] Running ${metadata.name} (executionId=${metadata.executionId}, scheduledAt=${metadata.scheduledAt.toISOString()})`
  );
  const result = await runJobScan({
    trigger: 'schedule',
    executionId: metadata.executionId,
  });
  console.log(
    `[Vercel Schedule] Done: status=${result.status}, fetched=${result.totalFetched}, new=${result.newJobsCount}, updated=${result.updatedJobsCount}, pushSent=${result.pushSentCount}`
  );
});
