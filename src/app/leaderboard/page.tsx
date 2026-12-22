import Link from 'next/link';
import { connection } from 'next/server';
import { Clock, Code2, Monitor } from 'lucide-react';
import { LeaderboardTable } from '@/app/competitions/[slug]/leaderboard/LeaderboardTable';
import { FatFooter } from '@/components/FatFooter';
import { ThemeSelect } from '@/components/ThemeSelect';
import { Button } from '@/components/ui/button';
import { getCachedLeaderboardData } from '@/lib/leaderboard/cache';
import type { LeaderboardStatusFilter } from '@/lib/leaderboard/view-helpers';
import { WaitForStandings } from './live-updates';

export const metadata = {
  title: {
    absolute: 'CodeClash — Live Leaderboard',
  },
  description: 'Consolidated standings and Top-K qualifiers for CodeClash.',
};

export const instant = false;

interface PageProps {
  searchParams?: Promise<{ comp?: string; round?: string; q?: string; status?: string }>;
}

function normalizeStatusParam(rawStatus?: string): LeaderboardStatusFilter {
  const normalized = rawStatus?.trim().toLowerCase();
  if (normalized === 'qualified') return 'qualified';
  if (normalized === 'boundary' || normalized === 'boundary review') return 'boundary';
  return 'all';
}

function formatContestDate(value?: string | null): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString('en-US', {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function LeaderboardHeader({ projectorHref }: { projectorHref: string }) {
  return (
    <header className="border-b border-border">
      <div className="mx-auto flex h-20 max-w-7xl items-center justify-between gap-2 px-4 sm:gap-3 sm:px-10">
        <Button asChild variant="link" className="p-0 text-lg font-bold sm:text-xl [&_svg]:size-6 sm:[&_svg]:size-7">
          <Link href="/">
            <Code2 aria-hidden="true" />
            CodeClash
          </Link>
        </Button>
        <div className="flex items-center gap-2 sm:gap-3">
          <ThemeSelect />
          <Button asChild variant="outline" className="px-2.5 sm:px-4">
            <Link href={projectorHref} aria-label="Projector mode">
              <Monitor aria-hidden="true" />
              <span className="hidden sm:inline">Projector mode</span>
              <span className="sm:hidden">Projector</span>
            </Link>
          </Button>
        </div>
      </div>
    </header>
  );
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
  const initialQuery = resolvedParams?.q ?? '';
  const initialStatus = normalizeStatusParam(resolvedParams?.status);

  const data =
    requestedRound !== undefined
      ? await getCachedLeaderboardData(requestedSlug, requestedRound)
      : await getCachedLeaderboardData(requestedSlug);

  const projectorParams = new URLSearchParams();
  const projectorSlug = data.competition?.slug ?? requestedSlug;
  if (projectorSlug) projectorParams.set('comp', projectorSlug);
  if (requestedRound !== undefined) projectorParams.set('round', String(requestedRound));
  const projectorQs = projectorParams.toString();
  const projectorHref = projectorQs
    ? `/leaderboard/projector?${projectorQs}`
    : '/leaderboard/projector';

  const waitForStandings = (
    <WaitForStandings
      competitionId={data.competition?.competition_id}
      slug={requestedSlug}
      round={requestedRound}
      currentRound={data.currentRound}
      version={data.snapshot?.version}
      status={data.status}
    />
  );

  if (data.status === 'NOT_FOUND_FOR_SLUG') {
    return (
      <div className="min-h-screen bg-background text-foreground flex flex-col justify-between">
        <LeaderboardHeader projectorHref={projectorHref} />

        <main className="mx-auto max-w-md px-5 py-16 text-center">
          <Clock className="mx-auto mb-4 size-8 text-muted-foreground" aria-hidden="true" />
          <h1 className="text-xl font-semibold">Leaderboard not published yet</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            The competition{' '}
            <span className="font-mono text-foreground">{requestedSlug}</span> either does not
            exist or has not been published yet.
          </p>
          <Link
            href="/leaderboard"
            className="mt-5 inline-block text-sm font-medium text-primary hover:underline"
          >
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
      <div className="min-h-screen bg-background text-foreground flex flex-col justify-between">
        <LeaderboardHeader projectorHref={projectorHref} />

        <main className="mx-auto max-w-md px-5 py-16 text-center">
          <Clock className="mx-auto mb-4 size-8 text-muted-foreground" aria-hidden="true" />
          <h1 className="text-xl font-semibold">No active competition</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            There are currently no published competitions available for public view. Please check
            back later.
          </p>
          <Link
            href="/"
            className="mt-5 inline-block text-sm font-medium text-primary hover:underline"
          >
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
  const formattedContestDate = formatContestDate(activeComp.contest_date);

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col justify-between">
      <div>
        <LeaderboardHeader projectorHref={projectorHref} />

        <main className="mx-auto max-w-7xl px-5 py-9 sm:px-10">
          {currentSnapshot && data.entries.length > 0 ? (
            <LeaderboardTable
              competitionId={activeComp.competition_id}
              key={`${activeComp.competition_id}-${data.viewingRound}`}
              entries={data.entries}
              topK={activeComp.top_k}
              competitionName={activeComp.competition_name}
              competitionDescription={activeComp.description}
              competitionSlug={activeComp.slug}
              contestDate={formattedContestDate}
              snapshotVersion={currentSnapshot.version}
              namesRevision={data.namesRevision}
              isDraft={isDraft}
              tieBreakers={data.tieBreakers}
              lastUpdated={currentSnapshot.published_at || currentSnapshot.generated_at}
              rounds={data.rounds}
              currentRound={data.currentRound}
              viewingRound={data.viewingRound}
              initialQuery={initialQuery}
              initialStatus={initialStatus}
            />
          ) : (
            <div className="space-y-8">
              <div>
                <p className="mb-2 text-xs font-medium uppercase text-muted-foreground">
                  The CodeClash challenge
                </p>
                <h1 className="text-3xl font-bold sm:text-4xl">{activeComp.competition_name}</h1>
                <p className="mt-3 text-sm text-muted-foreground">
                  {activeComp.description ||
                    'Consolidated rankings across all contest sets with automated tiebreaker resolution.'}
                  {formattedContestDate ? <span> · {formattedContestDate}</span> : null}
                </p>
              </div>

              <div className="rounded-xl border border-border bg-card p-12 text-center sm:p-16">
                <Clock className="mx-auto mb-4 size-8 text-muted-foreground" aria-hidden="true" />
                {waitForStandings}
                <h2 className="text-lg font-semibold text-foreground">Results under evaluation</h2>
                <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
                  Contest submissions are currently being verified across participating contest sets.
                  Official rankings will appear here once verified.
                </p>
              </div>
            </div>
          )}
        </main>
      </div>

      <FatFooter currentCompetitionSlug={activeComp.slug} />
    </div>
  );
}
