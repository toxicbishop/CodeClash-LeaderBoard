# Code Clash 2026: Production Deployment & Event-Day Runbook

This repository provides the source code for Code Clash. There is no hosted instance. Follow this guide to deploy your own copy and prepare it for a competition.

---

## 1. System Requirements & Architecture Overview

```mermaid
flowchart TD
    subgraph External["External Services"]
        HR["HackerRank REST API<br/>(/rest/contests/{slug}/leaderboard)"]
    end

    subgraph Hosting["Application Layer (e.g. Vercel)"]
        Next["Next.js Web App<br/>(Webpack, React, Server Actions)"]
        Proj["Auditorium Projector Screen<br/>(/leaderboard/projector?comp=slug)"]
        Standings["Published Standings<br/>(/leaderboard?comp=slug)"]
        Admin["Admin & Review Matrix<br/>(/admin & /upload)"]
    end

    subgraph Database["Data Layer (Supabase Hosted)"]
        Auth["Supabase Auth (RBAC)"]
        Postgres["PostgreSQL 17 + RLS Policies"]
        Snapshots["Immutable Snapshots & Audit Logs"]
    end

    HR --> Next
    Next <--> Auth
    Next <--> Postgres
    Next --> Proj
    Next --> Standings
    Next --> Admin
```

---

## 2. Pre-Deployment Checklist

