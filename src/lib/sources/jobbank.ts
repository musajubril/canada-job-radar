import * as cheerio from 'cheerio';
import type { RawJobListing } from '../types';

const JOBBANK_QUERIES = [
  'cybersecurity',
  'information security',
  'security analyst',
  'project manager',
  'IT project manager',
];

function parseJobBankDate(raw: string): string | null {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;
  const parsed = new Date(cleaned);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

async function fetchJobBankQuery(query: string): Promise<RawJobListing[]> {
  const url = `https://www.jobbank.gc.ca/jobsearch/jobsearch?searchstring=${encodeURIComponent(query)}&sort=D`;
  const res = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml',
      'Accept-Language': 'en-CA,en;q=0.9',
    },
    signal: AbortSignal.timeout(12000),
  });

  if (!res.ok) {
    throw new Error(`Job Bank HTTP ${res.status} for "${query}"`);
  }

  const html = await res.text();
  const $ = cheerio.load(html);
  const results: RawJobListing[] = [];

  $('article').each((_, el) => {
    const $el = $(el);
    const link = $el.find('a.resultJobItem').first();
    const rawHref = link.attr('href');
    if (!rawHref || !rawHref.includes('jobposting/')) return;

    const cleanPath = rawHref.split(';')[0].split('?')[0];
    const idMatch = cleanPath.match(/jobposting\/(\d+)/);
    const externalId = idMatch ? idMatch[1] : cleanPath;

    const title = $el.find('.noctitle').first().text().replace(/\s+/g, ' ').trim();
    if (!title) return;

    const company = $el.find('li.business').first().text().replace(/\s+/g, ' ').trim() || 'Canadian Employer';
    const locationClone = $el.find('li.location').first().clone();
    locationClone.find('.wb-inv').remove();
    const locationRaw = locationClone.text().replace(/\s+/g, ' ').trim() || 'Canada';

    const salaryClone = $el.find('li.salary').first().clone();
    salaryClone.find('.wb-inv').remove();
    const salaryText = salaryClone
      .text()
      .replace(/\bSalary\b/i, '')
      .replace(/\s+/g, ' ')
      .trim();

    const dateRaw = $el.find('li.date').first().text();

    results.push({
      externalId,
      source: 'jobbank',
      sourceLabel: 'Job Bank Canada',
      title,
      company,
      locationRaw,
      url: `https://www.jobbank.gc.ca${cleanPath}`,
      salaryText: salaryText || null,
      postedAt: parseJobBankDate(dateRaw),
    });
  });

  return results;
}

export async function fetchJobBankJobs(): Promise<{ jobs: RawJobListing[]; errors: string[] }> {
  const jobs: RawJobListing[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();

  const settled = await Promise.allSettled(JOBBANK_QUERIES.map((q) => fetchJobBankQuery(q)));

  for (const res of settled) {
    if (res.status === 'fulfilled') {
      for (const item of res.value) {
        if (!seen.has(item.externalId)) {
          seen.add(item.externalId);
          jobs.push(item);
        }
      }
    } else {
      errors.push(`Job Bank: ${res.reason instanceof Error ? res.reason.message : String(res.reason)}`);
    }
  }

  return { jobs, errors };
}
