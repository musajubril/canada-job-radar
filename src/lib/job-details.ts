import * as cheerio from 'cheerio';
import { generateText } from 'ai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { z } from 'zod';
import { stripHtml } from './classifier';
import type { JobRecord, JobStructuredDetails } from './types';

const DetailsSchema = z.object({
  overview: z.string().default(''),
  requirements: z.array(z.string()).max(20).default([]),
  niceToHave: z.array(z.string()).max(15).default([]),
  responsibilities: z.array(z.string()).max(20).default([]),
  certifications: z.array(z.string()).max(12).default([]),
  benefits: z.array(z.string()).max(12).default([]),
});

function htmlToReadableText(html: string): string {
  const $ = cheerio.load(html);
  $('script, style, nav, footer, header, noscript, iframe, svg').remove();

  // Preserve block/list line breaks so sections & bullet points stay intact
  $('li').each((_, el) => {
    const t = $(el).text().replace(/\s+/g, ' ').trim();
    if (t) $(el).replaceWith(`\n• ${t}\n`);
  });
  $('h1, h2, h3, h4, h5, h6').each((_, el) => {
    const t = $(el).text().replace(/\s+/g, ' ').trim();
    if (t) $(el).replaceWith(`\n\n### ${t}\n`);
  });
  $('p, br, div, tr').each((_, el) => {
    if (el.tagName === 'br') {
      $(el).replaceWith('\n');
    }
  });

  const text = $.text()
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return text;
}

async function fetchGreenhouseDetail(source: string, externalId: string): Promise<string | null> {
  const slug = source.replace('greenhouse:', '');
  const prefix = `${slug}-`;
  const jobId = externalId.startsWith(prefix) ? externalId.slice(prefix.length) : externalId;
  if (!slug || !jobId) return null;

  const res = await fetch(
    `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs/${encodeURIComponent(jobId)}`,
    {
      headers: { 'User-Agent': 'CanadaJobRadar/1.0' },
      signal: AbortSignal.timeout(10000),
    }
  );
  if (!res.ok) return null;

  const data = (await res.json()) as { content?: string };
  if (!data.content) return null;

  // Greenhouse encodes HTML entities inside `content`
  const decoded = cheerio.load(data.content).text();
  return htmlToReadableText(decoded.includes('<') ? decoded : data.content);
}

async function fetchAshbyDetail(source: string, externalId: string): Promise<string | null> {
  const slug = source.replace('ashby:', '');
  const prefix = `${slug}-`;
  const jobId = externalId.startsWith(prefix) ? externalId.slice(prefix.length) : externalId;
  if (!slug || !jobId) return null;

  const res = await fetch(
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}`,
    {
      headers: { 'User-Agent': 'CanadaJobRadar/1.0' },
      signal: AbortSignal.timeout(12000),
    }
  );
  if (!res.ok) return null;

  const data = (await res.json()) as {
    jobs?: Array<{ id?: string; descriptionPlain?: string; descriptionHtml?: string }>;
  };
  const match = (data.jobs || []).find((j) => j.id === jobId);
  if (!match) return null;

  if (match.descriptionPlain && match.descriptionPlain.trim().length > 80) {
    return match.descriptionPlain.trim();
  }
  if (match.descriptionHtml) {
    return htmlToReadableText(match.descriptionHtml);
  }
  return null;
}

async function fetchLeverDetail(source: string, externalId: string): Promise<string | null> {
  const slug = source.replace('lever:', '');
  const prefix = `${slug}-`;
  const jobId = externalId.startsWith(prefix) ? externalId.slice(prefix.length) : externalId;
  if (!slug || !jobId) return null;

  const res = await fetch(
    `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}/${encodeURIComponent(jobId)}?mode=json`,
    {
      headers: { 'User-Agent': 'CanadaJobRadar/1.0' },
      signal: AbortSignal.timeout(10000),
    }
  );
  if (!res.ok) return null;

  const data = (await res.json()) as {
    descriptionPlain?: string;
    additionalPlain?: string;
    lists?: Array<{ text?: string; content?: string }>;
  };
  const sections: string[] = [];
  if (data.descriptionPlain) sections.push(data.descriptionPlain.trim());
  for (const list of data.lists || []) {
    if (list.text) sections.push(`### ${list.text}`);
    if (list.content) sections.push(htmlToReadableText(list.content));
  }
  if (data.additionalPlain) sections.push(data.additionalPlain.trim());
  const combined = sections.join('\n\n').trim();
  return combined.length > 80 ? combined : null;
}

