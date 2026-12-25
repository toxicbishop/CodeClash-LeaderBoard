import { Fragment } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import type { CachedLeaderboardRow } from '@/lib/leaderboard/cache';
import { formatTimeTaken } from '@/lib/leaderboard/view-helpers';
import { QualificationStatusBadge, RankBadge, RankDelta } from './ranking';
import styles from './Standings.module.css';

export function StandingsRows({
  rows,
  rankCounts,
  rankDeltas,
  topK,
  showCutoff,
}: {
  rows: CachedLeaderboardRow[];
  rankCounts: Map<number, number>;
  rankDeltas: Map<string, number> | null;
  topK: number;
  showCutoff: boolean;
}) {
  const reducedMotion = useReducedMotion();

  return (
    <table className={styles.table} aria-label="Participant standings">
      <thead>
        <tr>
          {['Rank', 'Participant', 'Time', 'Score', 'Status'].map((title) => (
            <th scope="col" key={title}>{title}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => {
          const handle = row.external_id.toLowerCase();
          const delta = rankDeltas?.get(handle) ?? 0;
          const isTied = (rankCounts.get(row.overall_rank) ?? 0) > 1;
          const score = row.total_score.toLocaleString('en-US');
          const cutoff = showCutoff &&
            row.qualification_status !== 'NOT_QUALIFIED' &&
            rows[index + 1]?.qualification_status === 'NOT_QUALIFIED';

          return (
            <Fragment key={handle}>
              <motion.tr
                layout={!reducedMotion}
                transition={{ duration: 0.55 }}
                className={styles.entry}
                data-participant={handle}
                data-climbed={delta > 0 || undefined}
              >
                <td>
                  <div className={styles.place}>
                    <RankBadge rank={row.overall_rank} isTied={isTied} />
                    <RankDelta delta={delta} />
                  </div>
                </td>
                <td>
                  <p className={styles.name} title={row.participant_name}>{row.participant_name}</p>
                  <p className={styles.handle} title={`@${row.external_id}`}>@{row.external_id}</p>
                </td>
                <td className={styles.time}>{formatTimeTaken(row.penalty)}</td>
                <td className={styles.score} data-long={score.length > 7 || undefined}>{score}</td>
                <td><QualificationStatusBadge status={row.qualification_status} /></td>
              </motion.tr>
              {cutoff && (
                <tr>
                  <td colSpan={5}>
                    <div className={styles.cutoff}>
                      Top {topK} cutoff
                      {row.qualification_status === 'BOUNDARY_REVIEW' && ' · Tie under review'}
                    </div>
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}
