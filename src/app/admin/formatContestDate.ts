const contestDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

// A contest date is a calendar day, independent of the browser's time zone.
export function formatContestDate(date: string | null) {
  return date ? contestDate.format(new Date(date)) : 'Unscheduled';
}
