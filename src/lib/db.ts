import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';
import { createClient, type Client as LibsqlClient } from '@libsql/client';
import type {
  CanadianProvince,
  ExperienceLevel,
  JobQueryFilters,
  JobRecord,
  JobStructuredDetails,
  JobUserStatus,
  PushSubscriptionRecord,
  RoleCategory,
  ScanRunRecord,
  WorkMode,
} from './types';

type DriverKind = 'postgres' | 'libsql';

interface DbHandle {
  kind: DriverKind;
  pg?: ReturnType<typeof neon>;
  libsql?: LibsqlClient;
}

let _db: DbHandle | null = null;
let _schemaReady = false;

function getPostgresUrl(): string {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
  return url.startsWith('postgres://') || url.startsWith('postgresql://') ? url : '';
}

export function getDatabaseKind(): DriverKind {
  return getPostgresUrl() ? 'postgres' : 'libsql';
}

function getHandle(): DbHandle {
  if (_db) return _db;

  const pgUrl = getPostgresUrl();
  if (pgUrl) {
    _db = {
      kind: 'postgres',
      pg: neon(pgUrl),
    };
    return _db;
  }

  const tursoUrl = process.env.TURSO_DATABASE_URL || process.env.DATABASE_URL;
  let url = tursoUrl && tursoUrl.trim().length > 0 ? tursoUrl.trim() : '';

  if (!url) {
    const dataDir = process.env.VERCEL
      ? '/tmp/canada-job-radar-data'
      : path.join(process.cwd(), '.data');
    mkdirSync(dataDir, { recursive: true });
    url = `file:${path.join(dataDir, 'jobs.db')}`;
  }

  _db = {
    kind: 'libsql',
    libsql: createClient({
      url,
      authToken: process.env.TURSO_AUTH_TOKEN || undefined,
    }),
  };
  return _db;
}

async function execSql(sqlText: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
  const handle = getHandle();

  if (handle.kind === 'postgres' && handle.pg) {
    // Convert ? placeholders to $1, $2, ...
    let idx = 0;
    const pgSql = sqlText.replace(/\?/g, () => `$${++idx}`);
    const rows = await handle.pg.query(pgSql, params);
    return rows as Record<string, unknown>[];
  }

  if (handle.libsql) {
    const res = await handle.libsql.execute({
      sql: sqlText,
      args: params as Array<string | number | null | Uint8Array>,
    });
    return res.rows.map((row) => {
      const obj: Record<string, unknown> = {};
      for (let i = 0; i < res.columns.length; i++) {
        obj[res.columns[i]] = row[i];
      }
      return obj;
    });
  }

  throw new Error('Database client is not initialized');
}

