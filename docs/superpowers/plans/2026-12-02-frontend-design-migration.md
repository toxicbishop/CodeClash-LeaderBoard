# CodeClash Frontend Design Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Migrate the fresh CodeClash frontend design (landing page, live leaderboard, and dedicated dark auditorium projector view) from `C:\Code\cc-leaderboard` (TanStack Start) into `c:\Code\Repo\Code-Clash-Leaderboard` (Next.js 16 App Router + Supabase) while preserving all existing backend data flows, exports, auth portals, and tests.

**Architecture:** Port the `cc-leaderboard` OKLCH design tokens, `Inter` + `JetBrains Mono` typography, and `Button`/`Input` UI primitives into the Next.js App Router alongside the existing `--atlas-*` admin tokens so `/admin/*`, `/upload/*`, and `/login` remain intact. Promote `/` (`src/app/page.tsx`) to the new public landing page, move the canonical sign-in entry to `/login`, split the leaderboard into `/leaderboard` and `/leaderboard/projector` backed by real `getCachedLeaderboardData()` + `/api/leaderboard` polling (replacing the `cc-leaderboard` simulated data), and keep CSV/PDF/Print exports and round switching.

**Tech Stack:** Next.js 16.4.6 (App Router, `cacheComponents: true`, `next/font/google`, `next/image`), React 19.3.1, Tailwind CSS v4, `tw-animate-css`, `lucide-react`, `framer-motion`, `canvas-confetti`, `@radix-ui/react-slot`, `class-variance-authority`, `clsx`, `tailwind-merge`, Vitest 5, Playwright.

**Spec:** Source design analyzed directly from `C:\Code\cc-leaderboard` (`src/styles.css`, `src/routes/__root.tsx`, `src/routes/index.tsx`, `src/routes/leaderboard.tsx`, `src/routes/leaderboard.index.tsx`, `src/routes/leaderboard.projector.tsx`, `src/components/leaderboard/live-state.tsx`, `src/components/leaderboard/ranking.tsx`, `src/lib/leaderboard-sample.ts`).

---

## Global Constraints

- **Next.js 16 compliance:** Read `node_modules/next/dist/docs/` guides before editing App Router pages, `proxy.ts`, or `next/font` / `next/image` configuration (`cacheComponents: true` is enabled in `next.config.ts`).
- **CSP compliance (`next.config.ts`):** Keep `font-src 'self' data:` and `img-src 'self' data: blob: https:`. Load `Inter` and `JetBrains_Mono` via `next/font/google` (self-hosted by Next.js) rather than external `<link>` tags.
- **Media allowlist (`src/proxy.ts`):** `BLOCKED_MEDIA_REGEX` currently returns `403` for all image/SVG paths except `/logo.png`. Every new static image/SVG added to `public/` (e.g., `/favicon.svg`) must be allowlisted in `src/proxy.ts` and `config.matcher`. Note: `public/logo.png` (1536×550, 1,178,192 bytes) is already the exact `codeclash-knights.png` artwork and is already allowlisted.
- **No data loss / backend parity:** Preserve `getCachedLeaderboardData()`, `/api/leaderboard` polling contract, `DRAFT` preview banner, `BOUNDARY_REVIEW` warnings, multi-round switching (`?comp=&round=`), and CSV / PDF (`pdfmake`) / Print export functionality.
- **No simulation on production routes:** Replace `cc-leaderboard`'s `sampleParticipants` / `advanceScores` simulation with real `CachedLeaderboardRow[]` data and real rank-delta tracking across 5-second `/api/leaderboard` polls. Show real `Contest date`, `Last synced` / `Leading score` instead of a fake countdown timer.
- **Mobile-first across the app:** Remove `MobileDeviceBlocker` everywhere across the app (`src/app/layout.tsx` and delete or decouple `src/components/MobileDeviceBlocker.tsx`).
- **Admin portal continuity:** Preserve `--atlas-*` CSS classes and `[data-theme="light|dark"]` support in `src/app/globals.css` for `/admin/*`, `/upload/*`, `/login`, and policy pages.

## Review Focus

