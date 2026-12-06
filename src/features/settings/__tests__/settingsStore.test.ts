import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_VOLUMES } from '../../../lib/db/db'
import {
  mergeSettings,
  normalizeVolumes,
  persistSettings,
} from '../settingsStore'

describe('normalizeVolumes', () => {
  it('fills missing keys with defaults', () => {
    expect(normalizeVolumes({ activity: 0.5 })).toEqual({
      ...DEFAULT_VOLUMES,
      activity: 0.5,
    })
  })

  it('returns all defaults for null/undefined/empty input', () => {
    expect(normalizeVolumes(null)).toEqual({ ...DEFAULT_VOLUMES })
    expect(normalizeVolumes(undefined)).toEqual({ ...DEFAULT_VOLUMES })
    expect(normalizeVolumes({})).toEqual({ ...DEFAULT_VOLUMES })
  })

  it('drops NaN, Infinity and non-numbers back to the default', () => {
    expect(
      normalizeVolumes({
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
    expect(normalizeVolumes({ activity: 2, prayer: -1 })).toEqual({
      ...DEFAULT_VOLUMES,
      activity: 1,
      prayer: 0,
    })
  })
})

describe('mergeSettings', () => {
  it('fills missing volume keys from a partial stored volumes object', () => {
    const merged = mergeSettings({
      volumes: { activity: 0.5 } as never,
    })
    expect(merged.volumes).toEqual({
      ...DEFAULT_VOLUMES,
      activity: 0.5,
    })
  })

  it('drops a NaN volume back to the default instead of keeping it', () => {
    const merged = mergeSettings({
      volumes: { activity: Number.NaN, prayer: 0.3 } as never,
    })
    expect(merged.volumes.activity).toBe(0.8)
    expect(merged.volumes.prayer).toBe(0.3)
  })
})

describe('persistSettings', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('never persists a NaN volume from a patch', async () => {
    // Seed the mirror (jsdom has no IndexedDB, so the store uses it) with
    // a partial volumes object, then commit a NaN volume.
    window.localStorage.setItem(
      'waqti:settings',
      JSON.stringify({ volumes: { activity: 0.5 } }),
    )
    const next = await persistSettings({
      volumes: { prayer: Number.NaN },
    })
    expect(next.volumes.activity).toBe(0.5)
    expect(next.volumes.prayer).toBe(0.8)
    for (const value of Object.values(next.volumes)) {
      expect(Number.isFinite(value)).toBe(true)
    }
    // The mirror written back is finite too.
    const mirror = JSON.parse(
      window.localStorage.getItem('waqti:settings') ?? '{}',
    ) as { volumes: Record<string, unknown> }
    expect(mirror.volumes.prayer).toBe(0.8)
  })
})
