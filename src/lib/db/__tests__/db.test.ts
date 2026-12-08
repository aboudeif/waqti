import { describe, expect, it } from 'vitest'
import {
  DEFAULT_BREAK_MINUTES,
  DEFAULT_POMODORO,
  DEFAULT_SETTINGS,
  DEFAULT_VOLUMES,
  DEFAULT_WORK_MINUTES,
  healVolumes,
} from '../db'
import { DEFAULT_TIME_ZONE, MS_PER_MINUTE } from '../../time/timeConstants'
import { DEFAULT_CITY_ID } from '../../../features/prayer/cities'
import { DEFAULT_METHOD_ID } from '../../../features/prayer/methods'

describe('canonical defaults', () => {
  it('DEFAULT_SETTINGS uses the single source of truth per default', () => {
    // Regression (compliance audit 2026-12-08): DEFAULT_SETTINGS re-typed
    // the timezone/city/method literals instead of the canonical constants.
    expect(DEFAULT_SETTINGS.timeZone).toBe(DEFAULT_TIME_ZONE)
    expect(DEFAULT_SETTINGS.cityId).toBe(DEFAULT_CITY_ID)
    expect(DEFAULT_SETTINGS.prayerMethod).toBe(DEFAULT_METHOD_ID)
  })

  it('DEFAULT_POMODORO derives its remaining time from the work default', () => {
    expect(DEFAULT_POMODORO.workMinutes).toBe(DEFAULT_WORK_MINUTES)
    expect(DEFAULT_POMODORO.breakMinutes).toBe(DEFAULT_BREAK_MINUTES)
    expect(DEFAULT_POMODORO.remainingMs).toBe(
      DEFAULT_WORK_MINUTES * MS_PER_MINUTE,
    )
  })
})

describe('healVolumes', () => {
  it('fills missing keys with defaults', () => {
    expect(healVolumes({ activity: 0.5 })).toEqual({
      ...DEFAULT_VOLUMES,
      activity: 0.5,
    })
  })

  it('returns all defaults for null/undefined/empty input', () => {
    expect(healVolumes(null)).toEqual({ ...DEFAULT_VOLUMES })
    expect(healVolumes(undefined)).toEqual({ ...DEFAULT_VOLUMES })
    expect(healVolumes({})).toEqual({ ...DEFAULT_VOLUMES })
  })

  it('drops NaN, Infinity and non-numbers back to the default', () => {
    expect(
      healVolumes({
        activity: Number.NaN,
        pomodoroWork: Number.POSITIVE_INFINITY,
        reminder: 'loud' as unknown as number,
        prayer: 0.3,
      }),
    ).toEqual({
      ...DEFAULT_VOLUMES,
      prayer: 0.3,
    })
  })

  it('clamps out-of-range values to [0, 1]', () => {
    expect(healVolumes({ activity: 2, prayer: -1 })).toEqual({
      ...DEFAULT_VOLUMES,
      activity: 1,
      prayer: 0,
    })
  })
})
