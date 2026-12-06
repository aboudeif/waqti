import { describe, expect, it } from 'vitest'
import { DEFAULT_VOLUMES, healVolumes } from '../db'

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