- **Nullable `problems_solved` & `penalty` values:** Real Supabase uploads can have `problems_solved === null` or `penalty === null`; the leaderboard table and projector rows must render `—` rather than `null/8` or `NaNm`.
- **Root route (`/`) vs Sign-in (`/login`) redirects & E2E tests:** Moving sign-in off `/` breaks `tests/signin.spec.ts`, `logout()` in `src/app/login/actions.ts`, and `ErrorPageShell.tsx` unless all three are updated to target `/login`.
- **Knights artwork & `/favicon.svg` delivery:** Use existing `/logo.png` (1536×550 knights illustration) for the hero and waiting screen, copy `public/favicon.svg` from `C:\Code\cc-leaderboard\public\favicon.svg`, and allowlist `/favicon.svg` in `src/proxy.ts`.
- **Projector forced `.dark` mode vs `ThemeSelect`:** `ThemeSelect` sets `data-theme="light"` on `<html>`; `.dark` on the `/leaderboard/projector` wrapper must still win over `:root[data-theme="light"]` so the projector hall display stays dark `#0B1220`.
- **Mobile usability (`MobileDeviceBlocker`):** Remove `MobileDeviceBlocker` from `src/app/layout.tsx` (and remove unused `src/components/MobileDeviceBlocker.tsx`) so mobile users can access every route cleanly.

---

## Architecture Mapping: `cc-leaderboard` -> `Code-Clash-Leaderboard`

| Concern | `C:\Code\cc-leaderboard` (TanStack) | `c:\Code\Repo\Code-Clash-Leaderboard` (Next.js) | Migration Strategy |
| --- | --- | --- | --- |
| Root layout & fonts | `src/routes/__root.tsx` (Google Fonts `<link>`) | `src/app/layout.tsx` (`localFont` Archivo + IBM Plex Mono) | Switch to `next/font/google` (`Inter`, `JetBrains_Mono`) keeping `--font-sans` / `--font-mono`; move `MobileDeviceBlocker` out of public layout |
| Styles & tokens | `src/styles.css` (OKLCH tokens, `.dark`, `.ticker-track`, `.live-dot`) | `src/app/globals.css` (`--atlas-*`, `zinc-*`, `[data-theme]`) | Merge OKLCH tokens & utilities into `globals.css`; update `@custom-variant dark` to match both `[data-theme="dark"]` and `.dark` |
| UI primitives | `src/components/ui/{button,input}.tsx`, `src/lib/utils.ts` | Inline Tailwind buttons/inputs | Port `cn()`, `Button`, `Input` with `'use client'` where needed |
| Landing page `/` | `src/routes/index.tsx` (Hero, knights img, `#contest` details) | `src/app/page.tsx` (currently LoginPage!) | Replace `src/app/page.tsx` with new public Home page; add subtle link to `/login`; keep `/login` as sign-in route |
| Leaderboard page | `src/routes/leaderboard.index.tsx` + `live-state.tsx` | `src/app/leaderboard/page.tsx` + `LeaderboardTable.tsx` | Redesign `LeaderboardTable.tsx` & `src/app/leaderboard/page.tsx` with `cc-leaderboard` layout, `RankBadge`, `RankDelta`, `Status`, `framer-motion`, URL query filters, while keeping real data, round switcher, and CSV/PDF/Print |
| Projector view | `src/routes/leaderboard.projector.tsx` (separate route, 10/page, waiting screen, confetti, ticker) | Inline `isProjectorMode` state inside `LeaderboardTable.tsx` | Create dedicated `/leaderboard/projector` route (`src/app/leaderboard/projector/page.tsx` + client view) linked from `/leaderboard` |
| Static assets | `public/favicon.svg`, remote Lovable knights URL | `public/logo.png` (exact 1536×550 knights artwork), `public/favicon.ico`, blocked by `src/proxy.ts` | Keep `/logo.png`, add `/favicon.svg` and allowlist `/favicon.svg` in `src/proxy.ts` |
| Unused leftover | `src/styles/site.css` (430KB Primer CSS, unimported) | N/A | Do **not** migrate |

---

### Task 1: Install UI & Animation Dependencies and Configure Fonts + Design Tokens

**Files:**
- Modify: `package.json`
- Modify: `src/app/layout.tsx`
- Modify: `src/app/globals.css`
- Create: `src/lib/utils.ts`
- Create: `src/components/ui/button.tsx`
- Create: `src/components/ui/input.tsx`

