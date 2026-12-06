import { describe, expect, it, vi } from 'vitest'
import {
  dayBounds,
  dayStartMs,
  epochMsForToday,
  formatClock,
  formatMinutes,
  isSameDay,
  isSameMinute,
  minuteBucket,
  minutesOfDay,
} from '../timeService'

describe('minutesOfDay', () => {
  it('reads wall-clock minutes in Africa/Cairo (summer, UTC+3)', () => {
    // 2026-06-01 07:00 UTC == 10:00 in Cairo (EEST).
    expect(minutesOfDay(Date.UTC(2026, 5, 1, 7, 0), 'Africa/Cairo')).toBe(600)
    expect(minutesOfDay(Date.UTC(2026, 5, 1, 7, 30), 'Africa/Cairo')).toBe(630)
  })

  it('reads wall-clock minutes in Africa/Cairo (winter, UTC+2)', () => {
    // 2026-01-01 08:00 UTC == 10:00 in Cairo (EET).
    expect(minutesOfDay(Date.UTC(2026, 0, 1, 8, 0), 'Africa/Cairo')).toBe(600)
  })

  it('handles midnight edges', () => {
    expect(minutesOfDay(Date.UTC(2026, 5, 1, 21, 0), 'Africa/Cairo')).toBe(0) // 00:00 next day
    expect(minutesOfDay(Date.UTC(2026, 5, 1, 20, 59), 'Africa/Cairo')).toBe(1439) // 23:59
  })

  it('defaults to Africa/Cairo', () => {
    expect(minutesOfDay(Date.UTC(2026, 5, 1, 7, 0))).toBe(600)
  })
})

describe('epochMsForToday', () => {
  it('round-trips with minutesOfDay', () => {
    const day = Date.UTC(2026, 5, 1, 12, 0)
    for (const m of [0, 1, 60, 540, 600, 1439]) {
      const epoch = epochMsForToday(m, 'Africa/Cairo', day)
      expect(minutesOfDay(epoch, 'Africa/Cairo')).toBe(m)
    }
  })

  it('rolls past midnight for minutes >= 1440 (midnight-spanning activities)', () => {
    const day = Date.UTC(2026, 5, 1, 12, 0)
    const epoch = epochMsForToday(1500, 'Africa/Cairo', day) // 01:00 next day
    expect(minutesOfDay(epoch, 'Africa/Cairo')).toBe(60)
    expect(epoch).toBeGreaterThan(epochMsForToday(1439, 'Africa/Cairo', day))
  })

  it('is stable across the Egypt DST start day (last Friday in April 2026)', () => {
    // DST starts 2026-04-24 00:00 (clocks jump to 01:00, UTC+3).
    const day = Date.UTC(2026, 3, 24, 12, 0)
    expect(minutesOfDay(epochMsForToday(600, 'Africa/Cairo', day), 'Africa/Cairo')).toBe(600)
    expect(minutesOfDay(epochMsForToday(1439, 'Africa/Cairo', day), 'Africa/Cairo')).toBe(1439)
  })
})

describe('dayBounds / dayStartMs', () => {
  it('returns midnight-to-midnight in the zone', () => {
    const { startMs, endMs } = dayBounds(Date.UTC(2026, 5, 1, 12, 0), 'Africa/Cairo')
    expect(minutesOfDay(startMs, 'Africa/Cairo')).toBe(0)
    expect(minutesOfDay(endMs, 'Africa/Cairo')).toBe(0)
    expect(endMs - startMs).toBe(24 * 60 * 60 * 1000)
  })

  it('a DST day is 23h long at the April transition', () => {
    const { startMs, endMs } = dayBounds(Date.UTC(2026, 3, 24, 12, 0), 'Africa/Cairo')
    expect(endMs - startMs).toBe(23 * 60 * 60 * 1000)
    expect(dayStartMs(Date.UTC(2026, 3, 24, 12, 0), 'Africa/Cairo')).toBe(startMs)
  })
})

describe('formatClock / formatMinutes', () => {
  it('formats HH:MM in the zone', () => {
    expect(formatClock(Date.UTC(2026, 5, 1, 7, 5), 'Africa/Cairo', 'en')).toBe('10:05')
    expect(formatClock(Date.UTC(2026, 0, 1, 8, 0), 'Africa/Cairo', 'en')).toBe('10:00')
  })

  it('formats minutes-of-day, wrapping past midnight', () => {
    expect(formatMinutes(0)).toBe('00:00')
    expect(formatMinutes(630)).toBe('10:30')
    expect(formatMinutes(1439)).toBe('23:59')
    expect(formatMinutes(1500)).toBe('01:00')
  })
})

describe('isSameMinute / isSameDay / minuteBucket', () => {
  it('compares UTC minute buckets', () => {
    expect(isSameMinute(1_700_000_000_000, 1_700_000_000_000 + 30_000)).toBe(true)
    expect(isSameMinute(1_700_000_000_000, 1_700_000_000_000 + 60_000)).toBe(false)
    expect(minuteBucket(120_000)).toBe(2)
  })

  it('compares calendar days in the zone', () => {
    // 23:30 and 00:30 Cairo on consecutive UTC dates are different days.
    const a = Date.UTC(2026, 5, 1, 20, 30) // 23:30 Cairo Jun 1
    const b = Date.UTC(2026, 5, 1, 21, 30) // 00:30 Cairo Jun 2
    expect(isSameDay(a, b, 'Africa/Cairo')).toBe(false)
    expect(isSameDay(a, a + 60_000, 'Africa/Cairo')).toBe(true)
  })
})

describe('timeBus', () => {
  it('ticks every second and immediately on subscribe', async () => {
    vi.useFakeTimers()
    try {
      const { timeBus } = await import('../timeService')
      const seen: number[] = []
      const unsub = timeBus.subscribe((now) => seen.push(now))
      expect(seen.length).toBe(1)
      vi.advanceTimersByTime(3000)
      expect(seen.length).toBe(4)
      unsub()
      vi.advanceTimersByTime(5000)
      expect(seen.length).toBe(4)
    } finally {
      vi.useRealTimers()
    }
  })
})
