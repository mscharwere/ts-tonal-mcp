const MS_PER_DAY = 24 * 60 * 60 * 1000;

// Adapted from upstream dlwiest/ts-tonal-mcp (relativeDayLabel). The printed date is ours: the
// label and the date come from one calendar-day calculation, so they can never disagree.

function usableZone(timeZone: string | undefined): string | undefined {
  const zone = timeZone || undefined;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return zone;
  } catch {
    return undefined;
  }
}

/** The calendar date in `timeZone`, as midnight UTC of that date. */
function calendarDay(date: Date, timeZone: string | undefined): Date {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(date);
  const part = (type: string) => Number(parts.find(p => p.type === type)?.value);
  return new Date(Date.UTC(part('year'), part('month') - 1, part('day')));
}

/**
 * "Today", "Yesterday", or "N days ago", followed by the local date: "Yesterday, Wed 2026-01-14".
 *
 * Days are counted as calendar days in the activity's own time zone, not elapsed 24-hour
 * periods: a Friday-afternoon workout is "3 days ago" on Monday morning, and last night's is
 * "Yesterday". An unknown zone falls back to the server's. A date after today is labelled
 * "Future date": a finished workout cannot have one, so it points to a wrong clock or zone.
 */
export function relativeDayLabel(timestamp: string, timeZone?: string, now = new Date()): string {
  const instant = new Date(timestamp);
  if (Number.isNaN(instant.getTime())) {
    return 'date not reported';
  }

  const zone = usableZone(timeZone);
  const day = calendarDay(instant, zone);
  const days = (calendarDay(now, zone).getTime() - day.getTime()) / MS_PER_DAY;
  const label = days < 0
    ? 'Future date'
    : days === 0 ? 'Today' : days === 1 ? 'Yesterday' : `${days} days ago`;
  const weekday = day.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
  return `${label}, ${weekday} ${day.toISOString().slice(0, 10)}`;
}

/** Activities newest first. Tonal documents no order, so none is assumed. */
export function newestFirst<T extends { timestamp: string }>(activities: readonly T[]): T[] {
  // An unreadable timestamp sorts last; NaN would leave the order undefined.
  const time = ({ timestamp }: T) => Date.parse(timestamp) || 0;
  return [...activities].sort((a, b) => time(b) - time(a));
}