**Interfaces:**
- Produces:
  - `cn(...inputs: ClassValue[]): string` in `src/lib/utils.ts`
  - `Button` & `buttonVariants` in `src/components/ui/button.tsx`
  - `Input` in `src/components/ui/input.tsx`
  - CSS variables `--primary`, `--brand`, `--gold`, `--silver`, `--bronze`, `--rank-up`, `--rank-down`, `--highlight`, `--success`, `--warning`, `--card`, `--muted`, `--secondary`, `--accent`, `--border`, `--input`, `--ring`, plus `.ticker-track`, `.live-dot`, `.tabular`, `.projector-ranks` in `src/app/globals.css`

- [ ] **Step 1: Install frontend packages with pnpm**

Run:
```powershell
pnpm add lucide-react framer-motion canvas-confetti clsx tailwind-merge class-variance-authority @radix-ui/react-slot tw-animate-css
pnpm add -D @types/canvas-confetti
```
Expected: `package.json` and `pnpm-lock.yaml` updated cleanly with no peer dependency errors on React 19.

- [ ] **Step 2: Create `src/lib/utils.ts` and port `Button` and `Input` primitives**

Port `cn` from `C:\Code\cc-leaderboard\src\lib\utils.ts` into `src/lib/utils.ts`.
Port `src/components/ui/button.tsx` and `src/components/ui/input.tsx` from `C:\Code\cc-leaderboard` (`'use client';` at top of `button.tsx` since it wraps interactive props / `@radix-ui/react-slot`).

- [ ] **Step 3: Merge `cc-leaderboard` OKLCH tokens and utilities into `src/app/globals.css`**

Keep existing `--atlas-*` variables, `.atlas-admin-header`, `.atlas-dashboard`, `.atlas-login-*`, and `@media print` rules intact.
Add `@import "tw-animate-css";`, the `@theme inline` color/radius/shadow mappings from `C:\Code\cc-leaderboard\src\styles.css`, the light `:root` OKLCH tokens (`--primary: oklch(0.379 0.146 265.5)`, `--brand: oklch(0.623 0.188 259.8)`, `--gold`, `--silver`, `--bronze`, `--rank-up`, `--rank-down`, `--highlight`, `--success`, `--warning`, etc.), `.dark` tokens (`--background: oklch(0.165 0.025 262)`, etc.), `.ticker-track`, `.live-dot`, `.tabular`, and `.projector-ranks` media queries.
Ensure `@custom-variant dark` matches `.dark`, `[data-theme="dark"]`, and system `prefers-color-scheme: dark` when no `data-theme` is set — and ensure `.dark` on a nested element (like `/leaderboard/projector`) overrides `:root[data-theme="light"]` tokens.

- [ ] **Step 4: Update `src/app/layout.tsx` fonts and remove `MobileDeviceBlocker` everywhere**

Replace `Archivo` / `IBM_Plex_Mono` `localFont` definitions in `src/app/layout.tsx` with `Inter` and `JetBrains_Mono` from `next/font/google` exposing `--font-sans` and `--font-mono` CSS variables so `font-src 'self'` CSP remains valid.
Remove `<MobileDeviceBlocker />` from `src/app/layout.tsx` and delete `src/components/MobileDeviceBlocker.tsx` so mobile users can access all routes without a blocking overlay.

- [ ] **Step 5: Verify TypeScript & CSS build**

Run: `pnpm typecheck`
Expected: Exit code 0 with zero TypeScript errors.

- [ ] **Step 6: Commit**

```bash
git add package.json pnpm-lock.yaml src/lib/utils.ts src/components/ui/ src/app/globals.css src/app/layout.tsx
git commit -m "feat(ui): add cc-leaderboard design tokens, fonts, and ui primitives"
```

---

### Task 2: Stage `/favicon.svg` and Update `src/proxy.ts` Allowlist

**Files:**
- Create: `public/favicon.svg` (copied from `C:\Code\cc-leaderboard\public\favicon.svg`)
- Modify: `src/proxy.ts:50,115-119`
- Modify: `src/app/layout.tsx:39-42` (icon metadata)

- [ ] **Step 1: Add `public/favicon.svg` and confirm `/logo.png` is reused**

