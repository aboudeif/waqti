/**
 * IANA time zones offered in the Settings time-zone picker (data, not
 * logic). Free-form entry is a later step; this list is the single
 * source — the dialog renders it, nothing else hardcodes zones.
 * The default zone lives in `lib/time/timeConstants` (DEFAULT_TIME_ZONE)
 * and is always the first entry here.
 */
export const TIME_ZONE_OPTIONS = [
  'Africa/Cairo',
  'Africa/Casablanca',
  'Africa/Johannesburg',
  'Asia/Dubai',
  'Asia/Riyadh',
  'Asia/Qatar',
  'Asia/Kuwait',
  'Asia/Istanbul',
  'Europe/Istanbul',
  'Europe/London',
  'Europe/Paris',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Asia/Karachi',
  'Asia/Dhaka',
  'Asia/Jakarta',
  'Asia/Kuala_Lumpur',
] as const
