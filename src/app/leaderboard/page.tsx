import Link from 'next/link';
import { ThemeSelect } from '@/components/ThemeSelect';
import { connection } from 'next/server';
import { LeaderboardTable } from '@/app/competitions/[slug]/leaderboard/LeaderboardTable';
import { WaitForStandings } from './live-updates';
import { FatFooter } from '@/components/FatFooter';
import { getCachedLeaderboardData } from '@/lib/leaderboard/cache';

export const metadata = {
  title: 'Live Leaderboard | Code Clash 2026',
  description: 'Consolidated standings and Top-K qualifiers for Code Clash 2026',
};

export const instant = false;

interface PageProps {
  searchParams?: Promise<{ comp?: string; round?: string }>;
}

export default async function LeaderboardPage({ searchParams }: PageProps) {
  await connection();
  const resolvedParams = searchParams ? await searchParams : undefined;
  const requestedSlug = resolvedParams?.comp?.trim() || undefined;
  const parsedRound = resolvedParams?.round ? Number.parseInt(resolvedParams.round, 10) : undefined;
  const requestedRound =
    parsedRound !== undefined && Number.isFinite(parsedRound) && parsedRound > 0
      ? parsedRound
      : undefined;

  const data = requestedRound !== undefined
    ? await getCachedLeaderboardData(requestedSlug, requestedRound)
    : await getCachedLeaderboardData(requestedSlug);

  const waitForStandings = (
    <WaitForStandings
      slug={requestedSlug}
      round={requestedRound}
      currentRound={data.currentRound}
      version={data.snapshot?.version}
      status={data.status}
    />
  );

  if (data.status === 'NOT_FOUND_FOR_SLUG') {
    return (
      <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-50 flex flex-col justify-between">
        <header className="atlas-public-header border-b h-16 flex items-center justify-between px-4 sm:px-8">
          <Link href="/" className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 hover:text-indigo-600 dark:hover:text-indigo-400">
            Code Clash
          </Link>
          <ThemeSelect />
        </header>

        <main className="max-w-md mx-auto p-8 text-center">
          <svg className="size-8 mx-auto text-zinc-400 mb-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <path d="M12 6v6l4 2" />
          </svg>
          <h1 className="text-xl font-medium">Leaderboard not published yet</h1>
          <p className="text-xs text-zinc-500 mt-2">
            The competition <span className="font-mono text-zinc-700 dark:text-zinc-300">{requestedSlug}</span> either does not exist or has not been published yet.
          </p>
          <Link href="/leaderboard" className="mt-4 inline-block text-xs text-indigo-600 dark:text-indigo-400 hover:underline">
            View latest published leaderboard &rarr;
          </Link>
        </main>

        {waitForStandings}
        <FatFooter />
      </div>
    );
  }

  if (data.status === 'NO_ACTIVE_COMPETITION' || !data.competition) {
    return (
      <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-50 flex flex-col justify-between">
        <header className="atlas-public-header border-b h-16 flex items-center justify-between px-4 sm:px-8">
          <Link href="/" className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 hover:text-indigo-600 dark:hover:text-indigo-400">
            Code Clash
          </Link>
          <ThemeSelect />
        </header>

        <main className="max-w-md mx-auto p-8 text-center">
          <svg className="size-8 mx-auto text-zinc-400 mb-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <path d="M12 6v6l4 2" />
          </svg>
          <h1 className="text-xl font-medium">No active competition</h1>
          <p className="text-xs text-zinc-500 mt-2">
            There are currently no published competitions available for public view. Please check back later.
          </p>
          <Link href="/" className="mt-4 inline-block text-xs text-indigo-600 dark:text-indigo-400 hover:underline">
            &larr; Return to homepage
          </Link>
        </main>

        {waitForStandings}
        <FatFooter />
      </div>
    );
  }

  const activeComp = data.competition;
  const currentSnapshot = data.snapshot;
  const isDraft = currentSnapshot?.status === 'DRAFT';

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-50">
      {/* Clean Header */}
      <header className="atlas-public-header sticky top-0 z-30 border-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 sm:min-h-16">
            <div className="flex items-center gap-3">
              <Link
                href="/"
                className="font-semibold text-sm text-zinc-900 dark:text-zinc-100 hover:text-indigo-600 dark:hover:text-indigo-400"
              >
                Code Clash
              </Link>
              <span className="text-zinc-300 dark:text-zinc-700">/</span>
              <span className="atlas-nav-label text-sm text-zinc-600 dark:text-zinc-400 truncate max-w-xs sm:max-w-md">
                Official Leaderboard
              </span>
            </div>

            <div className="ml-auto flex flex-wrap items-center justify-end gap-x-4 gap-y-1">
              {data.viewingRound === data.currentRound ? (
                <div className="atlas-live-label flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  <span className="size-2 rounded-sm bg-emerald-600 animate-pulse" />
                  <span>Current Leaderboard (Round {data.currentRound})</span>
                </div>
              ) : (
                <div className="atlas-nav-label flex items-center gap-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  <span className="size-2 rounded-sm bg-zinc-400" />
                  <span>Round {data.viewingRound} (Completed)</span>
                </div>
              )}
              <ThemeSelect />
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        {/* Contest Header */}
        <div className="atlas-leaderboard-hero border-b pb-6 mb-8">
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
            <div className="space-y-2">
              <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-balance text-zinc-900 dark:text-zinc-50">
                {activeComp.competition_name} Standings
              </h1>
              <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-400 max-w-2xl leading-relaxed">
                {activeComp.description || 'Consolidated rankings across all contest sets with automated tiebreaker resolution and qualifier cutoff evaluation.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-zinc-600 dark:text-zinc-300 shrink-0">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                <svg className="size-3.5 text-zinc-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="4" width="18" height="18" rx="2" />
                  <path d="M16 2v4M8 2v4M3 10h18" />
                </svg>
                {new Date(activeComp.contest_date).toLocaleDateString(undefined, {
                  weekday: 'short',
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                })}
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg atlas-positive border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-medium">
                <svg className="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
                  <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
                  <path d="M4 22h16" />
                  <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
                  <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
                  <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
                </svg>
                Top {activeComp.top_k} Qualifiers
              </span>
            </div>
          </div>
        </div>

        {/* Contestant Leaderboard Table */}
        {currentSnapshot && data.entries.length > 0 ? (
          <LeaderboardTable
            key={`${activeComp.competition_id}-${data.viewingRound}`}
            entries={data.entries}
            topK={activeComp.top_k}
            competitionName={activeComp.competition_name}
            competitionSlug={activeComp.slug}
            snapshotVersion={currentSnapshot.version}
            namesRevision={data.namesRevision}
            isDraft={isDraft}
            tieBreakers={data.tieBreakers}
            lastUpdated={currentSnapshot.published_at || currentSnapshot.generated_at}
            rounds={data.rounds}
            currentRound={data.currentRound}
            viewingRound={data.viewingRound}
          />
        ) : (
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-12 sm:p-16 text-center">
            <svg className="size-8 mx-auto text-zinc-400 mb-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 6v6l4 2" />
            </svg>
            {waitForStandings}
            <h2 className="text-lg font-medium text-zinc-900 dark:text-zinc-100">
              Results under evaluation
            </h2>
            <p className="mt-2 text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 max-w-md mx-auto">
              Contest submissions are currently being verified across participating contest sets. Official rankings will appear here once verified.
            </p>
          </div>
        )}
      </main>

      <FatFooter currentCompetitionSlug={activeComp.slug} />
    </div>
  );
}