Copy `C:\Code\cc-leaderboard\public\favicon.svg` to `public/favicon.svg`. Existing `public/logo.png` (1536×550, 1,178,192 bytes) is already the knights artwork and stays at `/logo.png`.

- [ ] **Step 2: Allowlist `/favicon.svg` in `src/proxy.ts`**

Update `src/proxy.ts` so both `/logo.png` and `/favicon.svg` bypass `BLOCKED_MEDIA_REGEX` (and update `config.matcher` to exclude `favicon.svg`).

- [ ] **Step 3: Write a unit/security test verifying allowed vs blocked media paths**

Extend `tests/unit/security-hardening.test.ts` asserting `/logo.png` and `/favicon.svg` are allowed while arbitrary `/*.png` or `/*.svg` paths still return `403`.

- [ ] **Step 4: Run security tests**

Run: `pnpm test:permissions`
Expected: PASS across all unit tests.

- [ ] **Step 5: Commit**

```bash
git add public/favicon.svg src/proxy.ts src/app/layout.tsx tests/unit/security-hardening.test.ts
git commit -m "feat(assets): add favicon.svg and allowlist in proxy"
```

---

### Task 3: Migrate the Public Landing Page to `/` and Consolidate Auth at `/login`

**Files:**
- Modify: `src/app/page.tsx` (replace LoginPage with new CodeClash landing page from `C:\Code\cc-leaderboard\src\routes\index.tsx`)
- Create: `src/components/HomeContestButton.tsx` (`'use client'` smooth-scroll helper respecting `prefers-reduced-motion`)
- Modify: `src/app/login/page.tsx` (add authenticated-user redirect check previously in `src/app/page.tsx:19-44`)
- Modify: `src/app/login/actions.ts:99,106` (redirect fallback / logout to `/login` or `/` as appropriate)
- Modify: `src/components/ErrorPageShell.tsx:87` ("Back to sign in" links to `/login`)
- Modify: `src/proxy.ts:56-60` (remove `isHomePath` auth cookie check so `/` is purely static/public)
- Modify: `tests/signin.spec.ts:10-19` (navigate to `/login` instead of `/`)

- [ ] **Step 1: Update `src/app/login/page.tsx` with session redirect**

Move the authenticated-cookie redirect logic from `src/app/page.tsx:19-44` (`SUPER_ADMIN` -> `/admin`, `MASTER_LAB_ADMIN` -> `/upload`, `HOD`/`PRINCIPAL` -> `/leaderboard`) into `src/app/login/page.tsx` (with `await connection()`).

- [ ] **Step 2: Update `src/app/page.tsx` to render the `cc-leaderboard` landing page**

Implement the `HomePage` design from `C:\Code\cc-leaderboard\src\routes\index.tsx`:
- Header (`h-20`, `max-w-6xl`): `Code2` icon + `CodeClash` wordmark, `Home` active label, `The contest` smooth-scroll trigger, and a subtle `Admin sign in` link to `/login`.
- Hero (`#home-title`): `"The coding arena"` eyebrow with `--brand` hairlines, `CodeClash` display title, `"One competition. Every lab."`, `"Bring your best code. Take on the challenge. Make every solution count."`, primary CTA `View live leaderboard` -> `/leaderboard` (`Button` `size="lg"`), secondary CTA `Contest details`, and `next/image` rendering `/logo.png` (`width={1536} height={550} preload`).
- `#contest` overview band (`bg-secondary/50`): 4-column `<dl>` grid (`Format: Individual competition`, `Arena: Across every lab`, `Platform: HackerRank`, `Standings: One unified ranking`).
- Footer: `Code2` + `CodeClash — Built for the challenge.` + link to `/login` & GitHub repo (or existing policy links `/terms`, `/privacy`, `/fair-play`, `/tiebreakers`).

- [ ] **Step 3: Update auth redirects and E2E test**

- Update `src/components/ErrorPageShell.tsx:87` (`href="/login"`).
- Update `src/app/login/actions.ts:99,106` (`logout()` redirects to `/login` or `/`; unknown role redirects to `/login`).
- Update `tests/signin.spec.ts` lines 10-19 to visit `/login` for sign-in and assert redirect to `/admin`.
- Update `src/proxy.ts` so `/` is treated as a public route alongside `/leaderboard` and `/login`.

