import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CalculationMethod, Coordinates, PrayerTimes } from 'adhan'
import {
  formatPrayerTime,
  getActivePrayer,
  getCurrentPrayer,
  getNextPrayer,
  getPrayerTimes,
  getPrayerTimesCached,
  getPrayerTimesForCityId,
  nextDateKey,
  prayerCacheKey,
  readPrayerCache,
  writePrayerCache,
} from '../prayerTimes'
import { getCityOrDefault, findNearestCity } from '../cities'
import { getMethodParams } from '../methods'

const ALEX = getCityOrDefault('alexandria')

/** adhan-js itself as oracle, built the same way the wrapper builds dates. */
function oracle(methodId: string, dateKey: string) {
  const [y, m, d] = dateKey.split('-').map(Number)
  const params =
    methodId === 'umm-al-qura'
      ? CalculationMethod.UmmAlQura()
      : CalculationMethod.Egyptian()
  return new PrayerTimes(
    new Coordinates(ALEX.lat, ALEX.lon),
    new Date(y, m - 1, d, 12),
    params,
  )
}

describe('getPrayerTimes', () => {
  it('matches adhan-js directly for Alexandria (Egyptian, summer)', () => {
    const got = getPrayerTimes(ALEX, 'egyptian', '2026-06-06')
    const expected = oracle('egyptian', '2026-06-06')
    expect(got.fajr.getTime()).toBe(expected.fajr.getTime())
    expect(got.dhuhr.getTime()).toBe(expected.dhuhr.getTime())
    expect(got.asr.getTime()).toBe(expected.asr.getTime())
    expect(got.maghrib.getTime()).toBe(expected.maghrib.getTime())
    expect(got.isha.getTime()).toBe(expected.isha.getTime())
  })

  it('has sane ordering and known wall-clock values for 2026-06-06 (EEST, UTC+3)', () => {
    const t = getPrayerTimes(ALEX, 'egyptian', '2026-06-06')
    expect(t.fajr < t.sunrise).toBe(true)
    expect(t.sunrise < t.dhuhr).toBe(true)
    expect(t.dhuhr < t.asr).toBe(true)
    expect(t.asr < t.maghrib).toBe(true)
    expect(t.maghrib < t.isha).toBe(true)
    // Exact values from adhan-js 4.4.6 (UTC instants formatted in Africa/Cairo).
    expect(formatPrayerTime(t.fajr, 'en', 'Africa/Cairo')).toBe('04:09')
    expect(formatPrayerTime(t.dhuhr, 'en', 'Africa/Cairo')).toBe('13:00')
    expect(formatPrayerTime(t.asr, 'en', 'Africa/Cairo')).toBe('16:38')
    expect(formatPrayerTime(t.maghrib, 'en', 'Africa/Cairo')).toBe('20:02')
    expect(formatPrayerTime(t.isha, 'en', 'Africa/Cairo')).toBe('21:37')
  })

  it('uses the configured zone, not a hardcoded offset (winter UTC+2 vs summer UTC+3)', () => {
    const winter = getPrayerTimes(ALEX, 'egyptian', '2026-01-15')
    const summer = getPrayerTimes(ALEX, 'egyptian', '2026-06-06')
    const offsetHours = (t: Date, zone: string) => {
      const wallHour = Number(
        new Intl.DateTimeFormat('en', {
          timeZone: zone,
          hour: 'numeric',
          hourCycle: 'h23',
        }).format(t),
      )
      return (wallHour - t.getUTCHours() + 24) % 24
    }
    expect(offsetHours(winter.dhuhr, 'Africa/Cairo')).toBe(2)
    expect(offsetHours(summer.dhuhr, 'Africa/Cairo')).toBe(3)
  })

  it('uses UTC+2 before and UTC+3 after the Egypt DST start (last Friday in April 2026)', () => {
    // The UTC instant of solar noon barely moves; what DST changes is the
    // zone offset. Assert the offset of the formatted wall time flips.
    const offsetHours = (t: Date) => {
      const wallHour = Number(
        new Intl.DateTimeFormat('en', {
          timeZone: 'Africa/Cairo',
          hour: 'numeric',
          hourCycle: 'h23',
        }).format(t),
      )
      return (wallHour - t.getUTCHours() + 24) % 24
    }
    const before = getPrayerTimes(ALEX, 'egyptian', '2026-04-23')
    const after = getPrayerTimes(ALEX, 'egyptian', '2026-04-25')
    expect(offsetHours(before.dhuhr)).toBe(2)
    expect(offsetHours(after.dhuhr)).toBe(3)
    // …and the wall-clock Dhuhr therefore reads ~1h later after the change.
    expect(formatPrayerTime(after.dhuhr, 'en', 'Africa/Cairo')).toBe('12:59')
  })

  it('uses UTC+3 before and UTC+2 after the Egypt DST end (last Thursday in October 2026)', () => {
    const offsetHours = (t: Date) => {
      const wallHour = Number(
        new Intl.DateTimeFormat('en', {
          timeZone: 'Africa/Cairo',
          hour: 'numeric',
          hourCycle: 'h23',
        }).format(t),
      )
      return (wallHour - t.getUTCHours() + 24) % 24
    }
    const before = getPrayerTimes(ALEX, 'egyptian', '2026-10-28')
    const after = getPrayerTimes(ALEX, 'egyptian', '2026-10-30')
    expect(offsetHours(before.dhuhr)).toBe(3)
    expect(offsetHours(after.dhuhr)).toBe(2)
  })

  it('uses a frozen system date when given "today"', () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date('2026-06-06T12:00:00Z'))
      const t = getPrayerTimesForCityId('alexandria', 'egyptian', new Date())
      expect(t.dateKey).toBe('2026-06-06')
      expect(formatPrayerTime(t.fajr, 'en', 'Africa/Cairo')).toBe('04:09')
    } finally {
      vi.useRealTimers()
    }
  })

  it('method switching changes the times; unknown methods fall back to Egyptian', () => {
    const egyptian = getPrayerTimes(ALEX, 'egyptian', '2026-06-06')
    const ummAlQura = getPrayerTimes(ALEX, 'umm-al-qura', '2026-06-06')
    expect(ummAlQura.fajr.getTime()).not.toBe(egyptian.fajr.getTime())
    expect(ummAlQura.isha.getTime()).not.toBe(egyptian.isha.getTime())
    const fallback = getPrayerTimes(ALEX, 'not-a-method', '2026-06-06')
    expect(fallback.fajr.getTime()).toBe(egyptian.fajr.getTime())
    expect(getMethodParams(undefined).fajrAngle).toBe(
      CalculationMethod.Egyptian().fajrAngle,
    )
  })

  it('falls back to Alexandria for an unknown city id', () => {
    const t = getPrayerTimesForCityId('nowhere', 'egyptian', '2026-06-06')
    expect(t.cityId).toBe('alexandria')
  })

  it('formats Arabic times with Eastern Arabic numerals (ar-EG)', () => {
    const t = getPrayerTimes(ALEX, 'egyptian', '2026-06-06')
    const ar = formatPrayerTime(t.fajr, 'ar', 'Africa/Cairo')
    expect(/[٠-٩]/.test(ar)).toBe(true)
    expect(formatPrayerTime(t.fajr, 'en', 'Africa/Cairo')).toMatch(/^[0-9:]+$/)
  })
})

