'use client';

import { useEffect, useState } from 'react';
import {
  Award,
  Bookmark,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  ExternalLink,
  EyeOff,
  FileText,
  Gift,
  ListChecks,
  MapPin,
  RefreshCw,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import type { ExperienceLevel, JobRecord, JobUserStatus } from '@/lib/types';

interface JobDetailDrawerProps {
  job: JobRecord | null;
  onClose: () => void;
  onUpdateStatus: (job: JobRecord, nextStatus: JobUserStatus) => void;
  getExperienceBadge: (level: ExperienceLevel) => string | null;
  formatRelativeTime: (iso: string | null | undefined) => string;
}

export function JobDetailDrawer({
  job,
  onClose,
  onUpdateStatus,
  getExperienceBadge,
  formatRelativeTime,
}: JobDetailDrawerProps) {
  const [fullJob, setFullJob] = useState<JobRecord | null>(job);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showRaw, setShowRaw] = useState(false);

  useEffect(() => {
    if (!job) {
      setFullJob(null);
      return;
    }
    setFullJob(job);
    setShowRaw(false);
    setError(null);

    let cancelled = false;
    async function loadDetails() {
      setLoading(true);
      try {
        const res = await fetch(`/api/jobs/${job!.id}`, { cache: 'no-store' });
        const json = (await res.json()) as { job?: JobRecord; error?: string };
        if (!res.ok || !json.job) {
          throw new Error(json.error || 'Could not load full job details');
        }
        if (!cancelled) setFullJob(json.job);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load details');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadDetails();
    return () => {
      cancelled = true;
    };
  }, [job]);

  useEffect(() => {
    if (!job) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [job, onClose]);

  if (!job || !fullJob) return null;

  const details = fullJob.details;
  const isSaved = fullJob.userStatus === 'saved';
  const isApplied = fullJob.userStatus === 'applied';
  const expBadge = getExperienceBadge(fullJob.experienceLevel);

  const handleRefresh = async () => {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/jobs/${fullJob.id}?refresh=1`, { cache: 'no-store' });
      const json = (await res.json()) as { job?: JobRecord; error?: string };
      if (!res.ok || !json.job) throw new Error(json.error || 'Refresh failed');
      setFullJob(json.job);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Refresh failed');
    } finally {
      setLoading(false);
    }
  };

  const handleStatusClick = (nextStatus: JobUserStatus) => {
    const updated = { ...fullJob, userStatus: nextStatus };
    setFullJob(updated);
    onUpdateStatus(updated, nextStatus);
    if (nextStatus === 'dismissed') {
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/45 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={fullJob.title}
        className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl"
      >
        {/* Sticky Header */}
        <div className="border-b border-slate-200 px-5 py-4">
          <div className="mb-2 flex items-start justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {fullJob.category === 'cybersecurity' && (
                <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                  <Shield className="h-3 w-3" />
                  Cybersecurity
                </span>
              )}
              {fullJob.category === 'project_manager' && (
                <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                  <Briefcase className="h-3 w-3" />
                  Project Manager
                </span>
              )}
              {fullJob.category === 'both' && (
                <span className="inline-flex items-center gap-1 rounded-md bg-violet-50 px-2 py-0.5 text-[11px] font-medium text-violet-700">
                  <Shield className="h-3 w-3" />
                  Cyber + PM
                </span>
              )}
              {fullJob.workMode !== 'unknown' && (
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium capitalize text-slate-600">
                  {fullJob.workMode}
                </span>
              )}
              {expBadge && (
                <span className="rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-700">
                  {expBadge}
                </span>
              )}
              {fullJob.aiRelevanceScore !== null && (
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                  <Sparkles className="h-3 w-3" />
                  {fullJob.aiRelevanceScore}% fit
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleRefresh}
                disabled={loading}
                title="Re-fetch full job details"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close job details"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          <h2 className="text-lg font-semibold leading-snug text-slate-900">{fullJob.title}</h2>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
            <span className="font-semibold text-slate-800">{fullJob.company}</span>
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5 text-slate-400" />
              {fullJob.location}
            </span>
            {fullJob.salaryText && (
              <span className="font-semibold text-emerald-700">{fullJob.salaryText}</span>
            )}
            <span className="inline-flex items-center gap-1 text-slate-400">
              <Clock className="h-3 w-3" />
              {formatRelativeTime(fullJob.postedAt || fullJob.discoveredAt)}
            </span>
            <span className="text-slate-400">via {fullJob.sourceLabel}</span>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              {error} — you can still view the original listing directly via Apply below.
            </div>
          )}

          {loading && !details ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-indigo-600" />
                <span>Fetching full job posting &amp; separating requirements...</span>
              </div>
              <div className="h-36 animate-pulse rounded-2xl bg-indigo-50/70" />
              <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
              <div className="h-28 animate-pulse rounded-2xl bg-slate-100" />
            </div>
          ) : (
            <>
              {/* 1. Separated Requirements Section */}
              <section className="rounded-2xl border border-indigo-200/80 bg-indigo-50/40 p-4">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-950">
                    <ClipboardCheck className="h-4 w-4 text-indigo-600" />
                    Requirements Needed
                  </h3>
                  {details?.parsedBy === 'gemini' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-medium text-indigo-700 border border-indigo-100">
                      <Sparkles className="h-2.5 w-2.5" />
                      AI extracted
                    </span>
                  )}
                </div>

                {details && details.requirements.length > 0 ? (
                  <ul className="space-y-2">
                    {details.requirements.map((req, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 text-[13px] leading-relaxed text-slate-800"
                      >
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                        <span>{req}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs leading-relaxed text-slate-600">
                    The employer didn&apos;t list a separate requirements bullet list on this feed. Check the full description below or open the original posting for full qualification details.
                  </p>
                )}

                {/* Certifications & Clearances */}
                {details && details.certifications.length > 0 && (
                  <div className="mt-3.5 border-t border-indigo-200/60 pt-3">
                    <p className="mb-1.5 inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-indigo-900">
                      <Award className="h-3.5 w-3.5 text-indigo-600" />
                      Certifications &amp; Clearances
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {details.certifications.map((cert) => (
                        <span
                          key={cert}
                          className="rounded-md border border-indigo-200 bg-white px-2 py-0.5 text-xs font-medium text-indigo-800"
                        >
                          {cert}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Nice to Have */}
                {details && details.niceToHave.length > 0 && (
                  <div className="mt-3.5 border-t border-indigo-200/60 pt-3">
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                      Preferred / Nice to Have
                    </p>
                    <ul className="space-y-1.5">
                      {details.niceToHave.map((item, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2 text-xs leading-relaxed text-slate-700"
                        >
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>

              {/* 2. Role Overview */}
              {(details?.overview || fullJob.aiSummary || fullJob.descriptionSnippet) && (
                <section>
                  <h3 className="mb-1.5 text-sm font-semibold text-slate-900">Role Overview</h3>
                  <p className="text-[13px] leading-relaxed text-slate-700">
                    {details?.overview || fullJob.aiSummary || fullJob.descriptionSnippet}
                  </p>
                </section>
              )}

              {/* 3. Key Responsibilities */}
              {details && details.responsibilities.length > 0 && (
                <section>
                  <h3 className="mb-2 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                    <ListChecks className="h-4 w-4 text-slate-500" />
                    What You&apos;ll Do
                  </h3>
                  <ul className="space-y-2">
                    {details.responsibilities.map((item, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 text-[13px] leading-relaxed text-slate-700"
                      >
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {/* 4. Benefits & Compensation */}
              {details && details.benefits.length > 0 && (
                <section className="rounded-xl border border-emerald-200/70 bg-emerald-50/40 p-3.5">
                  <h3 className="mb-2 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-950">
                    <Gift className="h-4 w-4 text-emerald-600" />
                    Compensation &amp; Benefits
                  </h3>
                  <ul className="space-y-1.5">
                    {details.benefits.map((item, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 text-xs leading-relaxed text-emerald-950"
                      >
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {/* Tags */}
              {fullJob.tags.length > 0 && (
                <section>
                  <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Detected Skills &amp; Tags
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {fullJob.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </section>
              )}

              {/* 5. Full Original Posting (Expandable) */}
              {fullJob.fullDescription && fullJob.fullDescription.length > 80 && (
                <section className="rounded-xl border border-slate-200 bg-slate-50/70">
                  <button
                    type="button"
                    onClick={() => setShowRaw((v) => !v)}
                    className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-slate-700 hover:text-slate-900"
                  >
                    <span className="inline-flex items-center gap-2">
                      <FileText className="h-4 w-4 text-slate-500" />
                      Full Original Job Description
                    </span>
                    {showRaw ? (
                      <ChevronUp className="h-4 w-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-slate-400" />
                    )}
                  </button>
                  {showRaw && (
                    <div className="border-t border-slate-200 px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap text-slate-700">
                      {fullJob.fullDescription}
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </div>

        {/* Sticky Footer Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/90 px-5 py-3.5">
          <a
            href={fullJob.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-slate-800"
          >
            <span>Apply on {fullJob.sourceLabel}</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleStatusClick(isSaved ? 'new' : 'saved')}
              className={`inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                isSaved
                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Bookmark className={`h-3.5 w-3.5 ${isSaved ? 'fill-current' : ''}`} />
              <span>{isSaved ? 'Saved' : 'Save'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleStatusClick(isApplied ? 'new' : 'applied')}
              className={`inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                isApplied
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{isApplied ? 'Applied' : 'Mark Applied'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleStatusClick('dismissed')}
              title="Hide this listing"
              className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <EyeOff className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