- [ ] **Step 4: Verify typecheck and unit tests**

Run: `pnpm typecheck && pnpm test:permissions`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/page.tsx src/components/HomeContestButton.tsx src/app/login/page.tsx src/app/login/actions.ts src/components/ErrorPageShell.tsx src/proxy.ts tests/signin.spec.ts
git commit -m "feat(home): migrate cc-leaderboard landing page to / and route sign-in to /login"
```

---

### Task 4: Create Shared Leaderboard Ranking Primitives & Real-Data Utilities

**Files:**
- Create: `src/components/leaderboard/ranking.tsx`
- Create: `src/lib/leaderboard/view-helpers.ts`
- Test: `tests/unit/leaderboard-view-helpers.test.ts`

**Interfaces:**
- Consumes: `CachedLeaderboardRow` from `src/lib/leaderboard/cache.ts`, `formatTimeTaken` from `src/lib/format/time.ts`
- Produces:
  - `RankBadge({ rank, isTied }: { rank: number; isTied?: boolean })`
  - `RankDelta({ delta }: { delta: number })`
  - `QualificationStatusBadge({ status, topK }: { status: CachedLeaderboardRow['qualification_status']; topK: number })`
  - `filterLeaderboardRows(rows: CachedLeaderboardRow[], query: string, status: 'all' | 'qualified' | 'boundary'): CachedLeaderboardRow[]`
  - `formatSolvedCount(solved: number | null): string` (returns e.g. `"6"` or `"—"` when `null`)
  - `computeRankDeltas(previous: CachedLeaderboardRow[], next: CachedLeaderboardRow[]): Map<string, number>`

- [ ] **Step 1: Write failing unit tests in `tests/unit/leaderboard-view-helpers.test.ts`**

Test:
- `filterLeaderboardRows` filters case-insensitively across `participant_name` and `external_id`, and filters by `'all'`, `'qualified'`, and `'boundary'`.
- `formatSolvedCount` returns `'—'` for `null` and stringified count for numbers.
- `computeRankDeltas` returns positive delta when rank improves (e.g. `4 -> 1` yields `+3`), negative when rank drops, and detects `hasNewLeader` when rank `1` participant changes.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/unit/leaderboard-view-helpers.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `src/lib/leaderboard/view-helpers.ts` and `src/components/leaderboard/ranking.tsx`**

Port `RankBadge`, `RankDelta`, and `Status` (`QualificationStatusBadge`) from `C:\Code\cc-leaderboard\src\components\leaderboard\ranking.tsx` using `lucide-react` (`Trophy`, `ArrowUp`, `ArrowDown`, `Minus`) and semantic tokens (`text-gold bg-gold/10`, `text-silver bg-silver/10`, `text-bronze bg-bronze/10`, `text-rank-up`, `text-rank-down`, `text-success`, `text-warning`). Adapt `Status` to accept `CachedLeaderboardRow['qualification_status']` (`QUALIFIED`, `BOUNDARY_REVIEW`, `NOT_QUALIFIED`) instead of hardcoded `10`.

- [ ] **Step 4: Run tests to verify pass**

Run: `pnpm vitest run tests/unit/leaderboard-view-helpers.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/leaderboard/view-helpers.ts src/components/leaderboard/ranking.tsx tests/unit/leaderboard-view-helpers.test.ts
git commit -m "feat(leaderboard): add ranking badges, delta indicators, and filter helpers"
```

---

### Task 5: Redesign `/leaderboard` with the New UI & Live Polling

**Files:**
- Modify: `src/app/leaderboard/page.tsx`
- Modify: `src/app/competitions/[slug]/leaderboard/LeaderboardTable.tsx`

**Interfaces:**
- Consumes: `getCachedLeaderboardData()` (`src/lib/leaderboard/cache.ts`), `readLeaderboard()` (`src/app/leaderboard/live-updates.tsx`), `usePolling()` (`src/lib/use-polling.ts`), `RankBadge`/`RankDelta`/`QualificationStatusBadge` (`src/components/leaderboard/ranking.tsx`), `filterLeaderboardRows`/`computeRankDeltas` (`src/lib/leaderboard/view-helpers.ts`), `exportLeaderboardPdf` (`src/lib/leaderboard/export-pdf.ts`)

- [ ] **Step 1: Update `src/app/leaderboard/page.tsx` header, empty states, and shell**

Replace the dark-navy `atlas-public-header` shell with `cc-leaderboard`'s clean 80px white/light header (`border-b border-border`), `Code2` + `CodeClash` home link, and a `Projector mode` `<Button asChild variant="outline">` linking to `/leaderboard/projector` (forwarding `?comp=` and `?round=` query params when present). Preserve `NOT_FOUND_FOR_SLUG`, `NO_ACTIVE_COMPETITION`, and `Results under evaluation` states with `<WaitForStandings />`, plus `<ThemeSelect />` and `<FatFooter />`.

- [ ] **Step 2: Redesign `LeaderboardTable.tsx` preserving all production features**

Refactor `LeaderboardTable.tsx` to match `C:\Code\cc-leaderboard\src\routes\leaderboard.index.tsx`:
- **Title & Round Controls:** Competition name, description, `DRAFT` warning banner (when `isDraft`), `BOUNDARY_REVIEW` warning banner (when `hasBoundaryTies`), and round switcher (`rounds` mapped to `<select>` or clean pill links preserving `?comp=&round=`).
- **3-Column Summary Strip (`grid-cols-3 divide-x border-y border-border py-5`):**
  1. `Participants` (`entries.length`)
  2. `Qualifying spots` (`Top ${topK}`)
  3. `Leading score` / `Contest date` (using real competition data since `Competition` has no end timestamp)
- **Filter & Action Toolbar:**
  - Search `Input` with `Search` icon and `X` clear button, optionally synced to URL `?q=&status=` via `window.history.replaceState` / Next `useSearchParams` + `useRouter`.
  - Segmented filter buttons (`All participants`, `Qualified`, `Boundary review` shown when `hasBoundaryTies`).
  - Action buttons: Pause/Resume auto-refresh (`Play` / `Pause`), Manual refresh (`RefreshCw`), `Export CSV`, `Export PDF`, `Print`.
- **Status Row:** `${filtered.length} participants · Round ${viewingRound}` on the left; live pulsing dot (`live-dot bg-success` or `bg-warning` when paused/draft), `Updated <time>`, and tiebreaker summary on the right.
- **Standings List (`role="table"` + `framer-motion` `motion.div layout={!reducedMotion}`):**
  - Desktop 7-column grid: `Rank` (`RankBadge` + `RankDelta`), `Participant` (name + `@handle`), `Set` (`set_code || set_name`), `Solved` (`formatSolvedCount(problems_solved)`), `Time` (`formatTimeTaken(penalty)`), `Score` (`total_score.toLocaleString()`), `Status` (`QualificationStatusBadge`).
  - Mobile responsive 3-column card row (`grid-cols-[72px_minmax(0,1fr)_auto]`) showing `Rank`, `Name / @handle / Status`, and `Score / Solved`.
  - Inline `Top ${topK} qualification cut-off` divider row between qualified and non-qualified rows when unfiltered.
  - Empty search state with `Clear filters` button.
- Remove the old inline `isProjectorMode` overlay from `LeaderboardTable.tsx` (replaced by Task 6's dedicated route).

- [ ] **Step 3: Verify typecheck and unit tests**

Run: `pnpm typecheck && pnpm test:permissions`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add src/app/leaderboard/page.tsx src/app/competitions/[slug]/leaderboard/LeaderboardTable.tsx
git commit -m "feat(leaderboard): migrate cc-leaderboard UI to /leaderboard with live Supabase data"
```

