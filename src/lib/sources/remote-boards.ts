import type { RawJobListing } from '../types';

async function fetchJobicyCanada(): Promise<RawJobListing[]> {
  const res = await fetch('https://jobicy.com/api/v2/remote-jobs?count=50&geo=canada', {
    headers: { 'User-Agent': 'CanadaJobRadar/1.0' },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Jobicy HTTP ${res.status}`);

  const data = (await res.json()) as {
    jobs?: Array<{
      id: number | string;
      url?: string;
      jobTitle?: string;
      companyName?: string;
      jobGeo?: string;
      jobExcerpt?: string;
      pubDate?: string;
      annualSalaryMin?: string;
      annualSalaryMax?: string;
      salaryCurrency?: string;
    }>;
  };

  return (data.jobs || [])
    .filter((j) => j.jobTitle && j.url)
    .map((j) => {
      let salaryText: string | null = null;
      if (j.annualSalaryMin && j.annualSalaryMax) {
        salaryText = `${j.salaryCurrency || 'CAD'} ${j.annualSalaryMin} - ${j.annualSalaryMax}`;
      }
      return {
        externalId: String(j.id),
        source: 'jobicy_ca',
        sourceLabel: 'Jobicy Canada',
        title: j.jobTitle!,
        company: j.companyName || 'Remote Employer',
        locationRaw: j.jobGeo ? `Remote (${j.jobGeo})` : 'Remote (Canada)',
        url: j.url!,
        description: j.jobExcerpt || '',
        salaryText,
        postedAt: j.pubDate ? new Date(j.pubDate).toISOString() : null,
        workModeHint: 'remote' as const,
      };
    });
}

async function fetchRemotive(): Promise<RawJobListing[]> {
  const res = await fetch('https://remotive.com/api/remote-jobs?limit=150', {
    headers: { 'User-Agent': 'CanadaJobRadar/1.0' },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Remotive HTTP ${res.status}`);

  const data = (await res.json()) as {
    jobs?: Array<{
      id: number | string;
      url?: string;
      title?: string;
      company_name?: string;
      candidate_required_location?: string;
      salary?: string;
      publication_date?: string;
      description?: string;
    }>;
  };

  return (data.jobs || [])
    .filter((j) => j.title && j.url)
    .map((j) => ({
      externalId: String(j.id),
      source: 'remotive',
      sourceLabel: 'Remotive',
      title: j.title!,
      company: j.company_name || 'Remote Employer',
      locationRaw: j.candidate_required_location
        ? `Remote (${j.candidate_required_location})`
        : 'Remote',
      url: j.url!,
      description: j.description?.slice(0, 16000) || '',
      salaryText: j.salary || null,
      postedAt: j.publication_date || null,
      workModeHint: 'remote' as const,
    }));
}

async function fetchHimalayas(): Promise<RawJobListing[]> {
  const res = await fetch('https://himalayas.app/jobs/api?limit=50', {
    headers: { 'User-Agent': 'CanadaJobRadar/1.0' },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Himalayas HTTP ${res.status}`);

  const data = (await res.json()) as {
    jobs?: Array<{
      guid?: string;
      applicationLink?: string;
      title?: string;
      companyName?: string;
      locationRestrictions?: string[];
      excerpt?: string;
      pubDate?: number;
      minSalary?: number;
      maxSalary?: number;
      currency?: string;
    }>;
  };

  return (data.jobs || [])
    .filter((j) => j.title && (j.applicationLink || j.guid))
    .map((j) => {
      const restrictions = (j.locationRestrictions || []).join(', ');
      const locationRaw = restrictions ? `Remote (${restrictions})` : 'Remote (Worldwide)';
      let salaryText: string | null = null;
      if (j.minSalary && j.maxSalary) {
        salaryText = `${j.currency || 'USD'} ${j.minSalary.toLocaleString()} - ${j.maxSalary.toLocaleString()}`;
      }
      return {
        externalId: j.guid || j.applicationLink!,
        source: 'himalayas',
        sourceLabel: 'Himalayas',
        title: j.title!,
        company: j.companyName || 'Remote Employer',
        locationRaw,
        url: j.applicationLink || j.guid!,
        description: j.excerpt || '',
        salaryText,
        postedAt: j.pubDate ? new Date(j.pubDate * 1000).toISOString() : null,
        workModeHint: 'remote' as const,
      };
    });
}

export async function fetchRemoteBoardJobs(): Promise<{ jobs: RawJobListing[]; errors: string[] }> {
  const jobs: RawJobListing[] = [];
  const errors: string[] = [];

  const settled = await Promise.allSettled([
    fetchJobicyCanada(),
    fetchRemotive(),
    fetchHimalayas(),
  ]);

  for (const res of settled) {
    if (res.status === 'fulfilled') {
      jobs.push(...res.value);
    } else {
      errors.push(`Remote board: ${res.reason instanceof Error ? res.reason.message : String(res.reason)}`);
    }
  }

  return { jobs, errors };
}
