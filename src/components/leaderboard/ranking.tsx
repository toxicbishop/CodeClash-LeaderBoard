import { ChevronDown, ChevronUp, Minus } from 'lucide-react';
import type { CachedLeaderboardRow } from '@/lib/leaderboard/cache';
import styles from './Standings.module.css';

const STATUS_LABELS = {
  QUALIFIED: 'Qualified',
  BOUNDARY_REVIEW: 'Boundary review',
  NOT_QUALIFIED: 'Competing',
};

export function RankBadge({ rank, isTied }: { rank: number; isTied: boolean }) {
  return (
    <span
      className={styles.rank}
      data-leader={rank === 1 || undefined}
      aria-label={isTied ? `Tied for rank ${rank}` : `Rank ${rank}`}
    >
      {isTied ? `=${rank}` : String(rank).padStart(2, '0')}
    </span>
  );
}

/** Positive deltas indicate an improvement since the previous update. */
export function RankDelta({ delta }: { delta: number }) {
  const Icon = delta > 0 ? ChevronUp : delta < 0 ? ChevronDown : Minus;
  const label = delta
    ? `${Math.abs(delta)} place${Math.abs(delta) === 1 ? '' : 's'} ${delta > 0 ? 'up' : 'down'}`
    : 'Rank unchanged';

  return (
    <span
      className={styles.delta}
      data-movement={delta > 0 ? 'up' : delta < 0 ? 'down' : undefined}
      aria-label={label}
    >
      <Icon size={13} aria-hidden="true" />
      {delta !== 0 && Math.abs(delta)}
    </span>
  );
}

export function QualificationStatusBadge({
  status,
}: {
  status: CachedLeaderboardRow['qualification_status'];
}) {
  return (
    <span className={styles.status} data-qualification={status}>
      {STATUS_LABELS[status]}
    </span>
  );
}
