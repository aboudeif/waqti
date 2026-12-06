import { describe, expect, it, vi, beforeEach } from 'vitest'
import type { Activity } from '../../../lib/db/db'
import { checkActivityCompletions, type FiredStore } from '../completions'
import { epochMsForToday } from '../timeService'
import {
  getToasts,
  resetToastStore,
} from '../../../features/notifications/toastStore'

function activity(id: string, startMin: number, endMin: number, dayMs: number): Activity {
  return {
    id,
    title: `Activity ${id}`,
    startMs: epochMsForToday(startMin, 'Africa/Cairo', dayMs),
    endMs: epochMsForToday(endMin, 'Africa/Cairo', dayMs),
    colorId: 'blue',
    createdAt: dayMs,
    updatedAt: dayMs,
  }
}

function memoryStore(): FiredStore & { fired: Set<string> } {
  const fired = new Set<string>()
  return {
    fired,
    hasFired: async (id) => fired.has(id),
    markFired: async (_kind, entityId, instantMs) => {
      const id = `activity:${entityId}:${Math.floor(instantMs / 60_000)}`
      fired.add(id)
      return id
    },
  }
}

describe('checkActivityCompletions', () => {
  const day = Date.UTC(2026, 5, 1, 12, 0) // midday Jun 1 2026 (Cairo)
  const tz = 'Africa/Cairo'

  beforeEach(() => {
    resetToastStore()
  })

  it('shows one toast when an activity completes, and none on a repeat tick', async () => {
    const store = memoryStore()
    const a = activity('a', 600, 630, day) // ends 10:30
    const fired = await checkActivityCompletions([a], a.endMs + 60_000, {
      timeZone: tz,
      firedStore: store,
    })
    expect(fired).toEqual([a])
    expect(getToasts()).toHaveLength(1)
    expect(getToasts()[0]).toMatchObject({
      kind: 'activity',
      title: 'Activity a',
    })
    // Second tick: no duplicate firing, no duplicate toast.
    await checkActivityCompletions([a], a.endMs + 120_000, {
      timeZone: tz,
      firedStore: store,
    })
    expect(getToasts()).toHaveLength(1)
  })

  it('fires once at endMs + 60s and never again', async () => {
    const store = memoryStore()
    const a = activity('a', 600, 630, day) // ends 10:30
    const atCompletion = a.endMs + 60_000 // 10:31
    expect(await checkActivityCompletions([a], atCompletion - 1, { timeZone: tz, firedStore: store })).toEqual([])
    const fired = await checkActivityCompletions([a], atCompletion, { timeZone: tz, firedStore: store })
    expect(fired).toEqual([a])
    expect(store.fired.size).toBe(1)
    // Second tick: no duplicate.
    expect(await checkActivityCompletions([a], atCompletion + 60_000, { timeZone: tz, firedStore: store })).toEqual([])
    expect(store.fired.size).toBe(1)
  })

  it('fires multiple activities ending at the same time', async () => {
    const store = memoryStore()
    const a = activity('a', 600, 630, day)
    const b = activity('b', 540, 630, day)
    const fired = await checkActivityCompletions([a, b], a.endMs + 60_000, {
      timeZone: tz,
      firedStore: store,
    })
    expect(fired.map((x) => x.id).sort()).toEqual(['a', 'b'])
    expect(store.fired.size).toBe(2)
  })

  it('never replays an activity whose completion was yesterday', async () => {
    const store = memoryStore()
    const a = activity('a', 600, 630, day)
    const nextDay = a.endMs + 24 * 60 * 60 * 1000
    expect(await checkActivityCompletions([a], nextDay, { timeZone: tz, firedStore: store })).toEqual([])
    expect(store.fired.size).toBe(0)
  })

  it('calls the sound player after recording the firing', async () => {
    const store = memoryStore()
    const playSound = vi.fn()
    const a = activity('a', 600, 630, day)
    await checkActivityCompletions([a], a.endMs + 60_000, {
      timeZone: tz,
      firedStore: store,
      playSound,
    })
    expect(playSound).toHaveBeenCalledTimes(1)
    expect(store.fired.size).toBe(1)
  })

  it('does not crash when the fired store throws', async () => {
    const broken: FiredStore = {
      hasFired: async () => {
        throw new Error('no storage')
      },
      markFired: async () => {
        throw new Error('no storage')
      },
    }
    const a = activity('a', 600, 630, day)
    await expect(
      checkActivityCompletions([a], a.endMs + 60_000, { timeZone: tz, firedStore: broken }),
    ).resolves.toEqual([])
  })
})
