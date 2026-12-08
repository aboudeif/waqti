import type { Activity, FiredKind } from '../db/db'
import { firedEventId, hasFired, markFired } from '../db/db'
import { DEFAULT_TIME_ZONE, isSameDay, playActivitySound } from './timeService'
import { MS_PER_MINUTE } from './timeConstants'
import { showToast } from '../../features/notifications/toastStore'

/**
 * Activity-completion scheduler (doc 02 FR-A10, doc 03 §5).
 *
 * An activity completes at `endMs + MS_PER_MINUTE` (the first minute after its end).
 * Firing is deduped through the persisted fired-event log with a
 * deterministic id, so a completion can never fire twice — across refresh,
 * sleep/wake, or repeated ticks. An activity whose completion instant is no
 * longer on the same calendar day as "now" is treated as missed and never
 * replayed (no whole-day replay on reopening).
 */

export interface FiredStore {
  hasFired: (id: string) => Promise<boolean>
  markFired: (kind: FiredKind, entityId: string, instantMs: number) => Promise<string>
}

const defaultFiredStore: FiredStore = { hasFired, markFired }

export interface CompletionOptions {
  timeZone?: string
  firedStore?: FiredStore
  /** Called after a firing is recorded; defaults to the registered sound player. */
  playSound?: () => void | Promise<void>
}

/**
 * Check `activities` against `nowMs`; fire once for each activity whose
 * completion instant has passed. Returns the activities that fired.
 * Safe to call on every tick — already-fired activities are skipped via the
 * persisted log, and storage failures are swallowed (never crash the app).
 */
export async function checkActivityCompletions(
  activities: Activity[],
  nowMs: number,
  opts: CompletionOptions = {},
): Promise<Activity[]> {
  const timeZone = opts.timeZone ?? DEFAULT_TIME_ZONE
  const store = opts.firedStore ?? defaultFiredStore
  const fired: Activity[] = []

  for (const activity of activities) {
    const completionMs = activity.endMs + MS_PER_MINUTE
    if (nowMs < completionMs) continue
    // Grace window: same calendar day only — never replay old completions.
    if (!isSameDay(completionMs, nowMs, timeZone)) continue
    const id = firedEventId('activity', activity.id, completionMs)
    let already: boolean
    try {
      already = await store.hasFired(id)
    } catch {
      continue
    }
    if (already) continue
    try {
      await store.markFired('activity', activity.id, completionMs)
    } catch {
      continue
    }
    fired.push(activity)
    // Toast alongside the sound, after the firing is recorded — the
    // persisted log above guarantees this runs once per completion, and
    // the toast store dedups by the same id if this is ever re-entered.
    showToast({ id, kind: 'activity', title: activity.title })
    try {
      if (opts.playSound) await opts.playSound()
      else await playActivitySound()
    } catch {
      // Sound failure must not un-record the firing or crash the app.
    }
  }
  return fired
}