---

### Task 6: Build Dedicated `/leaderboard/projector` Route

**Files:**
- Create: `src/app/leaderboard/projector/page.tsx`
- Create: `src/app/leaderboard/projector/ProjectorView.tsx`

**Interfaces:**
- Consumes: `getCachedLeaderboardData()` (`src/lib/leaderboard/cache.ts`), `readLeaderboard()` (`src/app/leaderboard/live-updates.tsx`), `usePolling()` (`src/lib/use-polling.ts`), `RankDelta` (`src/components/leaderboard/ranking.tsx`), `computeRankDeltas` (`src/lib/leaderboard/view-helpers.ts`), `formatTimeTaken` (`src/lib/format/time.ts`)

- [ ] **Step 1: Create Server Component `src/app/leaderboard/projector/page.tsx`**

Mirror `src/app/leaderboard/page.tsx`'s `searchParams` (`?comp=&round=&view=`) and `await connection()` + `getCachedLeaderboardData(requestedSlug, requestedRound)`. Render `<ProjectorView />` with initial server data (and fallback waiting screen if no snapshot is published yet).

- [ ] **Step 2: Implement Client Component `src/app/leaderboard/projector/ProjectorView.tsx`**

Port `C:\Code\cc-leaderboard\src\routes\leaderboard.projector.tsx` with real live polling:
- Outer wrapper `<div className="dark min-h-screen bg-background text-foreground">` (forcing dark hall contrast regardless of `ThemeSelect`).
- **Header:** `Code2` + `CodeClash` + competition name, active round + live/paused indicator, and right-aligned large monospace metric (`Last updated` / `Top ${topK} cutoff` or competition date, since `Competition` has no `ends_at` timestamp).
- **Controls bar:** Back link (`ArrowLeft`) to `/leaderboard` (preserving `?comp=&round=`), `Ranks X–Y of N` range indicator, `Waiting screen` / `Show standings` toggle (`?view=waiting` via `router.replace`), Play/Pause auto-rotation (`Space`), and Fullscreen toggle (`F`, `Esc` navigates back to `/leaderboard` when not in fullscreen).
- **Standings view:** 2-column × 5-row (`PROJECTOR_PAGE_SIZE = 10`) grid (`projector-ranks md:grid-flow-col md:grid-cols-2 md:grid-rows-5`), 15s auto-pagination, oversized `01`/`02`/`03` gold/silver/bronze rank numerals, `#1` row highlight (`bg-highlight/40`), `RankDelta`, `Set` + `Solved` + `Time`, `framer-motion` `layout` animations, and dynamic `import('canvas-confetti')` celebration whenever a live poll detects a new `#1` leader (respecting `useReducedMotion()`).
- **Waiting view (`view === 'waiting'`):** Trophy icon, `CodeClash` headline, `"One competition. Every lab."`, and `/logo.png` (`next/image`, `width={1536} height={550}`).
- **Fixed bottom news ticker:** `CONTEST NEWS` badge + `.ticker-track` marquee announcing latest `#1` leader / climber and `competitionName · Top ${topK} advance`, pausing when `scrollPaused` is true.