export async function ensureSchema(): Promise<void> {
  if (_schemaReady) return;

  await execSql(`
    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY,
      fingerprint TEXT UNIQUE NOT NULL,
      external_id TEXT NOT NULL,
      source TEXT NOT NULL,
      source_label TEXT NOT NULL,
      title TEXT NOT NULL,
      company TEXT NOT NULL,
      category TEXT NOT NULL,
      experience_level TEXT NOT NULL DEFAULT 'unspecified',
      location TEXT NOT NULL,
      province TEXT NOT NULL,
      work_mode TEXT NOT NULL,
      salary_text TEXT,
      url TEXT NOT NULL,
      description_snippet TEXT NOT NULL DEFAULT '',
      full_description TEXT,
      details_json TEXT,
      ai_summary TEXT,
      ai_relevance_score INTEGER,
      tags_json TEXT NOT NULL DEFAULT '[]',
      posted_at TEXT,
      discovered_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      user_status TEXT NOT NULL DEFAULT 'new',
      notes TEXT
    )
  `);

  await execSql(`
    CREATE TABLE IF NOT EXISTS scan_runs (
      id TEXT PRIMARY KEY,
      trigger_type TEXT NOT NULL,
      execution_id TEXT UNIQUE,
      started_at TEXT NOT NULL,
      finished_at TEXT,
      status TEXT NOT NULL,
      sources_checked INTEGER NOT NULL DEFAULT 0,
      total_fetched INTEGER NOT NULL DEFAULT 0,
      new_jobs_count INTEGER NOT NULL DEFAULT 0,
      updated_jobs_count INTEGER NOT NULL DEFAULT 0,
      ai_enriched_count INTEGER NOT NULL DEFAULT 0,
      push_sent_count INTEGER NOT NULL DEFAULT 0,
      errors_json TEXT NOT NULL DEFAULT '[]'
    )
  `);

  await execSql(`
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      endpoint TEXT PRIMARY KEY,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      user_agent TEXT,
      created_at TEXT NOT NULL
    )
  `);

  // Safe additive migrations for databases created before newer columns existed
  if (getHandle().kind === 'postgres') {
    await execSql(
      `ALTER TABLE jobs ADD COLUMN IF NOT EXISTS experience_level TEXT NOT NULL DEFAULT 'unspecified'`
    );
    await execSql(`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS full_description TEXT`);
    await execSql(`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS details_json TEXT`);
  } else {
    for (const ddl of [
      `ALTER TABLE jobs ADD COLUMN experience_level TEXT NOT NULL DEFAULT 'unspecified'`,
      `ALTER TABLE jobs ADD COLUMN full_description TEXT`,
      `ALTER TABLE jobs ADD COLUMN details_json TEXT`,
    ]) {
      try {
        await execSql(ddl);
      } catch {
        // Column already exists
      }
    }
  }

  await execSql(`CREATE INDEX IF NOT EXISTS idx_jobs_discovered_at ON jobs (discovered_at)`);
  await execSql(`CREATE INDEX IF NOT EXISTS idx_jobs_category ON jobs (category)`);
  await execSql(`CREATE INDEX IF NOT EXISTS idx_jobs_experience_level ON jobs (experience_level)`);
  await execSql(`CREATE INDEX IF NOT EXISTS idx_jobs_province ON jobs (province)`);
  await execSql(`CREATE INDEX IF NOT EXISTS idx_jobs_user_status ON jobs (user_status)`);

  _schemaReady = true;
}

function mapJobRow(row: Record<string, unknown>, includeFull = false): JobRecord {
  let tags: string[] = [];
  try {
    tags = JSON.parse(String(row.tags_json || '[]'));
  } catch {
    tags = [];
  }

  let details: JobStructuredDetails | null | undefined = undefined;
  if (includeFull) {
    if (row.details_json) {
      try {
        details = JSON.parse(String(row.details_json)) as JobStructuredDetails;
      } catch {
        details = null;
      }
    } else {
      details = null;
    }
  }

  return {
    id: String(row.id),
    fingerprint: String(row.fingerprint),
    externalId: String(row.external_id),
    source: String(row.source),
    sourceLabel: String(row.source_label),
    title: String(row.title),
    company: String(row.company),
    category: String(row.category) as RoleCategory,
    experienceLevel: String(row.experience_level || 'unspecified') as ExperienceLevel,
    location: String(row.location),
    province: String(row.province) as CanadianProvince,
    workMode: String(row.work_mode) as WorkMode,
    salaryText: row.salary_text ? String(row.salary_text) : null,
    url: String(row.url),
    descriptionSnippet: String(row.description_snippet || ''),
    ...(includeFull
      ? {
          fullDescription: row.full_description ? String(row.full_description) : null,
          details,
        }
      : {}),
    aiSummary: row.ai_summary ? String(row.ai_summary) : null,
    aiRelevanceScore:
      row.ai_relevance_score !== null && row.ai_relevance_score !== undefined
        ? Number(row.ai_relevance_score)
        : null,
    tags,
    postedAt: row.posted_at ? String(row.posted_at) : null,
    discoveredAt: String(row.discovered_at),
    lastSeenAt: String(row.last_seen_at),
    userStatus: String(row.user_status || 'new') as JobUserStatus,
    notes: row.notes ? String(row.notes) : null,
  };
}

