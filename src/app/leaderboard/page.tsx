import Link from 'next/link';
import { connection } from 'next/server';
import { Clock } from 'lucide-react';
import { LeaderboardTable } from '@/app/competitions/[slug]/leaderboard/LeaderboardTable';
import { FatFooter } from '@/components/FatFooter';
import { PublicHeader, PublicView } from '@/components/competition/PublicView';
import { StandingsTitle } from '@/components/leaderboard/StandingsTitle';
import styles from '@/components/leaderboard/Standings.module.css';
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

  const missingSlug = data.status === 'NOT_FOUND_FOR_SLUG';
  if (missingSlug || data.status === 'NO_ACTIVE_COMPETITION' || !data.competition) {
    return (
      <PublicView>
        <PublicHeader projectorHref={projectorHref} />
        <main className={styles.empty}>
          <Clock size={32} aria-hidden="true" />
          {missingSlug ? (
            <>
              <h1>Leaderboard not published yet</h1>
              <p>
                The competition <strong>{requestedSlug}</strong> either does not exist or has
                not been published yet.
              </p>
              <Link href="/leaderboard">View latest published leaderboard &rarr;</Link>
            </>
          ) : (
            <>
              <h1>No active competition</h1>
              <p>There are no published competitions available. Please check back later.</p>
              <Link href="/">&larr; Return to homepage</Link>
            </>
          )}
          {waitForStandings}
        </main>
        <FatFooter className="no-print" />
      </PublicView>
    );
  }

  const activeComp = data.competition;
  const currentSnapshot = data.snapshot;
  const isDraft = currentSnapshot?.status === 'DRAFT';
  const formattedContestDate = formatContestDate(activeComp.contest_date);

  return (
    <PublicView>
      <PublicHeader projectorHref={projectorHref} />
      <main className={styles.main}>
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
          <>
            <StandingsTitle
              title={activeComp.competition_name}
              description={activeComp.description}
              date={formattedContestDate}
              status="Waiting"
            />
            <section className={styles.empty}>
              <Clock size={32} aria-hidden="true" />
              {waitForStandings}
              <h2>Results under evaluation</h2>
              <p>Official rankings will appear here once submissions have been verified.</p>
            </section>
          </>
        )}
      </main>
      <FatFooter currentCompetitionSlug={activeComp.slug} className="no-print" />
    </PublicView>
  );
}
