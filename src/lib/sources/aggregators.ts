import type { RawJobListing } from '../types';

const AGGREGATOR_QUERIES = [
  'cybersecurity',
  'information security analyst',
  'IT project manager',
  'technical project manager',
];

async function fetchAdzunaCanada(): Promise<RawJobListing[]> {
  const appId = process.env.ADZUNA_APP_ID;
  const appKey = process.env.ADZUNA_APP_KEY;
  if (!appId || !appKey) return [];

  const jobs: RawJobListing[] = [];
  const seen = new Set<string>();

  for (const query of AGGREGATOR_QUERIES) {
    const url =
      `https://api.adzuna.com/v1/api/jobs/ca/search/1?app_id=${encodeURIComponent(appId)}` +
      `&app_key=${encodeURIComponent(appKey)}&results_per_page=30&what=${encodeURIComponent(query)}&sort_by=date`;

    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`Adzuna CA HTTP ${res.status} for "${query}"`);

    const data = (await res.json()) as {
      results?: Array<{
        id: string | number;
        title?: string;
        company?: { display_name?: string };
        location?: { display_name?: string };
        description?: string;
        redirect_url?: string;
        created?: string;
        salary_min?: number;
        salary_max?: number;
      }>;
    };

    for (const r of data.results || []) {
      const extId = String(r.id);
      if (seen.has(extId) || !r.title || !r.redirect_url) continue;
      seen.add(extId);

      let salaryText: string | null = null;
      if (r.salary_min && r.salary_max) {
        salaryText = `CAD $${Math.round(r.salary_min).toLocaleString()} - $${Math.round(r.salary_max).toLocaleString()}`;
      } else if (r.salary_min) {
        salaryText = `CAD $${Math.round(r.salary_min).toLocaleString()}+`;
      }

      jobs.push({
        externalId: extId,
        source: 'adzuna_ca',
        sourceLabel: 'Adzuna Canada',
        title: r.title,
        company: r.company?.display_name || 'Canadian Employer',
        locationRaw: r.location?.display_name || 'Canada',
        url: r.redirect_url,
        description: r.description || '',
        salaryText,
        postedAt: r.created || null,
      });
    }
  }

  return jobs;
}

async function fetchJoobleCanada(): Promise<RawJobListing[]> {
  const apiKey = process.env.JOOBLE_API_KEY;
  if (!apiKey) return [];

  const jobs: RawJobListing[] = [];
  const seen = new Set<string>();

  for (const keywords of ['cybersecurity', 'project manager']) {
    const res = await fetch(`https://jooble.org/api/${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keywords, location: 'Canada', page: 1 }),
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) throw new Error(`Jooble CA HTTP ${res.status}`);

    const data = (await res.json()) as {
      jobs?: Array<{
        id?: string | number;
        title?: string;
        company?: string;
        location?: string;
        snippet?: string;
        salary?: string;
        link?: string;
        updated?: string;
      }>;
    };

    for (const r of data.jobs || []) {
      if (!r.title || !r.link) continue;
      const extId = String(r.id || r.link);
      if (seen.has(extId)) continue;
      seen.add(extId);

      jobs.push({
        externalId: extId,
        source: 'jooble_ca',
        sourceLabel: 'Jooble Canada',
        title: r.title,
        company: r.company || 'Canadian Employer',
        locationRaw: r.location || 'Canada',
        url: r.link,
        description: r.snippet || '',
        salaryText: r.salary || null,
        postedAt: r.updated || null,
      });
    }
  }

  return jobs;
}

export async function fetchOptionalAggregatorJobs(): Promise<{
  jobs: RawJobListing[];
  errors: string[];
  activeCount: number;
}> {
  const jobs: RawJobListing[] = [];
  const errors: string[] = [];
  let activeCount = 0;

  const tasks: Array<Promise<RawJobListing[]>> = [];
  if (process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY) {
    activeCount++;
    tasks.push(fetchAdzunaCanada());
  }
  if (process.env.JOOBLE_API_KEY) {
    activeCount++;
    tasks.push(fetchJoobleCanada());
  }

  const settled = await Promise.allSettled(tasks);
  for (const res of settled) {
    if (res.status === 'fulfilled') jobs.push(...res.value);
    else errors.push(`Aggregator: ${res.reason instanceof Error ? res.reason.message : String(res.reason)}`);
  }

  return { jobs, errors, activeCount };
}
