import { db, isValidActivity, newId, type Activity } from '../../lib/db/db'
import { dayBounds, epochMsForToday, minutesOfDay } from '../../lib/time/timeService'
import { MS_PER_MINUTE } from '../../lib/time/timeConstants'

/**
 * Activity persistence seam for the timeline (doc 03 §3).
 * All Dexie access goes through here so the TimelineView stays testable
 * (tests mock this module) and no component touches Dexie directly.
 */

export interface ActivityInput {
  title: string
  description?: string
  startMs: number
  endMs: number
  colorId: string
}

/**
 * Activities overlapping the day containing `dayMs` (absolute instants:
 * startMs < nextMidnight && endMs > midnight), validated and sorted.
 * An activity spanning midnight is returned on its start day.
 */
export async function loadDayActivities(
  dayMs: number,
  timeZone: string,
): Promise<Activity[]> {
  const { startMs, endMs } = dayBounds(dayMs, timeZone)
  const rows = await db.activities
    .where('startMs')
    .below(endMs)
    .filter((a) => a.endMs > startMs)
    .sortBy('startMs')
  return rows.filter(isValidActivity)
}

export async function createActivity(input: ActivityInput): Promise<Activity> {
  const now = Date.now()
  const activity: Activity = {
    id: newId(),
    title: input.title,
    description: input.description || undefined,
    startMs: input.startMs,
    endMs: input.endMs,
    colorId: input.colorId,
    createdAt: now,
    updatedAt: now,
  }
  await db.activities.put(activity)
  return activity
}

export async function updateActivity(
  id: string,
  patch: Partial<ActivityInput>,
): Promise<Activity | null> {
  const existing = await db.activities.get(id)
  if (!existing) return null
  const next: Activity = {
    ...existing,
    ...patch,
    description: patch.description === undefined ? existing.description : patch.description || undefined,
    updatedAt: Date.now(),
  }
  await db.activities.put(next)
  return next
}

export async function deleteActivity(id: string): Promise<void> {
  await db.activities.delete(id)
}

/** Re-insert a previously deleted activity with its original id (undo). */
export async function restoreActivity(activity: Activity): Promise<Activity> {
  await db.activities.put(activity)
  return activity
}

/** Minutes-of-day span of an activity relative to the day containing `dayMs`. */
export function activityToMinutes(
  activity: Activity,
  dayMs: number,
  timeZone: string,
): { startMin: number; endMin: number } {
  const { startMs } = dayBounds(dayMs, timeZone)
  const startMin = minutesOfDay(activity.startMs, timeZone)
  // endMin may exceed 1440 when the activity spans midnight.
  const endMin = Math.round((activity.endMs - startMs) / MS_PER_MINUTE)
  return { startMin, endMin }
}

/** Absolute instants for a minutes-of-day span on the day containing `dayMs`. */
export function minutesToEpoch(
  dayMs: number,
  startMin: number,
  endMin: number,
  timeZone: string,
): { startMs: number; endMs: number } {
  return {
    startMs: epochMsForToday(startMin, timeZone, dayMs),
    endMs: epochMsForToday(endMin, timeZone, dayMs),
  }
}
