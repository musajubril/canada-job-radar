import type { RawJobListing, WorkMode } from '../types';

interface AtsBoard {
  provider: 'greenhouse' | 'ashby' | 'lever';
  slug: string;
  company: string;
}

// Verified active Canadian & Canada-hiring cybersecurity and tech employers
export const ATS_BOARDS: AtsBoard[] = [
  // Major Canadian HQ tech & security companies
  { provider: 'ashby', slug: '1password', company: '1Password' },
  { provider: 'ashby', slug: 'wealthsimple', company: 'Wealthsimple' },
  { provider: 'ashby', slug: 'cohere', company: 'Cohere' },
  { provider: 'ashby', slug: 'koho', company: 'KOHO' },
  { provider: 'greenhouse', slug: 'tailscale', company: 'Tailscale' },
  { provider: 'greenhouse', slug: 'geotab', company: 'Geotab' },
  { provider: 'greenhouse', slug: 'hootsuite', company: 'Hootsuite' },
  { provider: 'greenhouse', slug: 'd2l', company: 'D2L' },

  // Top Cybersecurity employers hiring in Canada
  { provider: 'greenhouse', slug: 'okta', company: 'Okta' },
  { provider: 'greenhouse', slug: 'cloudflare', company: 'Cloudflare' },
  { provider: 'greenhouse', slug: 'zscaler', company: 'Zscaler' },
  { provider: 'greenhouse', slug: 'elastic', company: 'Elastic' },
  { provider: 'greenhouse', slug: 'rubrik', company: 'Rubrik' },
  { provider: 'greenhouse', slug: 'huntress', company: 'Huntress' },
  { provider: 'greenhouse', slug: 'keepersecurity', company: 'Keeper Security' },
  { provider: 'greenhouse', slug: 'recordedfuture', company: 'Recorded Future' },
  { provider: 'greenhouse', slug: 'bitwarden', company: 'Bitwarden' },
  { provider: 'ashby', slug: 'vanta', company: 'Vanta' },
  { provider: 'ashby', slug: 'drata', company: 'Drata' },
  { provider: 'ashby', slug: 'snyk', company: 'Snyk' },

  // Major Tech employers with large Canadian hubs (Toronto, Vancouver, Montreal, Ottawa)
  { provider: 'greenhouse', slug: 'datadog', company: 'Datadog' },
  { provider: 'greenhouse', slug: 'gitlab', company: 'GitLab' },
  { provider: 'greenhouse', slug: 'stripe', company: 'Stripe' },
  { provider: 'greenhouse', slug: 'mongodb', company: 'MongoDB' },
  { provider: 'greenhouse', slug: 'coinbase', company: 'Coinbase' },
  { provider: 'greenhouse', slug: 'affirm', company: 'Affirm' },
  { provider: 'greenhouse', slug: 'instacart', company: 'Instacart' },
  { provider: 'greenhouse', slug: 'pinterest', company: 'Pinterest' },
  { provider: 'greenhouse', slug: 'dropbox', company: 'Dropbox' },
  { provider: 'greenhouse', slug: 'twilio', company: 'Twilio' },
  { provider: 'greenhouse', slug: 'samsara', company: 'Samsara' },
  { provider: 'ashby', slug: 'supabase', company: 'Supabase' },
  { provider: 'lever', slug: 'palantir', company: 'Palantir' },
];

async function fetchGreenhouseBoard(board: AtsBoard): Promise<RawJobListing[]> {
  const res = await fetch(
    `https://boards-api.greenhouse.io/v1/boards/${board.slug}/jobs`,
    {
      headers: { 'User-Agent': 'CanadaJobRadar/1.0' },
      signal: AbortSignal.timeout(10000),
    }
  );
  if (!res.ok) throw new Error(`Greenhouse ${board.slug} HTTP ${res.status}`);

  const data = (await res.json()) as {
    jobs?: Array<{
      id: number | string;
      title?: string;
      absolute_url?: string;
      updated_at?: string;
      first_published?: string;
      location?: { name?: string };
      departments?: Array<{ name?: string }>;
    }>;
  };

  return (data.jobs || [])
    .filter((j) => j.title && j.absolute_url)
    .map((j) => {
      const dept = (j.departments || []).map((d) => d.name).filter(Boolean).join(', ');
      return {
        externalId: `${board.slug}-${j.id}`,
        source: `greenhouse:${board.slug}`,
        sourceLabel: `${board.company} Careers`,
        title: j.title!,
        company: board.company,
        locationRaw: j.location?.name || '',
        url: j.absolute_url!,
        description: dept ? `Department: ${dept}` : '',
        postedAt: j.first_published || j.updated_at || null,
      };
    });
}

