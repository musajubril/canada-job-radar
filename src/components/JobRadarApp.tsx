'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Bell,
  BellOff,
  Bookmark,
  Briefcase,
  Check,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  EyeOff,
  FileText,
  MapPin,
  Radar,
  RefreshCw,
  Search,
  Settings2,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import { JobDetailDrawer } from './JobDetailDrawer';
import type {
  ExperienceLevel,
  JobRecord,
  JobUserStatus,
  ScanRunRecord,
  SourceStatus,
} from '@/lib/types';

interface ApiMeta {
  database: 'postgres' | 'libsql';
  aiEnabled: boolean;
  pushConfigured: boolean;
  vapidPublicKey: string | null;
  sources: SourceStatus[];
  scheduleCadence: string;
}

interface JobsResponse {
  jobs: JobRecord[];
  counts: {
    all: number;
    cybersecurity: number;
    project_manager: number;
    saved: number;
    applied: number;
    newSince: number;
  };
  lastScan: ScanRunRecord | null;
  recentScans: ScanRunRecord[];
  meta: ApiMeta;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const EXPERIENCE_LEVELS: Array<{ value: 'all' | ExperienceLevel; label: string; badge?: string }> = [
  { value: 'all', label: 'All Experience Levels' },
  { value: 'intern', label: 'Intern / Co-op', badge: 'Intern / Co-op' },
  { value: 'entry', label: 'Entry / Junior', badge: 'Entry / Junior' },
  { value: 'mid', label: 'Mid-Level / Standard', badge: 'Mid-Level' },
  { value: 'senior', label: 'Senior', badge: 'Senior' },
  { value: 'lead', label: 'Lead / Staff / Principal', badge: 'Lead / Staff' },
  { value: 'executive', label: 'Director / Executive', badge: 'Director / Exec' },
];

function getExperienceBadge(level: ExperienceLevel): string | null {
  if (level === 'unspecified') return null;
  return EXPERIENCE_LEVELS.find((item) => item.value === level)?.badge || null;
}

const PROVINCES = [
  { code: 'ALL', label: 'All Canada' },
  { code: 'REMOTE_CA', label: 'Remote (Canada-wide)' },
  { code: 'ON', label: 'Ontario (ON)' },
  { code: 'BC', label: 'British Columbia (BC)' },
  { code: 'QC', label: 'Quebec (QC)' },
  { code: 'AB', label: 'Alberta (AB)' },
  { code: 'NS', label: 'Nova Scotia (NS)' },
  { code: 'MB', label: 'Manitoba (MB)' },
  { code: 'SK', label: 'Saskatchewan (SK)' },
  { code: 'NB', label: 'New Brunswick (NB)' },
  { code: 'NL', label: 'Newfoundland & Labrador (NL)' },
  { code: 'PE', label: 'Prince Edward Island (PE)' },
  { code: 'CA', label: 'Canada (General)' },
];

const LAST_VISIT_KEY = 'cjr_last_visited_at';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return 'Unknown';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 14) return `${days}d ago`;
  return date.toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });
}

type ActiveTab = 'all' | 'cybersecurity' | 'project_manager' | 'saved' | 'applied';

