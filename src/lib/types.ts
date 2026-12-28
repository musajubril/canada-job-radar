export type RoleCategory = 'cybersecurity' | 'project_manager' | 'both';

export type WorkMode = 'remote' | 'hybrid' | 'onsite' | 'unknown';

export type JobUserStatus = 'new' | 'saved' | 'applied' | 'dismissed';

export type ExperienceLevel =
  | 'intern'
  | 'entry'
  | 'mid'
  | 'senior'
  | 'lead'
  | 'executive'
  | 'unspecified';

export type CanadianProvince =
  | 'ON'
  | 'BC'
  | 'QC'
  | 'AB'
  | 'NS'
  | 'MB'
  | 'SK'
  | 'NB'
  | 'NL'
  | 'PE'
  | 'YT'
  | 'NT'
  | 'NU'
  | 'REMOTE_CA'
  | 'CA';

export interface RawJobListing {
  externalId: string;
  source: string;
  sourceLabel: string;
  title: string;
  company: string;
  locationRaw: string;
  url: string;
  description?: string;
  salaryText?: string | null;
  postedAt?: string | null;
  workModeHint?: WorkMode;
}

export interface JobStructuredDetails {
  overview: string;
  requirements: string[];
  niceToHave: string[];
  responsibilities: string[];
  certifications: string[];
  benefits: string[];
  parsedBy: 'gemini' | 'heuristic';
  parsedAt: string;
}

export interface JobRecord {
  id: string;
  fingerprint: string;
  externalId: string;
  source: string;
  sourceLabel: string;
  title: string;
  company: string;
  category: RoleCategory;
  experienceLevel: ExperienceLevel;
  location: string;
  province: CanadianProvince;
  workMode: WorkMode;
  salaryText: string | null;
  url: string;
  descriptionSnippet: string;
  fullDescription?: string | null;
  details?: JobStructuredDetails | null;
  aiSummary: string | null;
  aiRelevanceScore: number | null;
  tags: string[];
  postedAt: string | null;
  discoveredAt: string;
  lastSeenAt: string;
  userStatus: JobUserStatus;
  notes: string | null;
}

export interface ScanRunRecord {
  id: string;
  trigger: 'schedule' | 'manual';
  executionId: string | null;
  startedAt: string;
  finishedAt: string | null;
  status: 'running' | 'completed' | 'partial' | 'failed';
  sourcesChecked: number;
  totalFetched: number;
  newJobsCount: number;
  updatedJobsCount: number;
  aiEnrichedCount: number;
  pushSentCount: number;
  errors: string[];
}

export interface PushSubscriptionRecord {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string | null;
  createdAt: string;
}

export interface JobQueryFilters {
  category?: 'all' | 'cybersecurity' | 'project_manager';
  experienceLevel?: string;
  province?: string;
  workMode?: string;
  status?: 'active' | 'saved' | 'applied' | 'dismissed' | 'all';
  q?: string;
  since?: string;
  limit?: number;
}

export interface SourceStatus {
  id: string;
  name: string;
  type: 'government' | 'ats' | 'remote_board' | 'aggregator';
  enabled: boolean;
  requiresKey?: string;
}