async function fetchAshbyBoard(board: AtsBoard): Promise<RawJobListing[]> {
  const res = await fetch(
    `https://api.ashbyhq.com/posting-api/job-board/${board.slug}`,
    {
      headers: { 'User-Agent': 'CanadaJobRadar/1.0' },
      signal: AbortSignal.timeout(10000),
    }
  );
  if (!res.ok) throw new Error(`Ashby ${board.slug} HTTP ${res.status}`);

  const data = (await res.json()) as {
    jobs?: Array<{
      id: string;
      title?: string;
      location?: string;
      secondaryLocations?: Array<{ location?: string }>;
      isRemote?: boolean;
      workplaceType?: string;
      jobUrl?: string;
      publishedAt?: string;
      department?: string;
      team?: string;
      descriptionPlain?: string;
    }>;
  };

  return (data.jobs || [])
    .filter((j) => j.title && j.jobUrl)
    .map((j) => {
      const locs = [
        j.location,
        ...(j.secondaryLocations || []).map((s) => s.location),
      ]
        .filter(Boolean)
        .join(' | ');

      let workModeHint: WorkMode = 'unknown';
      const wp = (j.workplaceType || '').toLowerCase();
      if (wp.includes('remote') || j.isRemote) workModeHint = 'remote';
      else if (wp.includes('hybrid')) workModeHint = 'hybrid';
      else if (wp.includes('onsite') || wp.includes('on-site')) workModeHint = 'onsite';

      return {
        externalId: `${board.slug}-${j.id}`,
        source: `ashby:${board.slug}`,
        sourceLabel: `${board.company} Careers`,
        title: j.title!,
        company: board.company,
        locationRaw: locs || (j.isRemote ? 'Remote' : ''),
        url: j.jobUrl!,
        description:
          j.descriptionPlain?.slice(0, 16000) ||
          [j.department, j.team].filter(Boolean).join(' - '),
        postedAt: j.publishedAt || null,
        workModeHint,
      };
    });
}

async function fetchLeverBoard(board: AtsBoard): Promise<RawJobListing[]> {
  const res = await fetch(
    `https://api.lever.co/v0/postings/${board.slug}?mode=json`,
    {
      headers: { 'User-Agent': 'CanadaJobRadar/1.0' },
      signal: AbortSignal.timeout(10000),
    }
  );
  if (!res.ok) throw new Error(`Lever ${board.slug} HTTP ${res.status}`);

  const items = (await res.json()) as Array<{
    id: string;
    text?: string;
    hostedUrl?: string;
    createdAt?: number;
    workplaceType?: string;
    categories?: { location?: string; allLocations?: string[]; department?: string; team?: string };
    descriptionPlain?: string;
  }>;

  if (!Array.isArray(items)) return [];

  return items
    .filter((j) => j.text && j.hostedUrl)
    .map((j) => {
      const locs = [
        j.categories?.location,
        ...(j.categories?.allLocations || []),
      ]
        .filter(Boolean)
        .join(' | ');

      let workModeHint: WorkMode = 'unknown';
      const wp = (j.workplaceType || '').toLowerCase();
      if (wp.includes('remote')) workModeHint = 'remote';
      else if (wp.includes('hybrid')) workModeHint = 'hybrid';
      else if (wp.includes('on-site') || wp.includes('onsite')) workModeHint = 'onsite';

      return {
        externalId: `${board.slug}-${j.id}`,
        source: `lever:${board.slug}`,
        sourceLabel: `${board.company} Careers`,
        title: j.text!,
        company: board.company,
        locationRaw: locs,
        url: j.hostedUrl!,
        description:
          j.descriptionPlain?.slice(0, 16000) ||
          [j.categories?.department, j.categories?.team].filter(Boolean).join(' - '),
        postedAt: j.createdAt ? new Date(j.createdAt).toISOString() : null,
        workModeHint,
      };
    });
}

async function runPool<T, R>(items: T[], concurrency: number, fn: (item: T) => Promise<R>) {
  const results: Array<PromiseSettledResult<R>> = [];
  let idx = 0;

  async function worker() {
    while (idx < items.length) {
      const current = idx++;
      try {
        const value = await fn(items[current]);
        results[current] = { status: 'fulfilled', value };
      } catch (reason) {
        results[current] = { status: 'rejected', reason };
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
  return results;
}

export async function fetchAtsBoardJobs(): Promise<{ jobs: RawJobListing[]; errors: string[] }> {
  const jobs: RawJobListing[] = [];
  const errors: string[] = [];

  const settled = await runPool(ATS_BOARDS, 8, async (board) => {
    if (board.provider === 'greenhouse') return fetchGreenhouseBoard(board);
    if (board.provider === 'ashby') return fetchAshbyBoard(board);
    return fetchLeverBoard(board);
  });

  for (const res of settled) {
    if (res.status === 'fulfilled') {
      jobs.push(...res.value);
    } else {
      errors.push(`ATS: ${res.reason instanceof Error ? res.reason.message : String(res.reason)}`);
    }
  }

  return { jobs, errors };
}