- [ ] **Step 3: Verify typecheck and build**

Run: `pnpm typecheck && pnpm build`
Expected: Production build succeeds cleanly with `/`, `/login`, `/leaderboard`, and `/leaderboard/projector` compiled.

- [ ] **Step 4: Commit**

```bash
git add src/app/leaderboard/projector/
git commit -m "feat(projector): add dedicated /leaderboard/projector route with dark hall display"
```

---

### Task 7: Visual, Responsive & Functional Verification

**Files:**
- Modify (if needed): any visual/a11y fixes discovered during verification

- [ ] **Step 1: Run full automated test & typecheck suite**

Run:
```powershell
pnpm typecheck
pnpm lint
pnpm test:permissions
```
Expected: All typechecks, lint rules, and Vitest unit suites pass.

- [ ] **Step 2: Smoke-test desktop (1440×900) and mobile (390×844) in dev server**

Run `pnpm dev` and verify in browser (or Playwright):
- `/` renders the CodeClash landing page cleanly on desktop and mobile with working `/leaderboard` CTA and `#contest` smooth scroll.
- `/login` renders the administrator sign-in page and redirects authenticated admins properly.
- `/leaderboard` renders real or empty competition standings, search, status filter, round switcher, CSV/PDF/Print exports, and link to `/leaderboard/projector`.
- `/leaderboard/projector` renders dark hall standings, pagination, `?view=waiting`, `Space`/`F`/`Esc` keyboard shortcuts, and bottom ticker without horizontal overflow.

- [ ] **Step 3: Run Playwright sign-in test (if Supabase env is running)**

Run: `pnpm test:signin`
Expected: PASS.

- [ ] **Step 4: Final commit if any polish edits were made**

```bash
git status
```
Ensure working tree is clean before handoff.