describe('active / next / current prayer (date boundary)', () => {
  const t = getPrayerTimes(ALEX, 'egyptian', '2026-06-06')

  it('highlights exactly the prayer whose minute matches now', () => {
    expect(getActivePrayer(t, t.fajr.getTime())).toBe('fajr')
    expect(getActivePrayer(t, t.fajr.getTime() + 30_000)).toBe('fajr')
    expect(getActivePrayer(t, t.fajr.getTime() + 60_000)).toBeNull()
    expect(getActivePrayer(t, t.asr.getTime())).toBe('asr')
    expect(getActivePrayer(t, t.dhuhr.getTime() - 60_000)).toBeNull()
  })

  it('next prayer is the first one strictly after now; null after Isha', () => {
    expect(getNextPrayer(t, t.fajr.getTime() - 1)?.id).toBe('fajr')
    expect(getNextPrayer(t, t.fajr.getTime())?.id).toBe('dhuhr')
    expect(getNextPrayer(t, t.isha.getTime())).toBeNull()
    expect(nextDateKey('2026-06-06')).toBe('2026-06-07')
    expect(nextDateKey('2026-12-31')).toBe('2027-01-01')
  })

  it('current prayer is null before Fajr (Fajr has not happened yet today)', () => {
    expect(getCurrentPrayer(t, t.fajr.getTime() - 1)).toBeNull()
    expect(getCurrentPrayer(t, t.maghrib.getTime())?.id).toBe('maghrib')
  })
})

