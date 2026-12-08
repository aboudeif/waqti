import { firedEventId } from '../../lib/db/db';
import { MS_PER_MINUTE, MS_PER_SECOND } from '../../lib/time/timeConstants';

/**
 * Pure reminder helpers (doc 02 FR-C3/C4, doc 03 §5).
 * All wall-clock math goes through Intl with the configured IANA zone —
 * never a hardcoded UTC offset, never local-Date getters for zone math.
 */

export const NOTIFICATION_PERIOD_MS = MS_PER_MINUTE;

/** "YYYY-MM-DD" parts of an instant in the given zone. */
export function dayParts(instantMs: number, timeZone: string): {
  year: number;
  month: number;
  day: number;
} {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(new Date(instantMs));
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { year: get('year'), month: get('month'), day: get('day') };
}

function sameDay(aMs: number, bMs: number, timeZone: string): boolean {
  const a = dayParts(aMs, timeZone);
  const b = dayParts(bMs, timeZone);
  return a.year === b.year && a.month === b.month && a.day === b.day;
}

/** Offset of `timeZone` from UTC at the given instant, in ms. */
export function zoneOffsetMs(instantMs: number, timeZone: string): number {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const parts = dtf.formatToParts(new Date(instantMs));
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUTC = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour') % 24,
    get('minute'),
    get('second'),
  );
  return asUTC - Math.floor(instantMs / MS_PER_SECOND) * MS_PER_SECOND;
}

/**
 * Convert a wall-clock time (HH:MM) on the calendar day of `now` in
 * `timeZone` to a UTC epoch instant. Two offset iterations converge across
 * DST transitions.
 */
export function wallTimeToEpochMs(
  hhmm: string,
  now: number,
  timeZone: string,
): number {
  const [h, m] = hhmm.split(':').map(Number);
  const { year, month, day } = dayParts(now, timeZone);
  const guess = Date.UTC(year, month - 1, day, h, m);
  const offset1 = zoneOffsetMs(guess, timeZone);
  const offset2 = zoneOffsetMs(guess - offset1, timeZone);
  return guess - offset2;
}

/** "HH:MM" wall-clock rendering of an instant in the zone. */
export function formatReminderTime(
  timeMs: number,
  timeZone: string,
  locale = 'en',
): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(timeMs));
}

export interface ReminderLike {
  id: string;
  timeMs: number;
  enabled: boolean;
  triggeredAt?: number;
  dismissedAt?: number;
}

/**
 * Is this reminder due to fire at `now`?
 * - enabled, and its instant has passed
 * - and it is still the same calendar day in the zone (an overdue reminder
 *   from a previous day is never replayed — FR-C4)
 * The caller still checks the persisted fired-event log (hasFired) before
 * firing, so this is the cheap pure pre-filter.
 */
export function isDueNow(
  reminder: ReminderLike,
  now: number,
  timeZone: string,
): boolean {
  if (!reminder.enabled) return false;
  if (reminder.timeMs > now) return false;
  return sameDay(reminder.timeMs, now, timeZone);
}

/** Deterministic dedup id for a reminder firing at its due instant. */
export function reminderFiredId(reminder: ReminderLike): string {
  return firedEventId('reminder', reminder.id, reminder.timeMs);
}

/** Is the reminder actively flashing at `now` (inside the notification period)? */
export function isFlashing(reminder: ReminderLike, now: number): boolean {
  if (reminder.triggeredAt === undefined) return false;
  if (now - reminder.triggeredAt >= NOTIFICATION_PERIOD_MS) return false;
  // Dismissed after it triggered: stop flashing.
  if (reminder.dismissedAt !== undefined && reminder.dismissedAt >= reminder.triggeredAt) {
    return false;
  }
  return true;
}

/**
 * Has this reminder triggered? Dismissing only stops the flash — the
 * triggered record stays until the reminder is re-scheduled or deleted.
 */
export function hasTriggered(reminder: ReminderLike): boolean {
  return reminder.triggeredAt !== undefined;
}
