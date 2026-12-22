'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useEffectEvent } from 'react';
import { watchStandings } from '@/lib/leaderboard/watch';
import type { CachedLeaderboardPayload } from '@/lib/leaderboard/cache';

type Update = { unchanged: true; version: number } |
  ({ unchanged: false } & Omit<CachedLeaderboardPayload, 'competition'>);

export async function readLeaderboard(
  query: { comp?: string; round?: number; currentRound?: number; version?: number | null; namesRevision?: string },
  signal: AbortSignal,
): Promise<Update> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value != null) params.set(key, String(value));
  }
  const response = await fetch(`/api/leaderboard?${params}`, { cache: 'no-store', signal });
  if (!response.ok) throw new Error(`Leaderboard request failed (${response.status})`);
  return response.json();
}

export function useStandingsUpdates(
  enabled: boolean, competitionId: string | undefined, refresh: (signal: AbortSignal) => Promise<void>,
) {
  const run = useEffectEvent(refresh);
  useEffect(() => {
    if (enabled) return watchStandings(competitionId, (signal) => run(signal));
  }, [enabled, competitionId]);
}

export function WaitForStandings({
  competitionId, slug, round, status, currentRound, version,
}: {
  competitionId?: string;
  slug?: string;
  round?: number;
  status: CachedLeaderboardPayload['status'];
  currentRound?: number;
  version?: number;
}) {
  const router = useRouter();
  useStandingsUpdates(true, competitionId, async (signal) => {
    const update = await readLeaderboard({ comp: slug, round, currentRound, version }, signal);
    if (!signal.aborted && !update.unchanged && (update.status !== status || update.entries.length > 0)) {
      router.refresh();
    }
  });
  return null;
}