describe('prayer cache', () => {
  beforeEach(() => window.localStorage.clear())
  afterEach(() => window.localStorage.clear())

  it('round-trips through localStorage under the documented key', () => {
    const t = getPrayerTimes(ALEX, 'egyptian', '2026-06-06')
    writePrayerCache(t)
    const key = prayerCacheKey('alexandria', 'egyptian', '2026-06-06')
    expect(key).toBe('prayer:alexandria:egyptian:2026-06-06')
    expect(window.localStorage.getItem(key)).not.toBeNull()
    const back = readPrayerCache('alexandria', 'egyptian', '2026-06-06')
    expect(back?.fajr.getTime()).toBe(t.fajr.getTime())
    expect(back?.isha.getTime()).toBe(t.isha.getTime())
  })

  it('getPrayerTimesCached serves the cache on the second call', () => {
    const first = getPrayerTimesCached(ALEX, 'egyptian', '2026-06-06')
    const cached = getPrayerTimesCached(ALEX, 'egyptian', '2026-06-06')
    expect(cached.fajr.getTime()).toBe(first.fajr.getTime())
    expect(
      readPrayerCache('alexandria', 'egyptian', '2026-06-06'),
    ).not.toBeNull()
  })

  it('corrupt cache entries are ignored and recomputed', () => {
    window.localStorage.setItem(
      prayerCacheKey('alexandria', 'egyptian', '2026-06-06'),
      '{not json',
    )
    const t = getPrayerTimesCached(ALEX, 'egyptian', '2026-06-06')
    expect(formatPrayerTime(t.fajr, 'en', 'Africa/Cairo')).toBe('04:09')
  })

  it('different methods / cities / dates get different cache keys', () => {
    getPrayerTimesCached(ALEX, 'egyptian', '2026-06-06')
    getPrayerTimesCached(ALEX, 'umm-al-qura', '2026-06-06')
    getPrayerTimesCached(getCityOrDefault('cairo'), 'egyptian', '2026-06-06')
    expect(
      readPrayerCache(
        'alexandria',
        'umm-al-qura',
        '2026-06-06',
      )?.fajr.getTime(),
    ).not.toBe(
      readPrayerCache('alexandria', 'egyptian', '2026-06-06')?.fajr.getTime(),
    )
    expect(readPrayerCache('cairo', 'egyptian', '2026-06-06')).not.toBeNull()
  })
})

describe('cities', () => {
  it('defaults to Alexandria with the documented coordinates', () => {
    const alex = getCityOrDefault('alexandria')
    expect(alex.lat).toBe(31.1975)
    expect(alex.lon).toBe(29.8925)
    expect(alex.timeZone).toBe('Africa/Cairo')
  })

  it('finds the nearest table city from coordinates', () => {
    expect(findNearestCity(30.0444, 31.2357).city.id).toBe('cairo')
    expect(findNearestCity(21.4225, 39.8262).city.id).toBe('makkah')
  })
})
