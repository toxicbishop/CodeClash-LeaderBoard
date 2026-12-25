# Tech Stack and Architecture

## Architectural Summary

The system is a modular, type-safe full-stack web application implementing the centralized leaderboard management platform. It uses **Next.js (App Router), React, TypeScript, Tailwind CSS, and Supabase (PostgreSQL + Auth + Row-Level Security)** as its primary stack.

Administrators use the competition and upload consoles to prepare results. Once a round is published, contestants, the HOD, and the Principal see the same standings. The projector displays those results in a layout designed for auditorium screens.

---

## Technology Matrix

| Layer | Technology | Version / Tool | Responsibility |
| :--- | :--- | :--- | :--- |
| **Web Framework** | Next.js (App Router) | 15+ | Full-stack routing, Server Actions, Server Components, and REST API route handlers |
| **UI Library** | React | 19+ | Interactive admin controls and leaderboard components |
| **Language** | TypeScript | 5+ | Shared type definitions across models, validators, and endpoints |
| **Styling** | Tailwind CSS | 4+ (PostCSS) | High-contrast projector displays and responsive admin and leaderboard layouts |
| **Database** | PostgreSQL | 17 (via Supabase) | ACID-compliant storage for users, contest sets, uploads, results, and immutable snapshots |
| **BaaS / Auth** | Supabase | Hosted | PostgreSQL hosting, Auth (email/password, session tokens), Row-Level Security policies |
| **Data Access** | Supabase JS Client | `@supabase/supabase-js` | Typed queries, session management, server-side service-role client for privileged operations |
| **File Parsing** | `papaparse` / `read-excel-file` | Node.js | Streaming CSV and Excel (`.xlsx`) parsing and normalization |
| **Package Manager**| pnpm | 11.10.0 | Deterministic, fast workspace package management |
| **Linting** | ESLint | Latest | Code quality enforcement across the codebase |
| **Testing** | Vitest + Playwright | Latest | Server action permission tests (68 cases) + browser sign-in E2E |
| **CI** | GitHub Actions | — | Lint, typecheck, build, E2E, Semgrep SAST, dependency audit |
| **Hosting (Target)** | Vercel | Node.js | Edge-compatible deployment with automatic preview environments |

---

## Application Route Structure

### 1. Public & Contestant Routes
* `/` shows the competition overview and links to the leaderboard and sign-in page.
* `/leaderboard` shows published standings with a round selector, podium, participant search, qualification filters, and CSV, PDF, and print options.
* `/competitions/[slug]/leaderboard` redirects to `/leaderboard?comp=[slug]`.
* `/leaderboard/projector` displays the selected round on a large screen.

### 2. Authentication
All staff sign in at `/login`. The app redirects each account according to its role.

| Role | Destination | Purpose |
| --- | --- | --- |
| `SUPER_ADMIN` | `/admin` | Configure competitions, review submissions, and publish results |
| `MASTER_LAB_ADMIN` | `/upload` | Manage contest sets and sync results |
| `HOD`, `PRINCIPAL` | `/leaderboard` | Review and export published standings with read-only access |

### 3. Master Lab Admin Console (`/upload`)
* Upload dashboard listing contest sets per round for the active competition.
* **Live HackerRank API auto-sync** polling every **30 seconds** when enabled.
* Approval workflow: sets require Super Admin approval before auto-sync is activated.
* Re-upload controls that create versioned uploads (`v1`, `v2`).

### 4. Competition Administrator Portal (`/admin`)
* `/admin` shows recent competitions and pending approvals.
* `/admin/users/new` creates Master Lab Admin, HOD, and Principal accounts.
* `/admin/competitions` lists competitions and links to the creation form.
* `/admin/competitions/[id]` brings together contest sets, upload status, snapshot generation, and publication.
* `/admin/competitions/[id]/sets/new` creates a contest set with a distinct HackerRank slug for each round.
* `/admin/competitions/[id]/uploads/[uploadId]/review` shows validation results and lets the Super Admin approve or reject an upload.
* `/admin/competitions/[id]/rules` configures tie-breaking criteria.

---

## Real-Time Sync Architecture

The lab console imports scores from HackerRank. The leaderboard and projector fetch new standings when a round is published or updated.

| Surface | Interval | Trigger |
| :--- | :--- | :--- |
| **Lab auto-sync** (`/upload/[setId]`) | **30 seconds** | Active when `auto_sync_status = 'APPROVED'` |
| **Published standings** (`/leaderboard` and `/leaderboard/projector`) | Supabase Realtime with periodic checks | A change notification triggers a refresh. Viewers can pause updates on the leaderboard. |

The lab sync fetches live standings from the HackerRank REST API, deduplicates within-round entries (keeping the entry with the lower penalty), writes results to Supabase, and triggers an immediate leaderboard cache invalidation.

---

## Data Pipeline & Architecture

```mermaid
flowchart TD
    subgraph Ingestion["Centralized Ingestion (Master Lab Admin)"]
        S1["Set A — Round 1 (.csv/.xlsx or HackerRank API)"]
        S2["Set B — Round 1"]
        S3["Set C — Round 1"]
        S4["Set D — Round 1"]
        MAP["Dynamic Column Mapper"]
        VAL["Validation & Cross-Set Duplicate Detector"]
    end

    subgraph Storage["Supabase (PostgreSQL + RLS)"]
        RAW[(Raw Uploads & Versions)]
        NORM[(Normalized Results)]
        SNAP[("Immutable Snapshots\nv1.0, v2.0 per round")]
        AUDIT[(Comprehensive Audit Logs)]
    end

    subgraph Administration["Super Admin Approval & Ranking"]
        MAT["3-Tier Status Matrix"]
        APP_GATE["Super Admin Approval Gate"]
        RANK_ENG["Lexicographical Ranking Engine"]
    end

    subgraph Dissemination["Distribution Channels"]
        PUB_VIEW["Published standings (/leaderboard)"]
        VIEWERS["Contestants, public viewers, HOD and Principal"]
        EXP["CSV, PDF and print"]
        PROJECTOR["Hall display (/leaderboard/projector)"]
    end

    S1 & S2 & S3 & S4 --> MAP
    MAP --> VAL
    VAL --> RAW
    RAW --> MAT
    MAT --> APP_GATE
    APP_GATE -->|Approved All Sets| NORM
    NORM --> RANK_ENG
    RANK_ENG --> SNAP
    SNAP -->|Published round| PUB_VIEW & PROJECTOR
    PUB_VIEW --> VIEWERS & EXP
    VAL & APP_GATE & RANK_ENG -.-> AUDIT
```

---

## Build & Local Development Settings

* **Bundler:** Webpack mode (`next dev --webpack` / `next build --webpack`) with `@tailwindcss/postcss` for cross-platform Windows compatibility.
* **Prerender Guardrails:** Dynamic client rendering is isolated to `'use client'` components to prevent SSR hydration mismatches.
* **Security & Input Validation:** File uploads are verified by inspecting magic buffer bytes before storage. HackerRank API client includes SSRF protection and hostname allow-listing.
* **AES-256-GCM Encryption:** HackerRank session cookies are encrypted at rest using AES-256-GCM before being stored in Supabase.