export async function getExistingFingerprints(fingerprints: string[]): Promise<Set<string>> {
  await ensureSchema();
  if (fingerprints.length === 0) return new Set();

  const existing = new Set<string>();
  const chunkSize = 80;

  for (let i = 0; i < fingerprints.length; i += chunkSize) {
    const chunk = fingerprints.slice(i, i + chunkSize);
    const placeholders = chunk.map(() => '?').join(', ');
    const rows = await execSql(
      `SELECT fingerprint FROM jobs WHERE fingerprint IN (${placeholders})`,
      chunk
    );
    for (const r of rows) {
      existing.add(String(r.fingerprint));
    }
  }

  return existing;
}

export async function upsertJobs(
  jobs: Array<{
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
    aiSummary?: string | null;
    aiRelevanceScore?: number | null;
    tags: string[];
    postedAt: string | null;
  }>
): Promise<{ inserted: JobRecord[]; updatedCount: number }> {
  await ensureSchema();
  const now = new Date().toISOString();
  const existing = await getExistingFingerprints(jobs.map((j) => j.fingerprint));
  const inserted: JobRecord[] = [];
  let updatedCount = 0;

  for (const job of jobs) {
    const isExisting = existing.has(job.fingerprint);

    if (isExisting) {
      await execSql(
        `UPDATE jobs
         SET last_seen_at = ?,
             experience_level = CASE WHEN ? != 'unspecified' THEN ? ELSE experience_level END,
             salary_text = COALESCE(?, salary_text),
             full_description = COALESCE(full_description, ?),
             ai_summary = COALESCE(?, ai_summary),
             ai_relevance_score = COALESCE(?, ai_relevance_score),
             url = ?
         WHERE fingerprint = ?`,
        [
          now,
          job.experienceLevel,
          job.experienceLevel,
          job.salaryText,
          job.fullDescription ?? null,
          job.aiSummary ?? null,
          job.aiRelevanceScore ?? null,
          job.url,
          job.fingerprint,
        ]
      );
      updatedCount++;
    } else {
      try {
        await execSql(
          `INSERT INTO jobs (
            id, fingerprint, external_id, source, source_label, title, company,
            category, experience_level, location, province, work_mode, salary_text, url,
            description_snippet, full_description, ai_summary, ai_relevance_score, tags_json,
            posted_at, discovered_at, last_seen_at, user_status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new')`,
          [
            job.id,
            job.fingerprint,
            job.externalId,
            job.source,
            job.sourceLabel,
            job.title,
            job.company,
            job.category,
            job.experienceLevel,
            job.location,
            job.province,
            job.workMode,
            job.salaryText,
            job.url,
            job.descriptionSnippet,
            job.fullDescription ?? null,
            job.aiSummary ?? null,
            job.aiRelevanceScore ?? null,
            JSON.stringify(job.tags),
            job.postedAt,
            now,
            now,
          ]
        );
        existing.add(job.fingerprint);
        inserted.push({
          ...job,
          aiSummary: job.aiSummary ?? null,
          aiRelevanceScore: job.aiRelevanceScore ?? null,
          discoveredAt: now,
          lastSeenAt: now,
          userStatus: 'new',
          notes: null,
        });
      } catch (err) {
        // Ignore race-condition duplicate inserts
        console.error('Duplicate insert skipped:', job.fingerprint, err);
      }
    }
  }

  return { inserted, updatedCount };
}

