import crypto from 'node:crypto';
import { normalizeListing } from './classifier';
import {
  createScanRun,
  finishScanRun,
  getExistingFingerprints,
  hasScanExecution,
  upsertJobs,
} from './db';
import { enrichNewJobsWithGemini } from './ai-enricher';
import { sendNewJobsPush } from './push';
import { fetchAllSources } from './sources';
import type { ScanRunRecord } from './types';

export interface RunScanOptions {
  trigger: 'schedule' | 'manual';
  executionId?: string | null;
}

export async function runJobScan(options: RunScanOptions): Promise<ScanRunRecord> {
  if (options.executionId && (await hasScanExecution(options.executionId))) {
    return {
      id: `duplicate-${options.executionId}`,
      trigger: options.trigger,
      executionId: options.executionId,
      startedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
      status: 'completed',
      sourcesChecked: 0,
      totalFetched: 0,
      newJobsCount: 0,
      updatedJobsCount: 0,
      aiEnrichedCount: 0,
      pushSentCount: 0,
      errors: ['Skipped duplicate executionId'],
    };
  }

  const run: ScanRunRecord = {
    id: crypto.randomUUID(),
    trigger: options.trigger,
    executionId: options.executionId || null,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    status: 'running',
    sourcesChecked: 0,
    totalFetched: 0,
    newJobsCount: 0,
    updatedJobsCount: 0,
    aiEnrichedCount: 0,
    pushSentCount: 0,
    errors: [],
  };

  await createScanRun(run);

  try {
    const fetched = await fetchAllSources();
    run.sourcesChecked = fetched.sourcesChecked;
    run.totalFetched = fetched.jobs.length;
    run.errors.push(...fetched.errors);

    // Normalize & deduplicate in-memory by fingerprint
    const dedupedMap = new Map<string, NonNullable<ReturnType<typeof normalizeListing>>>();
    for (const raw of fetched.jobs) {
      const normalized = normalizeListing(raw);
      if (!normalized) continue;
      if (!dedupedMap.has(normalized.fingerprint)) {
        dedupedMap.set(normalized.fingerprint, normalized);
      }
    }

    const normalizedList = Array.from(dedupedMap.values());
    const existingFingerprints = await getExistingFingerprints(
      normalizedList.map((j) => j.fingerprint)
    );

    // Run optional Gemini AI filtering & summarization ONLY on brand-new listings
    const brandNewCandidates = normalizedList.filter(
      (j) => !existingFingerprints.has(j.fingerprint)
    );

    const ai = await enrichNewJobsWithGemini(
      brandNewCandidates.map((j) => ({
        fingerprint: j.fingerprint,
        title: j.title,
        company: j.company,
        location: j.location,
        category: j.category,
        salaryText: j.salaryText,
        descriptionSnippet: j.descriptionSnippet,
      }))
    );

    run.aiEnrichedCount = ai.enrichedCount;
    if (ai.error) run.errors.push(ai.error);

    const readyToPersist = normalizedList
      .filter((job) => {
        const aiDecision = ai.results.get(job.fingerprint);
        // Drop only if Gemini explicitly marked keep=false
        return aiDecision ? aiDecision.keep : true;
      })
      .map((job) => {
        const aiDecision = ai.results.get(job.fingerprint);
        const mergedTags = Array.from(
          new Set([...job.tags, ...(aiDecision?.extraTags || [])])
        ).slice(0, 6);

        return {
          ...job,
          experienceLevel:
            aiDecision?.experienceLevel && aiDecision.experienceLevel !== 'unspecified'
              ? aiDecision.experienceLevel
              : job.experienceLevel,
          tags: mergedTags,
          aiSummary: aiDecision?.summary ?? null,
          aiRelevanceScore: aiDecision?.relevanceScore ?? null,
        };
      });

    const { inserted, updatedCount } = await upsertJobs(readyToPersist);
    run.newJobsCount = inserted.length;
    run.updatedJobsCount = updatedCount;

    if (inserted.length > 0) {
      run.pushSentCount = await sendNewJobsPush(inserted);
    }

    run.status = run.errors.length > 0 ? 'partial' : 'completed';
    run.finishedAt = new Date().toISOString();
    await finishScanRun(run);
    return run;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('Job scan failed:', message);
    run.errors.push(message);
    run.status = 'failed';
    run.finishedAt = new Date().toISOString();
    await finishScanRun(run);
    return run;
  }
}
