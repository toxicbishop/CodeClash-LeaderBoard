import type { CachedLeaderboardRow } from '@/lib/leaderboard/cache';

export { formatTimeTaken } from '@/lib/format/time';

export type LeaderboardStatusFilter = 'all' | 'qualified' | 'boundary';

/** A shared official place occupies one card, including all ties for third. */
export function getPodium(entries: CachedLeaderboardRow[]) {
  return ([1, 2, 3] as const)
    .map((rank) => ({ rank, participants: entries.filter((row) => row.overall_rank === rank) }))
    .filter((place) => place.participants.length > 0);
}

const STATUS_MATCHERS: Record<
  LeaderboardStatusFilter,
  (row: CachedLeaderboardRow) => boolean
> = {
  all: () => true,
  qualified: (row) => row.qualification_status === 'QUALIFIED',
  boundary: (row) => row.qualification_status === 'BOUNDARY_REVIEW',
};

/**
 * Filters cached leaderboard rows case-insensitively across `participant_name`
 * and `external_id`, and narrows by qualification status filter.
 */
export function filterLeaderboardRows(
  rows: CachedLeaderboardRow[],
  query: string,
  status: LeaderboardStatusFilter,
): CachedLeaderboardRow[] {
  const normalizedQuery = query.trim().toLowerCase();
  const matchesStatus = STATUS_MATCHERS[status];

  return rows.filter((row) => {
    if (!matchesStatus(row)) return false;
    if (!normalizedQuery) return true;
    return (
      row.participant_name.toLowerCase().includes(normalizedQuery) ||
      `@${row.external_id}`.toLowerCase().includes(normalizedQuery)
    );
  });
}

/**
 * Formats solved problem count, returning an em-dash when null or non-finite.
 */
export function formatSolvedCount(solved: number | null): string {
  if (solved === null || !Number.isFinite(solved)) {
    return '—';
  }
  return String(solved);
}

/**
 * Computes non-zero rank changes (`previousRank - nextRank`) keyed by
 * lowercased `external_id`. Positive values indicate rank improvement.
 */
export function computeRankDeltas(
  previous: CachedLeaderboardRow[],
  next: CachedLeaderboardRow[],
): Map<string, number> {
  const previousRanks = new Map<string, number>();
  for (const row of previous) {
    previousRanks.set(row.external_id.toLowerCase(), row.overall_rank);
  }

  const deltas = new Map<string, number>();
  for (const row of next) {
    const key = row.external_id.toLowerCase();
    const prevRank = previousRanks.get(key);
    if (prevRank === undefined) continue;

    const delta = prevRank - row.overall_rank;
    if (delta !== 0) {
      deltas.set(key, delta);
    }
  }

  return deltas;
}

/**
 * Returns `true` when the `overall_rank === 1` participant's lowercased
 * `external_id` changed between `previous` and `next`.
 */
export function hasLeaderChanged(
  previous: CachedLeaderboardRow[],
  next: CachedLeaderboardRow[],
): boolean {
  const prevLeader = previous.find((row) => row.overall_rank === 1);
  const nextLeader = next.find((row) => row.overall_rank === 1);

  if (!prevLeader || !nextLeader) {
    return false;
  }

  return prevLeader.external_id.toLowerCase() !== nextLeader.external_id.toLowerCase();
}
