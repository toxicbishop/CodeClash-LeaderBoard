import { describe, expect, it } from 'vitest';
import type { CachedLeaderboardRow } from '@/lib/leaderboard/cache';
import {
  computeRankDeltas,
  filterLeaderboardRows,
  formatSolvedCount,
  getPodium,
  hasLeaderChanged,
} from '@/lib/leaderboard/view-helpers';

function makeRow(overrides: Partial<CachedLeaderboardRow> = {}): CachedLeaderboardRow {
  return {
    entry_id: 'entry-1',
    overall_rank: 1,
    total_score: 500,
    problems_solved: 5,
    penalty: 1200,
    qualification_status: 'QUALIFIED',
    participant_id: 'participant-1',
    external_id: 'aarav_sharma',
    participant_name: 'Aarav Sharma',
    set_name: 'Set A',
    set_code: 'A',
    set_id: 'set-a',
    ...overrides,
  };
}

describe('getPodium', () => {
  it('groups all participants at each official place, skipping gaps and lower ranks', () => {
    const rows = [1, 1, 3, 4].map((overall_rank, index) =>
      makeRow({ overall_rank, external_id: `player_${index}` }),
    );
    const podium = getPodium(rows);
    expect(podium.map((p) => p.rank)).toEqual([1, 3]);
    expect(podium[0].participants).toEqual([rows[0], rows[1]]);
    expect(podium[1].participants).toEqual([rows[2]]);
  });

  it('keeps everyone tied for third, even beyond the first three rows', () => {
    const rows = [1, 2, 3, 3, 3].map((overall_rank, index) =>
      makeRow({ overall_rank, external_id: `player_${index}` }),
    );
    expect(getPodium(rows)[2]).toEqual({ rank: 3, participants: rows.slice(2) });
  });

  it('orders short fields by rank without inventing missing places', () => {
    const first = makeRow();
    const second = makeRow({ overall_rank: 2, external_id: 'runner_up' });
    expect(getPodium([second, first]).map((p) => p.rank)).toEqual([1, 2]);
    expect(getPodium([second])).toEqual([{ rank: 2, participants: [second] }]);
    expect(getPodium([])).toEqual([]);
  });
});

describe('filterLeaderboardRows', () => {
  const rows: CachedLeaderboardRow[] = [
    makeRow({
      entry_id: 'e1',
      overall_rank: 1,
      participant_id: 'p1',
      participant_name: 'Aarav Sharma',
      external_id: 'Handle_Aarav',
      qualification_status: 'QUALIFIED',
    }),
    makeRow({
      entry_id: 'e2',
      overall_rank: 2,
      participant_id: 'p2',
      participant_name: 'Meera Patel',
      external_id: 'meera_dev',
      qualification_status: 'BOUNDARY_REVIEW',
    }),
    makeRow({
      entry_id: 'e3',
      overall_rank: 3,
      participant_id: 'p3',
      participant_name: 'Rohan Gupta',
      external_id: 'rohan_99',
      qualification_status: 'NOT_QUALIFIED',
    }),
  ];

  it('returns all rows when query is blank and status is all', () => {
    expect(filterLeaderboardRows(rows, '   ', 'all')).toEqual(rows);
  });

  it('filters case-insensitively across participant_name and external_id', () => {
    expect(filterLeaderboardRows(rows, '  SHARMA ', 'all')).toEqual([rows[0]]);
    expect(filterLeaderboardRows(rows, 'HANDLE_AARAV', 'all')).toEqual([rows[0]]);
    expect(filterLeaderboardRows(rows, 'meera_DEV', 'all')).toEqual([rows[1]]);
    expect(filterLeaderboardRows(rows, ' @MEERA_dev ', 'all')).toEqual([rows[1]]);
    expect(filterLeaderboardRows(rows, '99', 'all')).toEqual([rows[2]]);
  });

  it('filters by qualification status all, qualified, and boundary', () => {
    expect(filterLeaderboardRows(rows, '', 'all')).toHaveLength(3);
    expect(filterLeaderboardRows(rows, '', 'qualified')).toEqual([rows[0]]);
    expect(filterLeaderboardRows(rows, '', 'boundary')).toEqual([rows[1]]);
  });

  it('combines search query and status filter', () => {
    expect(filterLeaderboardRows(rows, 'meera', 'qualified')).toEqual([]);
    expect(filterLeaderboardRows(rows, 'meera', 'boundary')).toEqual([rows[1]]);
  });
});

describe('formatSolvedCount', () => {
  it('returns em-dash for null or non-finite values', () => {
    expect(formatSolvedCount(null)).toBe('—');
    expect(formatSolvedCount(Number.NaN)).toBe('—');
    expect(formatSolvedCount(Number.POSITIVE_INFINITY)).toBe('—');
  });

  it('returns stringified count for numbers', () => {
    expect(formatSolvedCount(0)).toBe('0');
    expect(formatSolvedCount(6)).toBe('6');
    expect(formatSolvedCount(12)).toBe('12');
  });
});

describe('computeRankDeltas', () => {
  it('computes positive delta for rank improvements and negative for drops, keyed by lowercased external_id', () => {
    const previous = [
      makeRow({ overall_rank: 1, external_id: 'Alpha_One' }),
      makeRow({ overall_rank: 2, external_id: 'Beta_Two' }),
      makeRow({ overall_rank: 4, external_id: 'Gamma_Four' }),
    ];
    const next = [
      makeRow({ overall_rank: 1, external_id: 'gamma_four' }),
      makeRow({ overall_rank: 2, external_id: 'beta_two' }),
      makeRow({ overall_rank: 3, external_id: 'alpha_one' }),
      makeRow({ overall_rank: 4, external_id: 'new_entrant' }),
    ];

    const deltas = computeRankDeltas(previous, next);

    expect(deltas.get('gamma_four')).toBe(3); // 4 -> 1 (+3)
    expect(deltas.get('alpha_one')).toBe(-2); // 1 -> 3 (-2)
    expect(deltas.has('beta_two')).toBe(false); // 2 -> 2 (unchanged)
    expect(deltas.has('new_entrant')).toBe(false); // not in previous
    expect(deltas.size).toBe(2);
  });
});

describe('hasLeaderChanged', () => {
  it('detects when the rank 1 participant external_id changes', () => {
    const previous = [
      makeRow({ overall_rank: 2, external_id: 'challenger' }),
      makeRow({ overall_rank: 1, external_id: 'leader_one' }),
    ];
    const next = [
      makeRow({ overall_rank: 1, external_id: 'challenger' }),
      makeRow({ overall_rank: 2, external_id: 'leader_one' }),
    ];

    expect(hasLeaderChanged(previous, next)).toBe(true);
  });

  it('returns false when rank 1 participant is unchanged (case-insensitive)', () => {
    const previous = [makeRow({ overall_rank: 1, external_id: 'Leader_One' })];
    const next = [makeRow({ overall_rank: 1, external_id: 'leader_one' })];

    expect(hasLeaderChanged(previous, next)).toBe(false);
  });

  it('returns false when either list is empty or lacks a rank 1 entry', () => {
    const valid = [makeRow({ overall_rank: 1, external_id: 'leader_one' })];
    const noRankOne = [makeRow({ overall_rank: 2, external_id: 'second_place' })];

    expect(hasLeaderChanged([], valid)).toBe(false);
    expect(hasLeaderChanged(valid, [])).toBe(false);
    expect(hasLeaderChanged(noRankOne, valid)).toBe(false);
    expect(hasLeaderChanged(valid, noRankOne)).toBe(false);
  });
});
