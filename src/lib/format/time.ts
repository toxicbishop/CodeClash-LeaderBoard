/**
 * Formats a duration in seconds as zero-padded `HH:MM:SS`
 * (e.g. `2576` -> `"00:42:56"`, `4200` -> `"01:10:00"`, `13130` -> `"03:38:50"`).
 */
export function formatTimeTaken(
  seconds: number | null | undefined,
  emptyFallback = '—',
): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return emptyFallback;
  }

  const totalSeconds = Math.round(seconds);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const remainingSeconds = totalSeconds % 60;

  return [hours, minutes, remainingSeconds]
    .map((unit) => String(unit).padStart(2, '0'))
    .join(':');
}
