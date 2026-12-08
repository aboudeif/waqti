import { Coordinates, PrayerTimes } from 'adhan'
import { getCityOrDefault, type City } from './cities'
import { DEFAULT_METHOD_ID, getMethodParams } from './methods'
import { localeForLanguage } from '../../lib/i18n/i18n'
import { minuteBucket } from '../../lib/time/timeService'

/**
 * Prayer engine (doc 03 §7, FR-D1..D7).
 *
 * - All times come from adhan-js — NEVER hardcoded.
 * - adhan-js returns UTC instants; they are formatted with
 *   Intl.DateTimeFormat + the IANA zone — NEVER a hardcoded +2/+3 offset,
 *   so Egypt DST (last Friday in April → last Thursday in October) is
 *   handled by the zone database.
 * - adhan-js reads the *local* calendar date off the Date passed in, so
 *   we build a local-noon Date for the city's wall-clock date. That makes
 *   the computation independent of the device's own timezone.
 */

export type PrayerId = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha'

export const PRAYER_IDS: PrayerId[] = [
  'fajr',
  'dhuhr',
  'asr',
  'maghrib',
  'isha',
]

export interface DayPrayerTimes {
  dateKey: string // YYYY-MM-DD in the city's timezone
  cityId: string
  methodId: string
  fajr: Date
  sunrise: Date
  dhuhr: Date
  asr: Date
  maghrib: Date
  isha: Date
}

export function prayerTimeOf(times: DayPrayerTimes, id: PrayerId): Date {
  return times[id]
}

/** Wall-clock date (YYYY-MM-DD) of an instant in the given IANA zone. */
export function cityLocalDateKey(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant)
}

/** A Date whose *local* calendar components equal the given YYYY-MM-DD. */
export function dateKeyToLocalNoonDate(dateKey: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey)
  if (!match) throw new Error(`Invalid date key: ${dateKey}`)
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  return new Date(year, month - 1, day, 12, 0, 0, 0)
}

function isDateKey(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
}

/**
 * Compute the five prayer times (+ sunrise) for a city/method/date.
 * `date` is either a wall-clock date key (YYYY-MM-DD in the city's zone)
 * or an instant whose city-local date is used.
 */
export function getPrayerTimes(
  city: City,
  methodId: string | undefined,
  date: Date | string,
): DayPrayerTimes {
  const dateKey =
    typeof date === 'string' ? date : cityLocalDateKey(date, city.timeZone)
  if (!isDateKey(dateKey)) throw new Error(`Invalid date key: ${dateKey}`)
  const params = getMethodParams(methodId)
  const computed = new PrayerTimes(
    new Coordinates(city.lat, city.lon),
    dateKeyToLocalNoonDate(dateKey),
    params,
  )
  return {
    dateKey,
    cityId: city.id,
    methodId: methodId ?? DEFAULT_METHOD_ID,
    fajr: computed.fajr,
    sunrise: computed.sunrise,
    dhuhr: computed.dhuhr,
    asr: computed.asr,
    maghrib: computed.maghrib,
    isha: computed.isha,
  }
}

export function getPrayerTimesForCityId(
  cityId: string | undefined,
  methodId: string | undefined,
  date: Date | string,
): DayPrayerTimes {
  return getPrayerTimes(getCityOrDefault(cityId), methodId, date)
}

// ---- Cache (FR-D5): localStorage keyed prayer:{cityId}:{method}:{date} ----

export function prayerCacheKey(
  cityId: string,
  methodId: string,
  dateKey: string,
): string {
  return `prayer:${cityId}:${methodId}:${dateKey}`
}

export function readPrayerCache(
  cityId: string,
  methodId: string,
  dateKey: string,
): DayPrayerTimes | null {
  try {
    const raw = window.localStorage.getItem(
      prayerCacheKey(cityId, methodId, dateKey),
    )
    if (!raw) return null
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const times: Partial<DayPrayerTimes> = { dateKey, cityId, methodId }
    for (const id of [...PRAYER_IDS, 'sunrise'] as const) {
      const value = parsed[id]
      if (typeof value !== 'string') return null
      const d = new Date(value)
      if (Number.isNaN(d.getTime())) return null
      times[id] = d
    }
    return times as DayPrayerTimes
  } catch {
    return null
  }
}

