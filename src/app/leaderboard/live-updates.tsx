'use client';

import { useRouter } from 'next/navigation';
import { usePolling } from '@/lib/use-polling';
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

export function WaitForStandings({
  slug, round, status, currentRound, version,
}: {
  slug?: string;
  round?: number;
  status: CachedLeaderboardPayload['status'];
  currentRound?: number;
  version?: number;
}) {
  const router = useRouter();
  usePolling(true, async (signal) => {
    if (document.hidden) return;
    const update = await readLeaderboard({ comp: slug, round, currentRound, version }, signal);
    if (!signal.aborted && !update.unchanged && (update.status !== status || update.entries.length > 0)) {
      router.refresh();
    }
  });
  return null;
}
