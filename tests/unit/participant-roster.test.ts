import { describe, expect, it } from 'vitest';
import { parseRosterCsv } from '@/lib/leaderboard/roster';

describe('participant roster import', () => {
  it('reads registration CSVs with reordered columns, a BOM, quoted names and mixed-case handles', () => {
    expect(parseRosterCsv('\uFEFFfull_name,department,external_id\r\n"Patel, Mira",CS, @MiRa \r\nZoë Tan,IT,zoe\r\n'))
      .toEqual([{ handle: 'mira', full_name: 'Patel, Mira' }, { handle: 'zoe', full_name: 'Zoë Tan' }]);
  });

  it.each([
    ['handle,full_name\nAlice,Alice\n@ALICE,Ann', /Row 3 repeats/],
    ['handle,full_name\nalice,Alice\nbob,', /Row 3 needs/],
    ['handle,full_name\n,', /Row 2 needs/],
    ['handle,full_name\nalice,Doe, Jane', /wrong number/],
    ['handle,name\nalice,Alice', /full_name column/],
    ['external_id,handle,full_name\nalice,bob,Alice', /one handle/],
    ['handle,full_name\n', /at least one/],
    ['handle,full_name\nalice,"unterminated', /Invalid CSV/],
  ])('rejects invalid input before import', (csv, error) => {
    expect(() => parseRosterCsv(csv)).toThrow(error);
  });
});
