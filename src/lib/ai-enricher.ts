import { generateText } from 'ai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { z } from 'zod';
import type { ExperienceLevel, RoleCategory } from './types';

export interface EnrichCandidate {
  fingerprint: string;
  title: string;
  company: string;
  location: string;
  category: RoleCategory;
  salaryText: string | null;
  descriptionSnippet: string;
}

export interface AiEnrichment {
  keep: boolean;
  relevanceScore: number;
  summary: string;
  extraTags: string[];
  experienceLevel?: ExperienceLevel;
}

const ResponseSchema = z.array(
  z.object({
    fingerprint: z.string(),
    keep: z.boolean(),
    relevanceScore: z.number().min(0).max(100),
    summary: z.string().max(200),
    extraTags: z.array(z.string()).max(4).default([]),
    experienceLevel: z
      .enum(['intern', 'entry', 'mid', 'senior', 'lead', 'executive', 'unspecified'])
      .optional(),
  })
);

export function isAiEnricherEnabled(): boolean {
  return Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY);
}

export async function enrichNewJobsWithGemini(
  candidates: EnrichCandidate[]
): Promise<{ results: Map<string, AiEnrichment>; enrichedCount: number; error?: string }> {
  const results = new Map<string, AiEnrichment>();
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY;

  if (!apiKey || candidates.length === 0) {
    return { results, enrichedCount: 0 };
  }

  const google = createGoogleGenerativeAI({ apiKey });
  // Cap per-scan enrichment to 45 newest jobs (3 batches of 15) to stay fast & free-tier friendly
  const limited = candidates.slice(0, 45);
  const batchSize = 15;
  let enrichedCount = 0;

  for (let i = 0; i < limited.length; i += batchSize) {
    const batch = limited.slice(i, i + batchSize);
    try {
      const prompt = [
        'You are filtering and summarizing Canadian job openings for a job seeker targeting Cybersecurity and Project Manager roles across Canada.',
        'Evaluate each job below and return ONLY a valid JSON array (no markdown fences, no commentary).',
        'For each job:',
        '- "keep": false ONLY if it is clearly NOT a Cybersecurity or Tech/Business Project Manager role (e.g., physical security guard, residential construction PM) OR clearly restricted outside Canada.',
        '- "relevanceScore": 0-100 score for how well it fits Cybersecurity or Project Management in Canada.',
        '- "summary": crisp 1-sentence TL;DR (max 140 chars) highlighting role focus, work setup/location, and notable requirements.',
        '- "experienceLevel": one of "intern", "entry", "mid", "senior", "lead", "executive", or "unspecified".',
        '- "extraTags": up to 3 short tags (e.g. "CISSP", "PMP", "SOC", "GRC", "Cloud Security", "Agile", "Bilingual", "Gov Clearance").',
        '',
        'Jobs JSON:',
        JSON.stringify(
          batch.map((c) => ({
            fingerprint: c.fingerprint,
            title: c.title,
            company: c.company,
            location: c.location,
            category: c.category,
            salary: c.salaryText,
            snippet: c.descriptionSnippet.slice(0, 280),
          }))
        ),
      ].join('\n');

      const modelId = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
      const { text } = await generateText({
        model: google(modelId),
        prompt,
        temperature: 0.1,
      });

      const cleaned = text
        .trim()
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```$/i, '')
        .trim();

      const parsed = ResponseSchema.safeParse(JSON.parse(cleaned));
      if (parsed.success) {
        for (const item of parsed.data) {
          results.set(item.fingerprint, {
            keep: item.keep,
            relevanceScore: Math.round(item.relevanceScore),
            summary: item.summary.trim(),
            extraTags: item.extraTags,
            experienceLevel: item.experienceLevel,
          });
          enrichedCount++;
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Gemini enrichment batch failed:', msg);
      return { results, enrichedCount, error: `Gemini AI: ${msg}` };
    }
  }

  return { results, enrichedCount };
}
