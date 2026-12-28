# Canada Job Radar — Automated Canadian Cybersecurity & Project Manager Job PWA

[![Next.js 15](https://img.shields.io/badge/Next.js-15_App_Router-black?logo=next.js)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![PWA + Web Push](https://img.shields.io/badge/PWA-Installable_+_Web_Push-10B981)](https://web.dev/progressive-web-apps/)
[![Vercel Schedules](https://img.shields.io/badge/Vercel_Schedules-Every_4_Hours-000000?logo=vercel)](https://vercel.com/docs/schedules)
[![Gemini 3.5 Flash Lite](https://img.shields.io/badge/Gemini_3.5_Flash_Lite-Optional_AI_Tagging-4285F4?logo=google&logoColor=white)](https://ai.google.dev)

> **Live App (Vercel):** https://canada-job-radar.vercel.app  
> **GitHub Repository:** https://github.com/musajubril/canada-job-radar

**Canada Job Radar** is a simple, mobile-first Progressive Web App (PWA) built to automatically discover and track **Cybersecurity** and **Project Manager** job openings across every Canadian province and territory (Remote, Hybrid, and Onsite). It runs automated scheduled sweeps across **37 live Canadian & Canada-hiring job sources** out of the box—with zero paid API keys required—deduplicates openings, highlights brand-new roles since your last visit, sends **PWA Web Push alerts** when new roles appear, and supports an optional **Gemini 3.5 Flash Lite** AI layer for smart relevance scoring and 1-sentence job summaries.

---

## Table of Contents

- [What This Product Does](#what-this-product-does)
- [System Architecture](#system-architecture)
- [Live Canadian Job Sources (37 Built-In + Optional Aggregators)](#live-canadian-job-sources-37-built-in--optional-aggregators)
- [How Classification, Deduplication & Optional AI Work](#how-classification-deduplication--optional-ai-work)
- [API Reference & Scheduled Automation](#api-reference--scheduled-automation)
- [Tech Stack & Project Structure](#tech-stack--project-structure)
- [Running Locally](#running-locally)
- [Environment Configuration](#environment-configuration)
- [Deploying to Vercel](#deploying-to-vercel)

---

## What This Product Does

Checking dozens of Canadian job boards, government portals, and company career pages every day is tedious and easy to fall behind on. **Canada Job Radar** condenses the entire Canadian Cybersecurity and Project Manager market into one clean, installable phone/desktop web app:

1. **Automated Scheduled Scans Across Canada** — A private **Vercel Schedule** runs every **4 hours** (`America/Toronto`), pulling fresh openings from Government of Canada Job Bank, 33 direct employer career boards (Greenhouse, Ashby, Lever), and Canada-eligible remote boards—plus optional Adzuna Canada and Jooble Canada aggregators. You can also trigger a live sweep anytime via the **Check Now** button.
2. **"New Since Last Visit" Tracking & Role Tabs** — Openings discovered after your previous check are automatically badged **`NEW`** with a top summary bar (*"14 new openings since your last visit"*) and a one-tap **Filter New** / **Mark seen** toggle. Switch cleanly between **All Roles**, **Cybersecurity**, **Project Manager**, **Saved**, and **Applied**.
3. **Canada-Wide Geography, Experience Level & Work-Mode Filtering** — Filter by experience/skill level (`Intern / Co-op`, `Entry / Junior`, `Mid-Level`, `Senior`, `Lead / Staff / Principal`, `Director / Executive`), any Canadian province or territory (`ON`, `BC`, `QC`, `AB`, `NS`, `MB`, `SK`, `NB`, `NL`, `PE`, `Remote Canada`, `All Canada`), work setup (`Remote`, `Hybrid`, `Onsite`), or free-text keywords (company, title, certifications like `CISSP`, `PMP`, `SOC`, `GRC`, or `Gov Clearance`).
4. **Full Job Details & Separated Requirements Drawer** — Click any job title or **View Details** to inspect the complete job posting without leaving the app. The drawer fetches the full posting on demand (and caches it in Postgres) and separates **Requirements Needed**, **Certifications & Clearances**, **Preferred / Nice to Have**, **Role Overview**, **What You'll Do (Responsibilities)**, **Compensation & Benefits**, and an expandable **Full Original Job Description** alongside one-tap **Apply**, **Save**, **Mark Applied**, and **Hide** actions.
5. **Installable PWA & Web Push Notifications** — Add the app to an iPhone, Android, or desktop home screen (`manifest.webmanifest` + offline-resilient `public/sw.js`). Toggle **PWA Push Alerts** inside the **Alerts & Schedule** drawer to receive native OS notifications whenever a scheduled check discovers new openings.

---

## System Architecture

```mermaid
flowchart LR
    User["Mobile / Desktop Browser (Installable PWA + sw.js)"]
    UI["Next.js 15 App Router UI (JobRadarApp)"]
    API["Next.js Route Handlers (/api/jobs, /api/scan, /api/push/*)"]
    Sched["Vercel Schedules (Every 4h, America/Toronto -> /api/schedules/job-scan)"]
    Scanner["Scan Orchestrator (src/lib/scanner.ts)"]
    Sources["37 Live Sources (Job Bank CA + 33 ATS Boards + Jobicy/Remotive/Himalayas + Optional Adzuna/Jooble)"]
    Classifier["Deterministic Canada & Role Classifier + SHA-256 Deduplicator"]
    Gemini["Optional Gemini 3.5 Flash Lite Enricher (Score, 1-Line Summary, Tags)"]
    DB["Dual-Driver DB (@neondatabase/serverless Postgres OR @libsql/client Turso/SQLite)"]
    Push["Web Push (VAPID via web-push)"]

    User <--> UI
    UI <--> API
    API --> Scanner
    Sched -- "Private schedule/v1beta + executionId" --> Scanner
    Scanner --> Sources
    Sources --> Classifier
    Classifier --> Gemini
    Gemini --> DB
    Scanner -- "New Roles Found" --> Push
    Push -- "Push Event" --> User
```

---

## Live Canadian Job Sources (37 Built-In + Optional Aggregators)

| Category | Source | Coverage & Notes | API Key Required? |
|---|---|---|---|
| **Government / Provincial** | **Government of Canada Job Bank** (`jobbank.gc.ca`) | Official federal & provincial Canadian postings (including Québec Emploi, WorkBC, etc.) queried for `cybersecurity`, `information security`, `security analyst`, `project manager`, and `IT project manager`. | **No (Built-in)** |
| **Canadian HQ Employers (ATS)** | **1Password, Wealthsimple, Cohere, KOHO, Tailscale, Geotab, Hootsuite, D2L** | Direct public JSON feeds from Greenhouse & Ashby career boards—live openings straight from the employer with zero middleman lag. | **No (Built-in)** |
| **Cybersecurity Employers (ATS)** | **Okta, Cloudflare, Zscaler, Elastic, Rubrik, Huntress, Keeper Security, Recorded Future, Bitwarden, Vanta, Drata, Snyk** | Dedicated global security companies actively hiring across Canada (Remote & Canadian hubs). | **No (Built-in)** |
| **Major Tech Hubs in Canada (ATS)** | **Datadog, GitLab, Stripe, MongoDB, Coinbase, Affirm, Instacart, Pinterest, Dropbox, Twilio, Samsara, Supabase, Palantir** | Large engineering/security employers with Toronto, Vancouver, Montreal, Ottawa, or Remote-Canada openings. | **No (Built-in)** |
| **Remote Boards** | **Jobicy Canada, Remotive, Himalayas** | Structured remote job APIs filtered for Canada, North America, or worldwide remote eligibility. | **No (Built-in)** |
| **Broad Aggregators** | **Adzuna Canada** & **Jooble Canada** | Aggregates Indeed, Monster, Workopolis, and regional Canadian employers across all provinces. | Optional free keys (`ADZUNA_*`, `JOOBLE_API_KEY`) |

---

## How Classification, Deduplication & Optional AI Work

The scanning pipeline follows a **deterministic-first, AI-enhanced** design so it stays fast, reliable, and \$0 by default while offering AI polish when desired:

1. **Deterministic Role & Noise Filter (`src/lib/classifier.ts`)**
   - Matches Cybersecurity tracks (`Cybersecurity`, `InfoSec`, `SOC`, `AppSec`, `Cloud Security`, `DevSecOps`, `IAM`, `GRC`, `Pentest`, `DFIR`, `CISO`, etc.) and Project Manager tracks (`Project Manager`, `Technical/IT PM`, `Program Manager`, `Scrum Master`, `PMO`, `Delivery Manager`, `Project Coordinator`).
   - Explicitly filters out common false positives such as physical security guards, loss prevention officers, and residential/civil construction project managers or coordinators.
2. **Canadian Geography Normalization**
   - Maps cities and abbreviations across all 13 provinces and territories (`ON`, `BC`, `QC`, `AB`, `NS`, `MB`, `SK`, `NB`, `NL`, `PE`, `YT`, `NT`, `NU`) plus Canada-eligible remote listings (`REMOTE_CA`), while rejecting `US only` / `EU only` postings.
3. **Deduplication**
   - Computes a normalized SHA-256 fingerprint (`company | title | province`) so identical roles appearing across multiple feeds never create duplicate cards; existing openings simply refresh their `last_seen_at` timestamp and preserve user `Saved` / `Applied` / `Dismissed` state.
4. **Optional Gemini 3.5 Flash Lite AI Enricher (`src/lib/ai-enricher.ts`)**
   - When `GEMINI_API_KEY` (or `GOOGLE_GENERATIVE_AI_API_KEY`) is configured, **only newly discovered listings** are batched to `gemini-3.5-flash-lite` via the Vercel AI SDK (`ai` + `@ai-sdk/google`).
   - Each new job receives a `0–100` relevance score, an extra false-positive gate (`keep: boolean`), a concise 1-sentence TL;DR summary, and additional certification/clearance tags. Without a key, the app runs seamlessly using deterministic extraction alone.

---

## API Reference & Scheduled Automation

All API routes run on the standard Node.js runtime (Fluid Compute, `maxDuration = 300` on scan endpoints).

| Method & Route | Purpose |
|---|---|
| `GET /api/jobs` | Returns filtered jobs (`category`, `experienceLevel`, `province`, `workMode`, `status`, `q`, `since`, `limit`), tab counts, recent scan history, and system metadata (DB driver, AI status, Push status, active sources). |
| `GET /api/jobs/[id]` | Fetches and caches the full job posting (Greenhouse API, Job Bank Canada detail page, or stored ATS description) and separates **Requirements**, **Nice-to-Have**, **Responsibilities**, **Certifications**, and **Benefits** using Gemini 3.5 Flash Lite (with heuristic fallback). |
| `PATCH /api/jobs/[id]` | Updates a listing's `userStatus` (`new` \| `saved` \| `applied` \| `dismissed`) and optional `notes`. |
| `GET /api/scan` | Returns the 10 most recent scheduled and manual scan runs with fetched/new/updated/error counts. |
| `POST /api/scan` | Runs a live Canada-wide scan immediately across all enabled sources (optionally guarded by `SCAN_API_KEY` header if configured). |
| `POST /api/schedules/job-scan` | **Private Vercel Schedule handler** wrapped in `handleSchedule()` from `@vercel/schedules` with `experimentalTriggers: [{ type: "schedule/v1beta" }]`. Runs every 4 hours (`0 */4 * * *`, `America/Toronto`) and uses `executionId` for idempotency. |
| `POST /api/push/subscribe` · `DELETE` | Registers or removes a browser Web Push subscription (VAPID) and optionally sends a welcome notification. |
| `POST /api/push/test` | Sends an on-demand test notification to verify alerts on the current device. |

---

## Tech Stack & Project Structure

- **Framework:** Next.js 15 (App Router), React 19, TypeScript 5.8
- **Styling:** Tailwind CSS v4, Lucide icons
- **Storage:** Dual-driver repository (`@neondatabase/serverless` for Neon/Supabase Postgres, `@libsql/client` for Turso or zero-config local SQLite)
- **Scheduling:** Vercel Schedules (`@vercel/schedules`)
- **AI (Optional):** Vercel AI SDK (`ai` + `@ai-sdk/google`) with Gemini 3.5 Flash Lite + Zod validation
- **PWA & Push:** Dynamic Web App Manifest (`src/app/manifest.ts`), Service Worker (`public/sw.js`), `web-push` (VAPID)
- **HTML Parsing:** Cheerio (for Government of Canada Job Bank)

```text
canada-job-radar/
├── public/
│   ├── sw.js                             # Offline shell cache + Push & NotificationClick service worker
│   ├── icon-192.png                      # PWA app icon (192x192)
│   └── icon-512.png                      # PWA maskable icon (512x512)
├── scripts/
│   └── generate-vapid.mjs                # One-command VAPID keypair generator for Web Push
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── jobs/route.ts             # GET filtered jobs, counts, and metadata
│   │   │   ├── jobs/[id]/route.ts        # PATCH save / applied / dismissed status
│   │   │   ├── scan/route.ts             # GET scan history & POST manual live scan
│   │   │   ├── schedules/job-scan/route.ts # Private Vercel Schedule handler (every 4h)
│   │   │   └── push/                     # subscribe/route.ts & test/route.ts
│   │   ├── globals.css                   # Tailwind v4 base styles
│   │   ├── layout.tsx                    # PWA meta tags, viewport, Apple Web App config
│   │   ├── manifest.ts                   # Dynamic /manifest.webmanifest with app shortcuts
│   │   └── page.tsx                      # Main entry page
│   ├── components/
│   │   └── JobRadarApp.tsx               # Mobile-first PWA UI, filters, job cards & Alerts drawer
│   └── lib/
│       ├── sources/
│       │   ├── jobbank.ts                # Government of Canada Job Bank fetcher
│       │   ├── ats-boards.ts             # 33 Greenhouse / Ashby / Lever Canadian employer boards
│       │   ├── remote-boards.ts          # Jobicy Canada, Remotive & Himalayas
│       │   ├── aggregators.ts            # Optional Adzuna Canada & Jooble Canada
│       │   └── index.ts                  # Parallel source orchestrator & status metadata
│       ├── classifier.ts                 # Role matching, noise exclusion, province/work-mode parser
│       ├── ai-enricher.ts                # Optional batched Gemini 2.5 Flash scoring & summaries
│       ├── db.ts                         # Lazy dual-driver DB (Postgres / Turso / local SQLite)
│       ├── push.ts                       # VAPID Web Push broadcaster with stale-endpoint cleanup
│       ├── scanner.ts                    # Idempotent scan coordinator (fetch -> filter -> AI -> DB -> push)
│       └── types.ts                      # Shared TypeScript interfaces
├── vercel.json                           # Fluid Compute durations & Vercel Schedules config
└── .env.example                          # Full environment variable reference
```

---

## Running Locally

```bash
git clone https://github.com/musajubril/canada-job-radar.git
cd canada-job-radar
npm install
npm run dev
```

1. Open [http://localhost:3000](http://localhost:3000).
2. Click **Run First Canada-Wide Scan** (or **Check Now** in the header) to fetch live openings across Canada.
3. Locally, jobs and scan history are stored automatically in `.data/jobs.db` via `@libsql/client`—no database setup required.

---

## Environment Configuration

Copy `.env.example` to `.env.local` to enable optional production features:

| Variable | Required? | Description |
|---|---|---|
| `DATABASE_URL` | Production recommended | PostgreSQL connection string (Neon or Supabase). Automatically switches the driver to `@neondatabase/serverless`. |
| `TURSO_DATABASE_URL` & `TURSO_AUTH_TOKEN` | Alternative DB | Hosted Turso libSQL database credentials if using Turso instead of Postgres. |
| `GEMINI_API_KEY` | Optional | Enables Gemini 3.5 Flash Lite relevance scoring, false-positive filtering, 1-sentence summaries, and extra tags on newly discovered jobs. |
| `ADZUNA_APP_ID` & `ADZUNA_APP_KEY` | Optional | Adds Adzuna Canada aggregator coverage (Indeed, Monster, Workopolis). |
| `JOOBLE_API_KEY` | Optional | Adds Jooble Canada aggregator coverage. |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Optional (for Push) | Enables PWA Web Push alerts. Generate a fresh keypair with `npm run generate-vapid`. |
| `SCAN_API_KEY` | Optional | If set, requires `x-scan-key` or `Authorization: Bearer <key>` header on manual `POST /api/scan` calls. |

---

## Deploying to Vercel

1. **Connect a Persistent Database (Recommended for Production)**
   - **Neon Postgres:** `vercel integration add neon` (auto-provisions `DATABASE_URL`), or
   - **Supabase Postgres:** set `DATABASE_URL` to your Supabase connection string, or
   - **Turso:** `vercel integration add tursocloud`.
   - *(Without an external DB configured, serverless runs fall back cleanly to `/tmp/canada-job-radar-data/jobs.db` so the app remains testable immediately, though persistence across cold starts requires Postgres or Turso.)*
2. **Add Optional Env Vars in Vercel Project Settings**
   - Paste your VAPID keys (from `npm run generate-vapid`) to activate PWA Push Notifications.
   - Optionally add `GEMINI_API_KEY`, `ADZUNA_APP_ID`/`ADZUNA_APP_KEY`, and `JOOBLE_API_KEY`.
3. **Automatic Scheduled Scans**
   - `vercel.json` declares the `canada-job-scan` Vercel Schedule (`0 */4 * * *`, `America/Toronto`) pointing to the private `api/schedules/job-scan` function. It activates automatically on production deployments and can be invoked on demand via:
     ```bash
     vercel schedules invoke canada-job-scan
     ```