export function writePrayerCache(times: DayPrayerTimes): void {
  try {
    const serializable: Record<string, string> = {
      dateKey: times.dateKey,
      cityId: times.cityId,
      methodId: times.methodId,
    }
    for (const id of [...PRAYER_IDS, 'sunrise'] as const) {
      serializable[id] = times[id].toISOString()
    }
    window.localStorage.setItem(
      prayerCacheKey(times.cityId, times.methodId, times.dateKey),
      JSON.stringify(serializable),
    )
  } catch {
    // Storage full/unavailable — prayer times are recomputed, never crash.
  }
}

/** Cache-first lookup; recomputes (and re-caches) when the key changes. */
export function getPrayerTimesCached(
  city: City,
  methodId: string | undefined,
  date: Date | string,
): DayPrayerTimes {
  const dateKey =
    typeof date === 'string' ? date : cityLocalDateKey(date, city.timeZone)
  const method = methodId ?? DEFAULT_METHOD_ID
  const cached = readPrayerCache(city.id, method, dateKey)
  if (cached) return cached
  const computed = getPrayerTimes(city, method, dateKey)
  writePrayerCache(computed)
  return computed
}

// ---- Formatting & active/next prayer (FR-D1, FR-D6) ----

/** Format a UTC instant as HH:MM wall-clock time in the given zone/locale. */
export function formatPrayerTime(
  instant: Date,
  language: string,
  timeZone: string,
): string {
  return new Intl.DateTimeFormat(localeForLanguage(language), {
    timeZone,
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
  }).format(instant)
}

/** Format a UTC instant as a full wall-clock clock time (with seconds). */
export function formatClockTime(
  instant: Date,
  language: string,
  timeZone: string,
): string {
  return new Intl.DateTimeFormat(localeForLanguage(language), {
    timeZone,
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(instant)
}

/** Format a UTC instant as a full wall-clock date in the given zone/locale. */
export function formatDayDate(
  instant: Date,
  language: string,
  timeZone: string,
): string {
  return new Intl.DateTimeFormat(localeForLanguage(language), {
    timeZone,
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(instant)
}

/**
 * The prayer whose minute bucket equals the current minute (FR-D6):
 * active for that minute only, removed when the minute ends, at most one.
 */
export function getActivePrayer(
  times: DayPrayerTimes,
  nowMs: number,
): PrayerId | null {
  const nowBucket = minuteBucket(nowMs)
  for (const id of PRAYER_IDS) {
    if (minuteBucket(times[id].getTime()) === nowBucket) return id
  }
  return null
}

/** First prayer strictly after `nowMs` today, or null once Isha passed. */
export function getNextPrayer(
  times: DayPrayerTimes,
  nowMs: number,
): { id: PrayerId; timeMs: number } | null {
  for (const id of PRAYER_IDS) {
    const timeMs = times[id].getTime()
    if (timeMs > nowMs) return { id, timeMs }
  }
  return null
}

/** Last prayer at or before `nowMs` today, or null before Fajr. */
export function getCurrentPrayer(
  times: DayPrayerTimes,
  nowMs: number,
): { id: PrayerId; timeMs: number } | null {
  let current: { id: PrayerId; timeMs: number } | null = null
  for (const id of PRAYER_IDS) {
    const timeMs = times[id].getTime()
    if (timeMs <= nowMs) current = { id, timeMs }
  }
  return current
}

/** YYYY-MM-DD of the day after the given date key (city-local calendar). */
export function nextDateKey(dateKey: string): string {
  const noon = dateKeyToLocalNoonDate(dateKey)
  noon.setDate(noon.getDate() + 1)
  const year = noon.getFullYear()
  const month = String(noon.getMonth() + 1).padStart(2, '0')
  const day = String(noon.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
