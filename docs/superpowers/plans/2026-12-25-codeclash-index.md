# CodeClash Index Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver the selected Index design and medal podium across the public competition pages.

**Architecture:** Scope the local font, theme and artwork to public views. Keep current Next.js data loading, client updates and export handlers. Compute the podium from official ranks in the current entries.

**Tech Stack:** Next.js 16 App Router, React 19, CSS Modules, Tailwind 4, Vitest, Playwright.

**Spec:** [Approved Index design](../specs/2026-12-25-codeclash-index-design.md)

## Global Constraints

Use local Archivo, #1b1d1a ink, #f8f7f2 paper, #c43515 accent, 1152px content width. Keep system, light and dark themes and dark projector. Preserve all routes, actions, scoring, publication and permissions. No new dependencies, backend changes or preview data in the product.

## Review Focus

- Shared ranks and small competitions must only show occupied places.
- Filtering and exporting must leave the round podium intact.
- Long names and scores must fit a phone.
- Theme changes must leave projector text legible.
- Short screens and a partial last page must retain paging and ticker access.

### Task 1 — Public shell and homepage

**Files and interfaces.** Create `src/components/competition/PublicView.tsx` and `PublicView.module.css` for `PublicView({ children, projector? })`, `PublicHeader({ projectorHref? })`, `Brand()`, `Knights()` and shared styling. Update `src/components/ThemeSelect.tsx` with an optional compact mode, `src/app/page.tsx` and a colocated home CSS module.

- [ ] Check the existing home heading against `expect(heading).toHaveText(/Every lab\.\s*One ranking\./)`. The old heading reads CodeClash.
- [ ] Implement the shared view, mark, navigation and themes, two-column homepage, illustrated hero and four contest facts. Preserve links and focus indicators.
- [ ] Check the home heading, navigation, theme switching and contest anchor on desktop and phone. Verify the sign-in page still uses its original styles.

### Task 2 — Live standings and podium

**Files and interfaces.** Add `getPodium(entries: CachedLeaderboardRow[])` to `src/lib/leaderboard/view-helpers.ts` returning occupied ranks and their participants. Test in `tests/unit/leaderboard-view-helpers.test.ts`. Update `src/app/leaderboard/page.tsx`, `src/app/competitions/[slug]/leaderboard/LeaderboardTable.tsx` and `src/components/leaderboard/ranking.tsx`. Add scoped styles and podium in `src/components/leaderboard/`.

- [ ] Test ties, gaps and fewer than three competitors using the existing row factory. Check `expect(getPodium(rows).map(p => p.rank)).toEqual([1, 3])` for ranks 1, 1, 3, 4 and `expect(getPodium([])).toEqual([])`.
- [ ] Run `pnpm exec vitest run tests/unit/leaderboard-view-helpers.test.ts` and confirm the new tests fail before adding the helper.
- [ ] Group the official top ranks. Render medal cards above the full board with outlined numerals, movement and accurate tie labels. Keep cards independent of filters.
- [ ] Use the public shell for all states. Style statistics, search, filters, Export menu, rows, cutoff, live status and print layout. Preserve all existing callbacks, feedback and round links.
- [ ] Rerun the unit tests. Check `expect(podium).toHaveText(originalText)` after search, compare visible rows with exported results, and verify `document.documentElement.scrollWidth <= innerWidth` at 390px with long names.

### Task 3 — Hall display and verification

**Files and interfaces.** Use the public components and rank movement in `src/app/leaderboard/projector/ProjectorView.tsx` and `ProjectorView.module.css`. Retain existing props and update effects.

- [ ] Check the current display for the approved dark theme and ten visible rows at 1280×720.
- [ ] Implement the two-column layout, medal ranks, target, news and controls. Use the shared illustration while waiting. Preserve shortcuts, reduced motion and the 15-second rotation.
- [ ] Check `expect(rows).toHaveCount(10)` and that the tenth row ends above the ticker. Page to the final partial group, toggle waiting and fullscreen, then return to the same round. Check dark projector under a light preference.
- [ ] Run `pnpm lint`, `pnpm typecheck`, `pnpm test:permissions`, `pnpm build` and `git diff --check`. Review scoped changes against the approved design.