### A. Prerequisites
1. **Source code**. Fork [Code Clash Leaderboard](https://github.com/toxicbishop/CodeClash-LeaderBoard) and clone your copy. The upstream branch is `master`. Use Node.js 24 and the pnpm version pinned in `package.json`, then run `pnpm install --frozen-lockfile`.
2. **Hosted Supabase Project**: Created at [supabase.com](https://supabase.com).
3. **Hosting Account**: Vercel (recommended) or any Node.js hosting platform.
4. **HackerRank Organizer Account**:
   - Public or private contest slugs created for each contest set and round (e.g., `codeclash-2026-round1-seta`, `codeclash-2026-round2-seta`).
   - If private, ensure you have access to the `_hr_session` session cookie.

---

## 3. Remote Supabase Setup

### Step 1: Link and Apply Database Migrations
From the repository root on your local machine:
```sh
# Authenticate with Supabase CLI
supabase login

# Link your local repository to your remote hosted project
supabase link --project-ref <your-project-ref>

# Push all migrations to production database
supabase db push
```
*This executes all migration files in `supabase/migrations/`, including:*
- *`20261121000000_v2_centralized_schema.sql` — core tables, RLS policies, `public_leaderboard` view*
- *`20261128000000_multi_round_support.sql` — adds `round_number` to `contest_sets` and `leaderboard_snapshots`, updates uniqueness constraints*

> [!NOTE]
> If Docker is unavailable locally, apply migrations directly using the `DATABASE_URL` from your Supabase project settings with any PostgreSQL client (e.g., `psql`, DataGrip, or a Node.js script using `pg`).

### Step 2: Configure Supabase Auth Settings
In the Supabase Dashboard:
1. Navigate to **Authentication → Providers → Email**.
2. **CRITICAL**: Toggle **OFF** `Allow new users to sign up`. (Accounts must only be provisioned by the Super Admin via seed scripts or `/admin/users/new`).
3. Set **Rate Limits**:
   - `Sign-ins per 5 minutes per IP`: Set to `60` or higher to prevent auditorium/lab IP throttling if testing on a shared network.

---

## 4. Production Account Provisioning (Initial Seed)

Before opening the app to staff, run the seed scripts with production credentials:

```sh
# In your secure environment (or temporarily in .env.local pointing to remote Supabase):
NEXT_PUBLIC_SUPABASE_URL=https://<your-project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<production-anon-key>
SUPABASE_SERVICE_ROLE_KEY=<production-service-role-key>

# Super Admin Account
COMPETITION_ADMIN_EMAIL=superadmin@institution.edu
COMPETITION_ADMIN_PASSWORD=<strong-random-password>

# Master Lab Admin
MASTER_LAB_ADMIN_EMAIL=masterlab@institution.edu
MASTER_LAB_ADMIN_PASSWORD=<strong-random-password>

# HOD and Principal accounts for read-only standings
HOD_EMAIL=hod.cse@institution.edu
HOD_PASSWORD=<strong-random-password>

PRINCIPAL_EMAIL=principal@institution.edu
PRINCIPAL_PASSWORD=<strong-random-password>
```

Run the seeders:
```sh
# Provision Super Admin
pnpm admin:sync

# Provision Master Lab Admin, HOD, and Principal
pnpm seed:staff
```

---

## 5. Web Application Hosting (Vercel)

### Step 1: Import Project
1. Go to [vercel.com](https://vercel.com) and click **Add New → Project**.
2. Import your fork and select the branch you want to deploy.

### Step 2: Environment Variables
Set these values in **Project Settings → Environment Variables**. Use a separate Supabase project for previews so test accounts and results stay isolated from your competition.

| Variable Name | Value | Scope |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_APP_URL` | `https://your-domain.example` (optional, used for sharing links) | Production |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<your-project-ref>.supabase.co` | Production, Preview |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Your remote Supabase anon key | Production, Preview |
| `SUPABASE_SERVICE_ROLE_KEY` | Your remote Supabase service role key | Production, Preview |
| `HR_COOKIE_ENCRYPTION_KEY` | A stable, server-only secret for saved HackerRank sessions | Production, Preview |
| `HACKERRANK_SYNC_SECRET` | Only for scheduled sync. Configure the matching Supabase job as described below. | Production |
| `NEXT_TELEMETRY_DISABLED` | `1` | Production, Preview |

### Step 3: Build & Output Settings
- **Framework Preset**: Next.js
- **Build Command**: `pnpm build`
- **Output Directory**: `.next`
- **Node.js Version**: `24.x`

Click **Deploy**.

### Step 4: Verify your instance

Use sample accounts and results in a separate test project before importing event data.

1. Open `/admin` in a signed-out browser and confirm it denies access. Sign in at `/login` and check that **Create competition** and **Add staff account** open their forms.
2. Publish a test round with more than ten participants. Open its standings in a second browser and select **Projector mode**. Check the first and last rows at the venue’s display resolution. With reduced motion off, check automatic paging, pause, resume and fullscreen.
3. Publish a score change. Confirm that both views show the new leader without a reload. If realtime is unavailable, keep both tabs visible and allow a 30-second polling interval.
4. If you use scheduled HackerRank sync, verify that a new result reaches an approved set with the lab browser closed. Check the last sync time and any errors before starting the event.

---

## 6. Contest Configuration Walkthrough

### Step 1: Create the Competition
1. Sign in to your deployment at `/login` with the Super Admin account.
2. Navigate to `/admin/competitions/new`.
3. Provide:
   - **Competition Name**: e.g., `Code Clash 2026 Finals`
   - **Contest Date**: Event date
   - **Top-K Cutoff**: e.g., `10` (Qualifies Top 10 contestants for next round)
4. Click **Create Competition**.

### Step 2: Register Contest Sets with Rounds
For each contest set (`Set A`, `Set B`, `Set C`, `Set D`) and each round:
1. On the competition detail page, click **+ Add Set**.
2. Select the **Number of Rounds** using the pill buttons (`1`, `2`, `3`, `4`).
3. For each round, enter the corresponding **HackerRank Slug** (e.g., `codeclash-2026-round1-seta` for Round 1 of Set A).
4. Enter:
   - **Set Name**: `Set A`
   - **Set Code**: `setA`
   - **HackerRank Session Cookie** *(Only if contest is private)*:
     - Inspect your browser cookies on `hackerrank.com` while logged in as contest organizer.
     - Copy the value of the `_hr_session` cookie and paste it here. *(Encrypted with AES-256-GCM and stored server-side only.)*
5. Click **Add Set**. This creates one `contest_sets` row per round (e.g., Round 1 `setA`, Round 2 `setA`).
6. Repeat for Sets B, C, and D.

> [!NOTE]
> Each round has its own leaderboard snapshot. Scores do not carry over. Use the round selector to switch between published rounds.

---

## 7. Event-Day Operational Runbook

```
+----------------------------------------------------------------------------------+
|                             EVENT TIMELINE SCHEDULE                              |
+----------------------------------------------------------------------------------+
| T - 60 min | Pre-Flight Checks: Verify Supabase status & HackerRank API slugs   |
| T - 15 min | Setup Auditorium Display: Open /leaderboard in Projector Mode       |
| T - 00 min | Round 1 Begins (Participants code on HackerRank)                   |
| T + 40 min | Round 1 Ends. Submissions freeze.                                  |
| T + 42 min | Master Lab Admin enables Auto-Sync for Round 1 sets (30 s polling)  |
| T + 47 min | Super Admin reviews, approves, generates & publishes Round 1 snap  |
| T + 48 min | Auditorium Projector refreshes on publication            |
| T + 55 min | Round 2 Begins — repeat ingestion steps for Round 2 sets           |
| T + 140 min| HOD and Principal review and export the published standings       |
+----------------------------------------------------------------------------------+
```

### Detailed Event Steps:

#### 1. Pre-Flight Verification (T - 60 min)
- Super Admin opens `/admin/competitions/[id]`.
- Confirm all sets across all rounds are active with valid HackerRank slugs.
- Run a dry test sync on a test contest set to confirm outbound API connectivity.

#### 2. Projector Screen Setup (T - 15 min)
- On the hall/auditorium presentation PC:
  1. Open the public leaderboard: `https://<your-app-domain>/leaderboard?comp=code-clash-2026-finals`.
  2. Click the **⛶ Projector** button in the control bar.
  3. Click **⛶ Fullscreen**.
  4. Confirm that the projector shows live standings.
- The screen listens for Supabase Realtime notifications and fetches updated standings through the API. It checks every two minutes for missed updates, or every 30 seconds without a connection.

#### 3. Ingestion Phase (Immediately After Each Round Ends)
- **Master Lab Admin** logs in at `/login` (redirects to `/upload`).
- With background sync configured, verify the per-set **Last successful sync** in the upload portal. Approved live sets continue syncing after staff close their tabs. Without background sync, keep the upload dashboard open.

#### Enable background HackerRank sync

1. Apply the database migrations through `20261222000000_hackerrank_sync_cutoff.sql`.
2. Generate a random secret (for example, `openssl rand -hex 32`). Set it as the server-only `HACKERRANK_SYNC_SECRET` in the app environment and redeploy.
3. In Supabase Vault, save the same value as `hackerrank_sync_secret`. Save the full production endpoint URL, such as `https://your-domain.example/api/jobs/hackerrank-sync`, as `hackerrank_sync_url`.
4. Run [the log cleanup SQL](../supabase/jobs/hackerrank-log-cleanup.sql) and [the scheduler SQL](../supabase/jobs/hackerrank-sync.sql) in the Supabase SQL editor. The scheduler script leaves sync paused on install or update.
5. After approving a set and checking that the app is online, enable `hackerrank-live-sync` in Supabase Cron. Check the **Last successful sync** timestamp in the upload portal.

Every 30 seconds, the job dispatches one due set per competition. Multiple sets, retries and slow requests can extend the interval for an individual set. Each competition stops syncing at midnight India time immediately after its contest date. Published results remain visible. **End leaderboard** stops sync early and takes the results offline. When no eligible sets remain, the job pauses itself. Enable it again for the next event. Leave `hackerrank-log-cleanup` active.

At minute 16 of each hour, cleanup deletes completed runs of these two jobs older than 24 hours. At 400 MB (400,000,000 bytes) or more of total database usage, it keeps only the last hour. PostgreSQL can reuse the space after vacuuming. The reported database size may stay the same. Cleanup leaves competition data and other jobs untouched.

To remove the sync job permanently, run `select cron.unschedule('hackerrank-live-sync');` and remove the app secret to restore browser-driven syncing.

#### 4. Review & Cross-Set Collision Check
- **Super Admin** opens `/admin/competitions/[id]`.
- For each pending upload, click **Review →**.
- **Collision Detection**: If any participant's HackerRank handle was used in more than one contest set within the same round, an alert banner appears.
- If verified legitimate or resolved, click **Approve Upload**. (If invalid, enter rejection reason and click **Reject**).

#### 5. Ranking Engine & Tie-Breakers
- Super Admin navigates to **⚙ Configure Tie-Breakers** (`/admin/competitions/[id]/rules`).
- Confirm default tie-breaking hierarchy:
  1. Total Score (`DESC`)
  2. Problems Solved (`DESC`)
  3. Cumulative Time Penalty (`ASC`)
  4. Last Accepted Submission Time (`ASC`)
  5. Incorrect Submissions Count (`ASC`)
- Click **Save & Approve Rules**.

#### 6. Consolidation & Official Publication
- Super Admin clicks **⚡ Generate New Snapshot**.
  - The ranking engine computes Olympic shared ranks and identifies Top-K qualifiers.
  - If identical scores exist right at the Top-K cutoff line, contestants are flagged with `⚠️ BOUNDARY_REVIEW`.
- Super Admin reviews draft snapshot v1.
- Super Admin clicks **Publish Live →**.
  - Status transitions to `PUBLISHED`.
  - The public leaderboard and auditorium projector refresh automatically when new standings are published.

#### 7. Review and export published results
1. Sign in as HOD or Principal at `https://<your-app-domain>/login`. The app opens `/leaderboard` with read-only access.
2. Confirm the competition name and choose the published round. Check the qualifying spots and review any ties at the cutoff.
3. For a complete round export, clear the search field and select **All**. Choose **Export** → **Export CSV** or **Export PDF**. Both downloads reflect the current filters.

---

## 8. Troubleshooting & Incident Response

### Issue A: HackerRank Returns 401 Unauthorized or Empty Ranks
- **Root Cause**: The contest is configured as private on HackerRank and the session cookie expired.
- **Fix**: Log in to HackerRank as contest admin, copy the fresh `_hr_session` cookie, update the set's session cookie in the admin portal, and re-trigger sync.

### Issue B: Participant Appeared in Two Sets (Cross-Set Collision)
- **Root Cause**: Student logged into Set B after starting in Set A within the same round.
- **Fix**: Review timestamp of first submission. Super Admin can reject the duplicate upload or contact the physical lab invigilator.

### Issue C: Tie at Cutoff Line (`⚠️ BOUNDARY_REVIEW`)
- **Root Cause**: Two or more students have identical scores, solve counts, penalties, and submission times right at Rank 10.
- **Fix**: The spec mandates that ties at the boundary require Super Admin evaluation. Super Admin can adjust tie-breaker criteria (e.g. prioritize least incorrect submissions) and regenerate a new snapshot version (v2).

### Issue D: "Could not find the 'round_number' column" Error
- **Root Cause**: Migration `20261128000000_multi_round_support.sql` has not been applied to the remote database.
- **Fix**: Run `supabase db push` after `supabase login` and `supabase link`, or apply the migration SQL directly via `psql` or any PostgreSQL client using the `DATABASE_URL` from Supabase project settings.
