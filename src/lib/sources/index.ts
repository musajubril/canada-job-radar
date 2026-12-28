import type { RawJobListing, SourceStatus } from '../types';
import { ATS_BOARDS, fetchAtsBoardJobs } from './ats-boards';
import { fetchJobBankJobs } from './jobbank';
import { fetchRemoteBoardJobs } from './remote-boards';
import { fetchOptionalAggregatorJobs } from './aggregators';

export function getSourcesStatus(): SourceStatus[] {
  return [
    {
      id: 'jobbank',
      name: 'Government of Canada Job Bank',
      type: 'government',
      enabled: true,
    },
    {
      id: 'ats_boards',
      name: `${ATS_BOARDS.length} Direct Employer ATS Boards (1Password, Wealthsimple, Cohere, Okta, Cloudflare, etc.)`,
      type: 'ats',
      enabled: true,
    },
    {
      id: 'remote_boards',
      name: 'Jobicy Canada, Remotive & Himalayas',
      type: 'remote_board',
      enabled: true,
    },
    {
      id: 'adzuna_ca',
      name: 'Adzuna Canada (Indeed / Monster / Workopolis)',
      type: 'aggregator',
      enabled: Boolean(process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY),
      requiresKey: 'ADZUNA_APP_ID + ADZUNA_APP_KEY',
    },
    {
      id: 'jooble_ca',
      name: 'Jooble Canada',
      type: 'aggregator',
      enabled: Boolean(process.env.JOOBLE_API_KEY),
      requiresKey: 'JOOBLE_API_KEY',
    },
  ];
}

export async function fetchAllSources(): Promise<{
  jobs: RawJobListing[];
  sourcesChecked: number;
  errors: string[];
}> {
  const [jobBank, ats, remote, aggregators] = await Promise.all([
    fetchJobBankJobs(),
    fetchAtsBoardJobs(),
    fetchRemoteBoardJobs(),
    fetchOptionalAggregatorJobs(),
  ]);

  const sourcesChecked = 1 + ATS_BOARDS.length + 3 + aggregators.activeCount;
  const jobs = [...jobBank.jobs, ...ats.jobs, ...remote.jobs, ...aggregators.jobs];
  const errors = [...jobBank.errors, ...ats.errors, ...remote.errors, ...aggregators.errors];

  return { jobs, sourcesChecked, errors };
}