export function JobRadarApp() {
  const searchParams = useSearchParams();
  const initialCategory = searchParams.get('category');
  const initialNewOnly = searchParams.get('filter') === 'new';

  const [tab, setTab] = useState<ActiveTab>(
    initialCategory === 'cybersecurity' || initialCategory === 'project_manager'
      ? initialCategory
      : 'all'
  );
  const [province, setProvince] = useState('ALL');
  const [experienceLevel, setExperienceLevel] = useState<'all' | ExperienceLevel>('all');
  const [workMode, setWorkMode] = useState<'all' | 'remote' | 'hybrid' | 'onsite'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyNew, setOnlyNew] = useState(initialNewOnly);

  const [lastVisitedAt, setLastVisitedAt] = useState<string | null>(null);
  const [data, setData] = useState<JobsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [scanBanner, setScanBanner] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedJob, setSelectedJob] = useState<JobRecord | null>(null);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushNotice, setPushNotice] = useState<string | null>(null);

  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [undoDismiss, setUndoDismiss] = useState<{ id: string; title: string } | null>(null);

  // Initialize lastVisitedAt baseline once on mount
  useEffect(() => {
    const stored = window.localStorage.getItem(LAST_VISIT_KEY);
    if (stored) {
      setLastVisitedAt(stored);
    } else {
      const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      setLastVisitedAt(oneDayAgo);
      window.localStorage.setItem(LAST_VISIT_KEY, oneDayAgo);
    }

    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      ('standalone' in window.navigator && Boolean((window.navigator as { standalone?: boolean }).standalone));
    setIsStandalone(standalone);

    const handleInstallPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handleInstallPrompt);
    return () => window.removeEventListener('beforeinstallprompt', handleInstallPrompt);
  }, []);

  // Register Service Worker & check existing Push Subscription
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker
      .register('/sw.js')
      .then(async (reg) => {
        if ('pushManager' in reg) {
          const existing = await reg.pushManager.getSubscription();
          setPushSubscribed(Boolean(existing));
        }
      })
      .catch((err) => console.error('Service worker registration failed:', err));
  }, []);

  const fetchJobs = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      if (tab === 'cybersecurity' || tab === 'project_manager') {
        params.set('category', tab);
        params.set('status', 'active');
      } else if (tab === 'saved' || tab === 'applied') {
        params.set('status', tab);
      } else {
        params.set('status', 'active');
      }

      if (province !== 'ALL') params.set('province', province);
      if (experienceLevel !== 'all') params.set('experienceLevel', experienceLevel);
      if (workMode !== 'all') params.set('workMode', workMode);
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (lastVisitedAt) params.set('since', onlyNew ? lastVisitedAt : '');

      // Always send since so counts.newSince is accurate, but only filter list when onlyNew is true
      const queryParams = new URLSearchParams(params);
      queryParams.delete('since');
      if (onlyNew && lastVisitedAt) {
        queryParams.set('since', lastVisitedAt);
      }

      const res = await fetch(`/api/jobs?${queryParams.toString()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`Failed to load jobs (${res.status})`);
      const json = (await res.json()) as JobsResponse;
      setData(json);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to fetch openings');
    } finally {
      setLoading(false);
    }
  }, [tab, province, experienceLevel, workMode, searchQuery, onlyNew, lastVisitedAt]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchJobs();
    }, searchQuery ? 250 : 0);
    return () => clearTimeout(timer);
  }, [fetchJobs, searchQuery]);

  const newSinceCount = useMemo(() => {
    if (!data || !lastVisitedAt) return 0;
    return data.jobs.filter((j) => j.discoveredAt > lastVisitedAt).length;
  }, [data, lastVisitedAt]);

  const handleMarkAllSeen = () => {
    const now = new Date().toISOString();
    window.localStorage.setItem(LAST_VISIT_KEY, now);
    setLastVisitedAt(now);
    setOnlyNew(false);
  };

  const handleRunScan = async () => {
    if (scanning) return;
    setScanning(true);
    setScanBanner(null);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/scan', { method: 'POST' });
      const json = (await res.json()) as { run?: ScanRunRecord; error?: string };
      if (!res.ok || !json.run) {
        throw new Error(json.error || 'Scan failed');
      }
      const r = json.run;
      setScanBanner(
        r.newJobsCount > 0
          ? `Found ${r.newJobsCount} new opening${r.newJobsCount === 1 ? '' : 's'} across ${r.sourcesChecked} Canadian sources.`
          : `Checked ${r.sourcesChecked} sources (${r.updatedJobsCount} active roles verified, no brand-new roles yet).`
      );
      await fetchJobs();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Scan failed');
    } finally {
      setScanning(false);
    }
  };

  const handleUpdateStatus = async (job: JobRecord, nextStatus: JobUserStatus) => {
    // Optimistic UI update
    setData((prev) => {
      if (!prev) return prev;
      const updatedJobs =
        nextStatus === 'dismissed'
          ? prev.jobs.filter((j) => j.id !== job.id)
          : prev.jobs.map((j) => (j.id === job.id ? { ...j, userStatus: nextStatus } : j));
      return { ...prev, jobs: updatedJobs };
    });

    if (nextStatus === 'dismissed') {
      setUndoDismiss({ id: job.id, title: job.title });
    }

    try {
      await fetch(`/api/jobs/${job.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userStatus: nextStatus }),
      });
      await fetchJobs();
    } catch {
      await fetchJobs();
    }
  };

  const handleUndoDismiss = async () => {
    if (!undoDismiss) return;
    const id = undoDismiss.id;
    setUndoDismiss(null);
    await fetch(`/api/jobs/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userStatus: 'new' }),
    });
    await fetchJobs();
  };

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null);
    }
  };

  const handleTogglePush = async () => {
    setPushNotice(null);
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      setPushNotice('Push notifications are not supported in this browser. On iPhone, add this app to your Home Screen first.');
      return;
    }

    const vapidKey = data?.meta.vapidPublicKey;
    if (!vapidKey) {
      setPushNotice('Push keys are not configured yet. Run `npm run generate-vapid` and add keys to your environment.');
      return;
    }

    setPushBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();

      if (existing) {
        await fetch('/api/push/subscribe', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: existing.endpoint }),
        });
        await existing.unsubscribe();
        setPushSubscribed(false);
        setPushNotice('Push alerts turned off for this device.');
      } else {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          setPushNotice('Notification permission was denied in your browser settings.');
          return;
        }
        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidKey) as BufferSource,
        });
        const jsonSub = sub.toJSON();
        const res = await fetch('/api/push/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            endpoint: jsonSub.endpoint,
            keys: jsonSub.keys,
            sendTest: true,
          }),
        });
        if (!res.ok) throw new Error('Could not save push subscription');
        setPushSubscribed(true);
        setPushNotice('Push alerts enabled! A welcome notification was sent to this device.');
      }
    } catch (err) {
      setPushNotice(err instanceof Error ? err.message : 'Push setup failed');
    } finally {
      setPushBusy(false);
    }
  };

  const handleSendTestPush = async () => {
    setPushBusy(true);
    setPushNotice(null);
    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      const res = await fetch('/api/push/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: existing?.endpoint }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error || 'Failed to send test alert');
      setPushNotice('Test notification sent!');
    } catch (err) {
      setPushNotice(err instanceof Error ? err.message : 'Test alert failed');
    } finally {
      setPushBusy(false);
    }
  };

  const counts = data?.counts || {
    all: 0,
    cybersecurity: 0,
    project_manager: 0,
    saved: 0,
    applied: 0,
    newSince: 0,
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      {/* Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white shadow-xs">
              <Radar className="h-5 w-5 text-rose-400" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold tracking-tight text-slate-900">
                Canada Job Radar
              </h1>
              <p className="truncate text-xs text-slate-500">
                {data?.lastScan
                  ? `Last checked ${formatRelativeTime(data.lastScan.finishedAt || data.lastScan.startedAt)}`
                  : 'Cybersecurity & Project Manager • Canada'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {installPrompt && !isStandalone && (
              <button
                type="button"
                onClick={handleInstallPwa}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                Install
              </button>
            )}

            <button
              type="button"
              onClick={handleRunScan}
              disabled={scanning}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`} />
              <span>{scanning ? 'Checking...' : 'Check Now'}</span>
            </button>

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Alerts and schedule settings"
              className="relative inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            >
              {pushSubscribed ? (
                <Bell className="h-4 w-4 text-emerald-600" />
              ) : (
                <Settings2 className="h-4 w-4" />
              )}
              {pushSubscribed && (
                <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500" />
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 pt-5">
        {/* Feedback Banners */}
        {scanBanner && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
            <span>{scanBanner}</span>
            <button
              type="button"
              onClick={() => setScanBanner(null)}
              className="text-emerald-700 hover:text-emerald-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-rose-700 hover:text-rose-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* New Since Last Visit Strip */}
        {newSinceCount > 0 && tab !== 'saved' && tab !== 'applied' && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50/80 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs font-medium text-sky-950">
              <span className="inline-flex h-2 w-2 rounded-full bg-sky-500" />
              <span>
                {newSinceCount} new opening{newSinceCount === 1 ? '' : 's'} since your last visit
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setOnlyNew((v) => !v)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  onlyNew
                    ? 'bg-sky-600 text-white'
                    : 'bg-white text-sky-900 border border-sky-200 hover:bg-sky-100'
                }`}
              >
                {onlyNew ? 'Showing New Only' : 'Filter New'}
              </button>
              <button
                type="button"
                onClick={handleMarkAllSeen}
                className="rounded-lg px-2 py-1 text-xs text-sky-800 hover:bg-sky-100"
              >
                Mark seen
              </button>
            </div>
          </div>
        )}

        {/* Role & Status Tabs */}
        <nav className="mb-4 flex items-center gap-1.5 overflow-x-auto pb-1">
          {(
            [
              { id: 'all', label: 'All Roles', count: counts.all },
              { id: 'cybersecurity', label: 'Cybersecurity', count: counts.cybersecurity },
              { id: 'project_manager', label: 'Project Manager', count: counts.project_manager },
              { id: 'saved', label: 'Saved', count: counts.saved },
              { id: 'applied', label: 'Applied', count: counts.applied },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span>{item.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                    active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {item.count}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Compact Search & Filters */}
        <section className="mb-5 space-y-2.5">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
            <div className="relative sm:col-span-7">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, company, CISSP, PMP..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
              />
            </div>

            <div className="flex items-center rounded-xl border border-slate-200 bg-white p-1 sm:col-span-5">
              {(['all', 'remote', 'hybrid', 'onsite'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setWorkMode(mode)}
                  className={`flex-1 rounded-lg py-1 text-xs font-medium capitalize transition ${
                    workMode === mode
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <select
              aria-label="Filter by experience level"
              value={experienceLevel}
              onChange={(e) => setExperienceLevel(e.target.value as 'all' | ExperienceLevel)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-slate-400 focus:outline-none"
            >
              {EXPERIENCE_LEVELS.map((lvl) => (
                <option key={lvl.value} value={lvl.value}>
                  {lvl.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by Canadian province"
              value={province}
              onChange={(e) => setProvince(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-slate-400 focus:outline-none"
            >
              {PROVINCES.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
        </section>

        {/* Job List */}
        {loading && !data ? (
          <div className="space-y-3">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-32 animate-pulse rounded-2xl border border-slate-200/80 bg-white p-4"
              />
            ))}
          </div>
        ) : data && data.jobs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-600">
              <Radar className="h-6 w-6" />
            </div>
            <h2 className="text-base font-semibold text-slate-900">
              {counts.all === 0 ? 'Ready for your first Canada-wide scan' : 'No openings match these filters'}
            </h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
              {counts.all === 0
                ? 'Tap below to scan Government of Canada Job Bank, 33 Canadian & security employer career boards, and remote boards for live Cybersecurity and Project Manager roles.'
                : 'Try broadening the province, work mode, or search terms.'}
            </p>
            <div className="mt-5 flex justify-center gap-2">
              {counts.all === 0 ? (
                <button
                  type="button"
                  onClick={handleRunScan}
                  disabled={scanning}
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  <RefreshCw className={`h-4 w-4 ${scanning ? 'animate-spin' : ''}`} />
                  {scanning ? 'Scanning across Canada...' : 'Run First Canada-Wide Scan'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setProvince('ALL');
                    setExperienceLevel('all');
                    setWorkMode('all');
                    setSearchQuery('');
                    setOnlyNew(false);
                    setTab('all');
                  }}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Reset filters
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {(data?.jobs || []).map((job) => {
              const isNew = Boolean(lastVisitedAt && job.discoveredAt > lastVisitedAt);
              const isSaved = job.userStatus === 'saved';
              const isApplied = job.userStatus === 'applied';

              return (
                <article
                  key={job.id}
                  className={`rounded-2xl border bg-white p-4 transition hover:border-slate-300 ${
                    isNew ? 'border-sky-200 shadow-xs' : 'border-slate-200/90'
                  }`}
                >
                  {/* Top Pill Row */}
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {job.category === 'cybersecurity' && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                          <Shield className="h-3 w-3" />
                          Cybersecurity
                        </span>
                      )}
                      {job.category === 'project_manager' && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                          <Briefcase className="h-3 w-3" />
                          Project Manager
                        </span>
                      )}
                      {job.category === 'both' && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-violet-50 px-2 py-0.5 text-[11px] font-medium text-violet-700">
                          <Shield className="h-3 w-3" />
                          Cyber + PM
                        </span>
                      )}

                      {isNew && (
                        <span className="rounded-md bg-sky-100 px-2 py-0.5 text-[11px] font-semibold text-sky-800">
                          NEW
                        </span>
                      )}

                      {job.workMode !== 'unknown' && (
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium capitalize text-slate-600">
                          {job.workMode}
                        </span>
                      )}

                      {getExperienceBadge(job.experienceLevel) && (
                        <span className="rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-700">
                          {getExperienceBadge(job.experienceLevel)}
                        </span>
                      )}

                      {job.aiRelevanceScore !== null && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                          <Sparkles className="h-3 w-3" />
                          {job.aiRelevanceScore}% fit
                        </span>
                      )}
                    </div>

                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                      <Clock className="h-3 w-3" />
                      {formatRelativeTime(job.postedAt || job.discoveredAt)}
                    </span>
                  </div>

                  {/* Title & Company */}
                  <button
                    type="button"
                    onClick={() => setSelectedJob(job)}
                    className="group block w-full text-left"
                  >
                    <h2 className="text-[15px] font-semibold leading-snug text-slate-900 group-hover:text-indigo-700">
                      {job.title}
                    </h2>
                  </button>

                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                    <span className="font-medium text-slate-800">{job.company}</span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-slate-400" />
                      {job.location}
                    </span>
                    {job.salaryText && (
                      <span className="font-medium text-emerald-700">{job.salaryText}</span>
                    )}
                    <span className="text-slate-400">via {job.sourceLabel}</span>
                  </div>

                  {/* Optional AI Summary or Snippet */}
                  {job.aiSummary ? (
                    <p className="mt-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs leading-relaxed text-slate-700">
                      {job.aiSummary}
                    </p>
                  ) : null}

                  {/* Tags */}
                  {job.tags.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {job.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md border border-slate-200/80 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-600"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Actions */}
                  <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedJob(job)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        <span>View Details</span>
                      </button>

                      <a
                        href={job.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <span>Apply</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleUpdateStatus(job, isSaved ? 'new' : 'saved')}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                          isSaved
                            ? 'border-amber-200 bg-amber-50 text-amber-800'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <Bookmark className={`h-3.5 w-3.5 ${isSaved ? 'fill-current' : ''}`} />
                        <span>{isSaved ? 'Saved' : 'Save'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleUpdateStatus(job, isApplied ? 'new' : 'applied')}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                          isApplied
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{isApplied ? 'Applied' : 'Mark Applied'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleUpdateStatus(job, 'dismissed')}
                        title="Hide this listing"
                        className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:bg-slate-50 hover:text-slate-700"
                      >
                        <EyeOff className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Undo Dismiss Toast */}
      {undoDismiss && (
        <div className="fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-xl bg-slate-900 px-4 py-2.5 text-xs text-white shadow-lg">
          <span className="max-w-[200px] truncate">Hidden &ldquo;{undoDismiss.title}&rdquo;</span>
          <button
            type="button"
            onClick={handleUndoDismiss}
            className="font-semibold text-sky-300 hover:text-sky-200"
          >
            Undo
          </button>
          <button
            type="button"
            onClick={() => setUndoDismiss(null)}
            className="text-slate-400 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Job Details & Requirements Drawer */}
      <JobDetailDrawer
        job={selectedJob}
        onClose={() => setSelectedJob(null)}
        onUpdateStatus={handleUpdateStatus}
        getExperienceBadge={getExperienceBadge}
        formatRelativeTime={formatRelativeTime}
      />

      {/* Alerts & Schedule Settings Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-xs">
          <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Alerts &amp; Schedule</h2>
                <p className="text-xs text-slate-500">Automated Canada-wide checks &amp; sources</p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
              {/* Push Notifications */}
              <section className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">PWA Push Alerts</h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Get notified on your phone or desktop whenever scheduled checks find new openings.
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      pushSubscribed
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {pushSubscribed ? 'Active' : 'Off'}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleTogglePush}
                    disabled={pushBusy}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition disabled:opacity-60 ${
                      pushSubscribed
                        ? 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        : 'bg-slate-900 text-white hover:bg-slate-800'
                    }`}
                  >
                    {pushSubscribed ? (
                      <>
                        <BellOff className="h-3.5 w-3.5" />
                        Turn Off Alerts
                      </>
                    ) : (
                      <>
                        <Bell className="h-3.5 w-3.5" />
                        Enable Push Alerts
                      </>
                    )}
                  </button>

                  {pushSubscribed && (
                    <button
                      type="button"
                      onClick={handleSendTestPush}
                      disabled={pushBusy}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Send Test Alert
                    </button>
                  )}
                </div>

                {pushNotice && (
                  <p className="mt-2.5 text-xs text-slate-600">{pushNotice}</p>
                )}

                <p className="mt-2.5 text-[11px] text-slate-400">
                  Tip for iPhone: open in Safari, tap Share → Add to Home Screen, then open the installed app to turn on notifications.
                </p>
              </section>

              {/* Schedule & AI Status */}
              <section className="rounded-xl border border-slate-200 p-4 space-y-2.5">
                <h3 className="text-sm font-semibold text-slate-900">Automation Status</h3>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">Scheduled Scan</span>
                  <span className="font-medium text-slate-800">
                    {data?.meta.scheduleCadence || 'Every 4 hours (America/Toronto)'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">Gemini AI Tagging &amp; Summaries</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      data?.meta.aiEnabled
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {data?.meta.aiEnabled ? 'Enabled' : 'Optional (set GEMINI_API_KEY)'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">Database Driver</span>
                  <span className="font-mono text-[11px] text-slate-700">
                    {data?.meta.database === 'postgres' ? 'Neon / Postgres' : 'Turso / Local SQLite'}
                  </span>
                </div>
              </section>

              {/* Job Sources */}
              <section className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">Canadian Job Sources</h3>
                <div className="space-y-2">
                  {(data?.meta.sources || []).map((src) => (
                    <div
                      key={src.id}
                      className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-800">{src.name}</p>
                        {!src.enabled && src.requiresKey && (
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            Optional: set {src.requiresKey}
                          </p>
                        )}
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          src.enabled
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {src.enabled && <Check className="h-2.5 w-2.5" />}
                        {src.enabled ? 'Active' : 'Optional'}
                      </span>
                    </div>
                  ))}
                </div>
              </section>

              {/* Recent Scans */}
              <section className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">Recent Checks</h3>
                {!data?.recentScans?.length ? (
                  <p className="text-xs text-slate-500">No scans recorded yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {data.recentScans.map((run) => (
                      <div
                        key={run.id}
                        className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-medium capitalize text-slate-800">
                            {run.trigger}
                          </span>
                          <span className="ml-2 text-slate-400">
                            {formatRelativeTime(run.startedAt)}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-[11px]">
                          <span className="font-medium text-emerald-700">
                            +{run.newJobsCount} new
                          </span>
                          <span className="text-slate-400">
                            {run.sourcesChecked} src
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