export async function listJobs(filters: JobQueryFilters = {}): Promise<{
  jobs: JobRecord[];
  counts: {
    all: number;
    cybersecurity: number;
    project_manager: number;
    saved: number;
    applied: number;
    newSince: number;
  };
}> {
  await ensureSchema();

  const where: string[] = [];
  const params: unknown[] = [];

  if (filters.status === 'saved') {
    where.push(`user_status = 'saved'`);
  } else if (filters.status === 'applied') {
    where.push(`user_status = 'applied'`);
  } else if (filters.status === 'dismissed') {
    where.push(`user_status = 'dismissed'`);
  } else if (filters.status !== 'all') {
    where.push(`user_status != 'dismissed'`);
  }

  if (filters.category === 'cybersecurity') {
    where.push(`(category = 'cybersecurity' OR category = 'both')`);
  } else if (filters.category === 'project_manager') {
    where.push(`(category = 'project_manager' OR category = 'both')`);
  }

  if (filters.experienceLevel && filters.experienceLevel !== 'all') {
    where.push(`experience_level = ?`);
    params.push(filters.experienceLevel);
  }

  if (filters.province && filters.province !== 'ALL') {
    where.push(`province = ?`);
    params.push(filters.province);
  }

  if (filters.workMode && filters.workMode !== 'all') {
    where.push(`work_mode = ?`);
    params.push(filters.workMode);
  }

  if (filters.since) {
    where.push(`discovered_at > ?`);
    params.push(filters.since);
  }

  if (filters.q && filters.q.trim().length > 0) {
    const pattern = `%${filters.q.trim().toLowerCase()}%`;
    where.push(
      `(LOWER(title) LIKE ? OR LOWER(company) LIKE ? OR LOWER(location) LIKE ? OR LOWER(tags_json) LIKE ?)`
    );
    params.push(pattern, pattern, pattern, pattern);
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const limit = Math.min(Math.max(filters.limit || 200, 1), 500);

  const rows = await execSql(
    `SELECT * FROM jobs ${whereClause}
     ORDER BY discovered_at DESC, COALESCE(posted_at, discovered_at) DESC
     LIMIT ?`,
    [...params, limit]
  );

  // Aggregate counts across active (non-dismissed) jobs
  const countRows = await execSql(`
    SELECT
      COUNT(CASE WHEN user_status != 'dismissed' THEN 1 END) AS total_all,
      COUNT(CASE WHEN user_status != 'dismissed' AND (category = 'cybersecurity' OR category = 'both') THEN 1 END) AS total_cyber,
      COUNT(CASE WHEN user_status != 'dismissed' AND (category = 'project_manager' OR category = 'both') THEN 1 END) AS total_pm,
      COUNT(CASE WHEN user_status = 'saved' THEN 1 END) AS total_saved,
      COUNT(CASE WHEN user_status = 'applied' THEN 1 END) AS total_applied
    FROM jobs
  `);

  let newSince = 0;
  if (filters.since) {
    const newRows = await execSql(
      `SELECT COUNT(*) AS cnt FROM jobs WHERE user_status != 'dismissed' AND discovered_at > ?`,
      [filters.since]
    );
    newSince = Number(newRows[0]?.cnt || 0);
  }

  const c = countRows[0] || {};
  return {
    jobs: rows.map((r) => mapJobRow(r)),
    counts: {
      all: Number(c.total_all || 0),
      cybersecurity: Number(c.total_cyber || 0),
      project_manager: Number(c.total_pm || 0),
      saved: Number(c.total_saved || 0),
      applied: Number(c.total_applied || 0),
      newSince,
    },
  };
}

export async function getJobById(id: string): Promise<JobRecord | null> {
  await ensureSchema();
  const rows = await execSql(`SELECT * FROM jobs WHERE id = ? LIMIT 1`, [id]);
  return rows[0] ? mapJobRow(rows[0], true) : null;
}

export async function saveJobDetails(
  id: string,
  fullDescription: string | null,
  details: JobStructuredDetails
): Promise<JobRecord | null> {
  await ensureSchema();
  await execSql(
    `UPDATE jobs
     SET full_description = COALESCE(?, full_description),
         details_json = ?
     WHERE id = ?`,
    [fullDescription, JSON.stringify(details), id]
  );
  return getJobById(id);
}

export async function updateJobStatus(
  id: string,
  userStatus: JobUserStatus,
  notes?: string | null
): Promise<JobRecord | null> {
  await ensureSchema();

  if (notes !== undefined) {
    await execSql(`UPDATE jobs SET user_status = ?, notes = ? WHERE id = ?`, [
      userStatus,
      notes,
      id,
    ]);
  } else {
    await execSql(`UPDATE jobs SET user_status = ? WHERE id = ?`, [userStatus, id]);
  }

  const rows = await execSql(`SELECT * FROM jobs WHERE id = ?`, [id]);
  return rows[0] ? mapJobRow(rows[0]) : null;
}

export async function hasScanExecution(executionId: string): Promise<boolean> {
  await ensureSchema();
  const rows = await execSql(`SELECT id FROM scan_runs WHERE execution_id = ? LIMIT 1`, [
    executionId,
  ]);
  return rows.length > 0;
}

export async function createScanRun(run: ScanRunRecord): Promise<void> {
  await ensureSchema();
  await execSql(
    `INSERT INTO scan_runs (
      id, trigger_type, execution_id, started_at, finished_at, status,
      sources_checked, total_fetched, new_jobs_count, updated_jobs_count,
      ai_enriched_count, push_sent_count, errors_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      run.id,
      run.trigger,
      run.executionId,
      run.startedAt,
      run.finishedAt,
      run.status,
      run.sourcesChecked,
      run.totalFetched,
      run.newJobsCount,
      run.updatedJobsCount,
      run.aiEnrichedCount,
      run.pushSentCount,
      JSON.stringify(run.errors),
    ]
  );
}

export async function finishScanRun(run: ScanRunRecord): Promise<void> {
  await ensureSchema();
  await execSql(
    `UPDATE scan_runs
     SET finished_at = ?, status = ?, sources_checked = ?, total_fetched = ?,
         new_jobs_count = ?, updated_jobs_count = ?, ai_enriched_count = ?,
         push_sent_count = ?, errors_json = ?
     WHERE id = ?`,
    [
      run.finishedAt,
      run.status,
      run.sourcesChecked,
      run.totalFetched,
      run.newJobsCount,
      run.updatedJobsCount,
      run.aiEnrichedCount,
      run.pushSentCount,
      JSON.stringify(run.errors),
      run.id,
    ]
  );
}

export async function listRecentScanRuns(limit = 10): Promise<ScanRunRecord[]> {
  await ensureSchema();
  const rows = await execSql(
    `SELECT * FROM scan_runs ORDER BY started_at DESC LIMIT ?`,
    [limit]
  );

  return rows.map((r) => {
    let errors: string[] = [];
    try {
      errors = JSON.parse(String(r.errors_json || '[]'));
    } catch {
      errors = [];
    }
    return {
      id: String(r.id),
      trigger: String(r.trigger_type) as 'schedule' | 'manual',
      executionId: r.execution_id ? String(r.execution_id) : null,
      startedAt: String(r.started_at),
      finishedAt: r.finished_at ? String(r.finished_at) : null,
      status: String(r.status) as ScanRunRecord['status'],
      sourcesChecked: Number(r.sources_checked || 0),
      totalFetched: Number(r.total_fetched || 0),
      newJobsCount: Number(r.new_jobs_count || 0),
      updatedJobsCount: Number(r.updated_jobs_count || 0),
      aiEnrichedCount: Number(r.ai_enriched_count || 0),
      pushSentCount: Number(r.push_sent_count || 0),
      errors,
    };
  });
}

export async function savePushSubscription(sub: PushSubscriptionRecord): Promise<void> {
  await ensureSchema();
  const existing = await execSql(
    `SELECT endpoint FROM push_subscriptions WHERE endpoint = ?`,
    [sub.endpoint]
  );
  if (existing.length > 0) {
    await execSql(
      `UPDATE push_subscriptions SET p256dh = ?, auth = ?, user_agent = ? WHERE endpoint = ?`,
      [sub.p256dh, sub.auth, sub.userAgent, sub.endpoint]
    );
  } else {
    await execSql(
      `INSERT INTO push_subscriptions (endpoint, p256dh, auth, user_agent, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [sub.endpoint, sub.p256dh, sub.auth, sub.userAgent, sub.createdAt]
    );
  }
}

export async function deletePushSubscription(endpoint: string): Promise<void> {
  await ensureSchema();
  await execSql(`DELETE FROM push_subscriptions WHERE endpoint = ?`, [endpoint]);
}

export async function listPushSubscriptions(): Promise<PushSubscriptionRecord[]> {
  await ensureSchema();
  const rows = await execSql(`SELECT * FROM push_subscriptions ORDER BY created_at DESC`);
  return rows.map((r) => ({
    endpoint: String(r.endpoint),
    p256dh: String(r.p256dh),
    auth: String(r.auth),
    userAgent: r.user_agent ? String(r.user_agent) : null,
    createdAt: String(r.created_at),
  }));
}
