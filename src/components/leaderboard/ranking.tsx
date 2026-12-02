import { ArrowDown, ArrowUp, Minus, Trophy } from 'lucide-react';
import type { CachedLeaderboardRow } from '@/lib/leaderboard/cache';

const PODIUM_BADGE_COLORS: Record<number, string> = {
  1: 'text-gold bg-gold/10',
  2: 'text-silver bg-silver/10',
  3: 'text-bronze bg-bronze/10',
};

const QUALIFICATION_STATUS_CONFIG: Record<
  CachedLeaderboardRow['qualification_status'],
  { color: string; label: (topK: number) => string }
> = {
  QUALIFIED: {
    color: 'text-success',
    label: (topK) => `Top ${topK} qualified`,
  },
  BOUNDARY_REVIEW: {
    color: 'text-warning',
    label: () => 'Boundary review',
  },
  NOT_QUALIFIED: {
    color: 'text-muted-foreground',
    label: () => 'Competing',
  },
};

/** Displays a participant's rank badge with podium trophy styling for ranks 1-3. */
export function RankBadge({ rank, isTied }: { rank: number; isTied?: boolean }) {
  const podiumColor = PODIUM_BADGE_COLORS[rank];
  const displayRank = isTied ? `=${rank}` : String(rank);
  const ariaLabel = isTied ? `Tied for rank ${rank}` : `Rank ${rank}`;

  return (
    <span
      className={`inline-flex size-9 shrink-0 items-center justify-center gap-0.5 rounded-md font-mono text-sm font-semibold tabular-nums ${podiumColor ?? 'text-muted-foreground'}`}
      aria-label={ariaLabel}
    >
      {podiumColor ? <Trophy className="size-3" aria-hidden="true" /> : null}
      <span>{displayRank}</span>
    </span>
  );
}

/** Displays rank movement between updates (positive = climbed, negative = dropped). */
export function RankDelta({ delta }: { delta: number }) {
  const color =
    delta > 0 ? 'text-rank-up' : delta < 0 ? 'text-rank-down' : 'text-muted-foreground';
  const ariaLabel = delta
    ? `${Math.abs(delta)} place${Math.abs(delta) === 1 ? '' : 's'} ${delta > 0 ? 'up' : 'down'}`
    : 'Rank unchanged';

  return (
    <span
      className={`inline-flex w-8 items-center gap-0.5 font-mono text-xs tabular-nums ${color}`}
      aria-label={ariaLabel}
    >
      {delta > 0 ? (
        <ArrowUp className="size-3" aria-hidden="true" />
      ) : delta < 0 ? (
        <ArrowDown className="size-3" aria-hidden="true" />
      ) : (
        <Minus className="size-3" aria-hidden="true" />
      )}
      {delta !== 0 ? Math.abs(delta) : null}
    </span>
  );
}

/** Displays a qualification status indicator dot and label using the competition's `topK`. */
export function QualificationStatusBadge({
  status,
  topK,
}: {
  status: CachedLeaderboardRow['qualification_status'];
  topK: number;
}) {
  const config = QUALIFICATION_STATUS_CONFIG[status];

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${config.color}`}>
      {status !== 'QUALIFIED' && (
        <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      )}
      {config.label(topK)}
    </span>
  );
}
