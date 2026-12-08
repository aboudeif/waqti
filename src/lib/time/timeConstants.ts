/**
 * Time constants (Master Instructions §6.3: explicit units for time).
 *
 * Single home for the millisecond/minute factors and the default time
 * zone every time module uses, so `60_000`, `1000`, `86_400_000` and
 * `1440` never appear as unexplained literals in logic. This module has
 * no imports, so any layer may use it without creating a cycle — in
 * particular `lib/db` cannot import `timeService` (which depends on the
 * audio engine, which depends on `db`).
 */

/** Milliseconds in one second. */
export const MS_PER_SECOND = 1000
/** Milliseconds in one minute. */
export const MS_PER_MINUTE = 60 * MS_PER_SECOND
/** Milliseconds in one hour. */
export const MS_PER_HOUR = 60 * MS_PER_MINUTE
/**
 * Milliseconds in a fixed 24 h span. NOT a calendar day: DST days are
 * 23/25 h long — use `dayBounds()` in `timeService` for those.
 */
export const MS_PER_DAY = 24 * MS_PER_HOUR

/** Minutes in one hour. */
export const MINUTES_PER_HOUR = 60
/** Minutes in one day. */
export const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR
/** Minutes in half a day. */
export const HALF_DAY_MINUTES = 12 * MINUTES_PER_HOUR

/** Default IANA time zone (doc 02 FR-D3/FR-A7): Africa/Cairo. */
export const DEFAULT_TIME_ZONE = 'Africa/Cairo'
