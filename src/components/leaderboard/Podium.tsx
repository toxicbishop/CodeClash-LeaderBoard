import { useMemo } from 'react';
import { Trophy } from 'lucide-react';
import type { CachedLeaderboardRow } from '@/lib/leaderboard/cache';
import { getPodium } from '@/lib/leaderboard/view-helpers';
import { RankDelta } from './ranking';
import styles from './Podium.module.css';

const PLACES = { 1: '1st', 2: '2nd', 3: '3rd' };

export function Podium({
  entries,
  rankDeltas,
}: {
  entries: CachedLeaderboardRow[];
  rankDeltas: Map<string, number> | null;
}) {
  const places = useMemo(() => getPodium(entries), [entries]);
  if (!places.length) return null;

  return (
    <section className={styles.podium} aria-label="Podium">
      {places.map(({ rank, participants }) => {
        const [leader] = participants;
        const others = participants.length - 1;
        const score = leader.total_score.toLocaleString('en-US');

        return (
          <div key={rank} className={styles.card} data-rank={rank}>
            <span className={styles.label}>
              <Trophy size={16} aria-hidden="true" />
              {PLACES[rank]} place{others > 0 && ' · Tie'}
            </span>
            <div className={styles.identity}>
              <p className={styles.name} title={leader.participant_name}>
                {leader.participant_name}
              </p>
              <p className={styles.handle}>@{leader.external_id}</p>
              {others > 0 && <p className={styles.others}>+{others} more</p>}
            </div>
            <div className={styles.result}>
              <p className={styles.points} data-long={score.length > 7 || undefined}>
                {score} <span>pts</span>
              </p>
              <RankDelta delta={rankDeltas?.get(leader.external_id.toLowerCase()) ?? 0} />
            </div>
          </div>
        );
      })}
    </section>
  );
}