async function fetchJobBankDetail(url: string): Promise<string | null> {
  const res = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml',
      'Accept-Language': 'en-CA,en;q=0.9',
    },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) return null;

  const html = await res.text();
  const $ = cheerio.load(html);

  // Extract Job Bank's structured posting container
  const main =
    $('.job-posting-detail-body').first().length > 0
      ? $('.job-posting-detail-body').first()
      : $('main').first().length > 0
        ? $('main').first()
        : $('body');

  main.find('script, style, nav, .wb-inv, .action-buttons, .job-posting-detail-apply').remove();
  const readable = htmlToReadableText(main.html() || '');
  return readable.length > 80 ? readable.slice(0, 18000) : null;
}

async function fetchGenericPageDetail(url: string): Promise<string | null> {
  const res = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml',
    },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) return null;
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('text/html')) return null;

  const html = await res.text();
  const $ = cheerio.load(html);
  const container =
    $('main').first().length > 0
      ? $('main').first()
      : $('article').first().length > 0
        ? $('article').first()
        : $('body');

  const readable = htmlToReadableText(container.html() || '');
  return readable.length > 120 ? readable.slice(0, 18000) : null;
}

export async function fetchFullJobDescription(
  job: JobRecord,
  forceRefresh = false
): Promise<string> {
  // Already have a rich description stored
  if (!forceRefresh && job.fullDescription && job.fullDescription.trim().length >= 900) {
    return job.fullDescription.trim();
  }

  try {
    let fetched: string | null = null;
    if (job.source.startsWith('greenhouse:')) {
      fetched = await fetchGreenhouseDetail(job.source, job.externalId);
    } else if (job.source.startsWith('ashby:')) {
      fetched = await fetchAshbyDetail(job.source, job.externalId);
    } else if (job.source.startsWith('lever:')) {
      fetched = await fetchLeverDetail(job.source, job.externalId);
    } else if (job.source === 'jobbank') {
      fetched = await fetchJobBankDetail(job.url);
    } else if (job.url) {
      fetched = await fetchGenericPageDetail(job.url);
    }

    if (fetched && (forceRefresh || fetched.trim().length > (job.fullDescription?.length || 0))) {
      return fetched.trim().slice(0, 20000);
    }
  } catch (err) {
    console.error(`Failed fetching full description for ${job.id}:`, err);
  }

  return (
    job.fullDescription?.trim() ||
    job.descriptionSnippet?.trim() ||
    job.aiSummary?.trim() ||
    ''
  );
}

