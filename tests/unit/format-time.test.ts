import { describe, expect, it } from 'vitest';
import { formatTimeTaken } from '@/lib/format/time';

describe('formatTimeTaken', () => {
  it('formats durations into zero-padded HH:MM:SS', () => {
    expect(formatTimeTaken(0)).toBe('00:00:00');
    expect(formatTimeTaken(9)).toBe('00:00:09');
    expect(formatTimeTaken(65)).toBe('00:01:05');
    expect(formatTimeTaken(2576)).toBe('00:42:56');
    expect(formatTimeTaken(4200)).toBe('01:10:00');
    expect(formatTimeTaken(13130)).toBe('03:38:50');
  });

  it('returns fallback for missing or invalid values', () => {
    expect(formatTimeTaken(null)).toBe('—');
    expect(formatTimeTaken(undefined)).toBe('—');
    expect(formatTimeTaken(-5)).toBe('—');
    expect(formatTimeTaken(Number.NaN, '')).toBe('');
    expect(formatTimeTaken(null, '')).toBe('');
  });
});
