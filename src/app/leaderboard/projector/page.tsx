import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { WaitForStandings } from '@/app/leaderboard/live-updates';
import { getCachedLeaderboardData } from '@/lib/leaderboard/cache';
import { ProjectorView } from './ProjectorView';

export const metadata: Metadata = {
  title: {
    absolute: 'CodeClash — Projector Standings',
  },
  description:
    'A high-contrast, hall-ready CodeClash display with live rankings, qualification cutoff, and contest news.',
  openGraph: {
    title: 'CodeClash — Projector Standings',
    description: 'CodeClash standings on the big screen.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
  },
};

export const instant = false;

interface ProjectorPageProps {
  searchParams?: Promise<{ comp?: string; round?: string; view?: string }>;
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

export default async function LeaderboardProjectorPage({ searchParams }: ProjectorPageProps) {
  await connection();
  const resolvedParams = searchParams ? await searchParams : undefined;
  const requestedSlug = resolvedParams?.comp?.trim() || undefined;
  const parsedRound = resolvedParams?.round
    ? Number.parseInt(resolvedParams.round, 10)
    : undefined;
  const requestedRound =
    parsedRound !== undefined && Number.isFinite(parsedRound) && parsedRound > 0
      ? parsedRound
      : undefined;
  const initialView =
    resolvedParams?.view?.trim().toLowerCase() === 'waiting' ? 'waiting' : 'standings';

  const data =
    requestedRound !== undefined
      ? await getCachedLeaderboardData(requestedSlug, requestedRound)
      : await getCachedLeaderboardData(requestedSlug);

  const activeComp = data.competition;
  if (!requestedSlug && activeComp) {
    const params = new URLSearchParams({ comp: activeComp.slug });
    if (requestedRound !== undefined) params.set('round', String(requestedRound));
    if (initialView === 'waiting') params.set('view', 'waiting');
    redirect(`/leaderboard/projector?${params}`);
  }
  const currentSnapshot = data.snapshot;
  const isDraft = currentSnapshot?.status === 'DRAFT';
  const formattedContestDate = formatContestDate(activeComp?.contest_date);

  return (
    <>
      {!currentSnapshot && (
        <WaitForStandings
          competitionId={activeComp?.competition_id}
          slug={requestedSlug}
          round={requestedRound}
          currentRound={data.currentRound}
          status={data.status}
        />
      )}
      <ProjectorView
        competitionId={activeComp?.competition_id}
        key={`${activeComp?.competition_id ?? 'none'}-${data.viewingRound}-${data.status}-${currentSnapshot ? 'published' : 'waiting'}`}
        entries={data.entries}
        topK={activeComp?.top_k ?? 0}
        competitionName={activeComp?.competition_name ?? null}
        contestDate={formattedContestDate}
        snapshotVersion={currentSnapshot?.version ?? null}
        namesRevision={data.namesRevision}
        isDraft={isDraft}
        lastUpdated={currentSnapshot ? currentSnapshot.published_at || currentSnapshot.generated_at : null}
        currentRound={data.currentRound}
        viewingRound={data.viewingRound}
        requestedSlug={requestedSlug}
        requestedRound={requestedRound}
        status={data.status}
        initialView={initialView}
      />
    </>
  );
}