function parseDetailsHeuristically(job: JobRecord, rawText: string): JobStructuredDetails {
  const text = rawText.includes('<') ? htmlToReadableText(rawText) : rawText;
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  type Bucket = 'overview' | 'requirements' | 'niceToHave' | 'responsibilities' | 'benefits';
  let bucket: Bucket = 'overview';

  const overviewLines: string[] = [];
  const requirements: string[] = [];
  const niceToHave: string[] = [];
  const responsibilities: string[] = [];
  const benefits: string[] = [];

  for (const line of lines) {
    const cleanHeading = line.replace(/^#+\s*/, '').replace(/:$/, '').trim();
    const isHeading = line.startsWith('###') || (cleanHeading.length < 65 && !line.startsWith('•'));

    if (isHeading) {
      if (
        /\b(nice\s+to\s+have|preferred|bonus|plus|asset|optional|desired|good\s+to\s+have)\b/i.test(
          cleanHeading
        )
      ) {
        bucket = 'niceToHave';
        continue;
      }
      if (
        /\b(requirement|qualification|what\s+you('ll|\s+will)?\s+bring|who\s+you\s+are|must\s+have|skills|experience\s+required|education|credentials|languages|security\s+and\s+safety|work\s+conditions|basic\s+qualifications|minimum\s+qualifications)\b/i.test(
          cleanHeading
        )
      ) {
        bucket = 'requirements';
        continue;
      }
      if (
        /\b(responsibilit|what\s+you('ll|\s+will)?\s+do|tasks|duties|your\s+role|in\s+this\s+role|day\s+to\s+day|key\s+deliverables)\b/i.test(
          cleanHeading
        )
      ) {
        bucket = 'responsibilities';
        continue;
      }
      if (
        /\b(benefit|perk|compensation|what\s+we\s+offer|why\s+join|rewards|total\s+rewards)\b/i.test(
          cleanHeading
        )
      ) {
        bucket = 'benefits';
        continue;
      }
    }

    const bullet = line.replace(/^[•\-*]\s*/, '').trim();
    if (!bullet) continue;

    if (bucket === 'requirements' && requirements.length < 18) {
      requirements.push(bullet);
    } else if (bucket === 'niceToHave' && niceToHave.length < 12) {
      niceToHave.push(bullet);
    } else if (bucket === 'responsibilities' && responsibilities.length < 18) {
      responsibilities.push(bullet);
    } else if (bucket === 'benefits' && benefits.length < 10) {
      benefits.push(bullet);
    } else if (overviewLines.length < 5) {
      overviewLines.push(bullet);
    }
  }

  const certMatches = new Set<string>();
  const certRegexes = [
    /\bCISSP\b/i,
    /\bCISM\b/i,
    /\bCISA\b/i,
    /\bSecurity\+\b/i,
    /\bOSCP\b/i,
    /\bCEH\b/i,
    /\bCCSP\b/i,
    /\bPMP\b/i,
    /\bCAPM\b/i,
    /\bCSM\b/i,
    /\bPRINCE2\b/i,
    /\bITIL\b/i,
    /\bReliability\s+Status\b/i,
    /\bSecret\s+Clearance\b/i,
    /\bTop\s+Secret\b/i,
  ];
  for (const re of certRegexes) {
    const m = text.match(re);
    if (m) certMatches.add(m[0]);
  }

  const overview =
    overviewLines.join(' ').slice(0, 600) ||
    job.aiSummary ||
    stripHtml(job.descriptionSnippet).slice(0, 500) ||
    `${job.title} at ${job.company} (${job.location}).`;

  return {
    overview,
    requirements,
    niceToHave,
    responsibilities,
    certifications: Array.from(certMatches),
    benefits,
    parsedBy: 'heuristic',
    parsedAt: new Date().toISOString(),
  };
}

export async function extractStructuredJobDetails(
  job: JobRecord,
  rawText: string
): Promise<JobStructuredDetails> {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!apiKey || rawText.trim().length < 100) {
    return parseDetailsHeuristically(job, rawText);
  }

  try {
    const google = createGoogleGenerativeAI({ apiKey });
    const modelId = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

    const prompt = [
      'Extract structured job details from the job posting text below and return ONLY valid JSON (no markdown fences, no commentary).',
      'Separate the job REQUIREMENTS clearly from responsibilities and nice-to-haves.',
      'Use ONLY facts present in the posting text; do not invent requirements or benefits.',
      'Return JSON with these exact keys:',
      '- "overview": string (2-3 crisp sentences summarizing the role, team, and scope)',
      '- "requirements": string[] (up to 15 concise bullet items for must-have skills, years of experience, education, languages, or clearances)',
      '- "niceToHave": string[] (up to 10 preferred/bonus qualifications if mentioned, else [])',
      '- "responsibilities": string[] (up to 12 concise bullet items describing day-to-day duties)',
      '- "certifications": string[] (explicit certifications or Canadian security clearances mentioned, e.g. "CISSP", "PMP", "Security+", "Reliability Status", else [])',
      '- "benefits": string[] (compensation, RRSP, health/dental, remote perks, vacation if mentioned, else [])',
      '',
      `Job Title: ${job.title}`,
      `Company: ${job.company}`,
      `Location: ${job.location}`,
      job.salaryText ? `Salary: ${job.salaryText}` : '',
      '',
      'Posting Text:',
      rawText.slice(0, 12000),
    ]
      .filter(Boolean)
      .join('\n');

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

    const parsed = DetailsSchema.safeParse(JSON.parse(cleaned));
    if (parsed.success) {
      return {
        ...parsed.data,
        overview:
          parsed.data.overview.trim() ||
          job.aiSummary ||
          `${job.title} at ${job.company} (${job.location}).`,
        parsedBy: 'gemini',
        parsedAt: new Date().toISOString(),
      };
    }
  } catch (err) {
    console.error('Gemini detail extraction failed, falling back to heuristic:', err);
  }

  return parseDetailsHeuristically(job, rawText);
}
