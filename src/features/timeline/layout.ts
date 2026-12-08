/**
 * Timeline geometry + overlap layout (doc 03 §4, doc 02 FR-A3/FR-A6).
 *
 * Pure functions only — no React, no DOM — so every rule is unit-testable.
 * Intervals are half-open: an activity ending at 10:00 does NOT overlap one
 * starting at 10:00. The visual end (max(end, start + 30 min)) is used in
 * the overlap check so a 1-minute activity stays clickable.
 */

import {
  HALF_DAY_MINUTES,
  MINUTES_PER_DAY,
} from '../../lib/time/timeConstants'

export { MINUTES_PER_DAY }

/** Minimum visual height of an activity block, in minutes. */
export const MIN_VISUAL_MINUTES = 30
/** Snap applied during drags; exact minutes are entered via the dialog. */
export const DRAG_SNAP_MINUTES = 5
/** Minimum activity duration, in minutes (doc 02 §6 edge case 13). */
export const MIN_DURATION_MINUTES = 1
/** Default duration of an activity created by a plain click (no drag). */
export const CLICK_CREATE_DEFAULT_MINUTES = 30

export interface VisibleRange {
  /** Minutes-of-day at the top of the visible strip. */
  startMin: number
  /** Minutes-of-day at the bottom of the visible strip. */
  endMin: number
}

export const FULL_DAY_RANGE: VisibleRange = { startMin: 0, endMin: MINUTES_PER_DAY }
/** Visible range for the morning half of the day (00:00–12:00). */
export const MORNING_RANGE: VisibleRange = { startMin: 0, endMin: HALF_DAY_MINUTES }
/** Visible range for the afternoon half of the day (12:00–24:00). */
export const AFTERNOON_RANGE: VisibleRange = { startMin: HALF_DAY_MINUTES, endMin: MINUTES_PER_DAY }

function clampMinutes(m: number): number {
  return Math.min(Math.max(m, 0), MINUTES_PER_DAY)
}

/** Y (px from the top of the grid) for a minutes-of-day value. */
export function minutesToY(
  minutes: number,
  heightPx: number,
  range: VisibleRange = FULL_DAY_RANGE,
): number {
  const span = range.endMin - range.startMin
  if (span <= 0 || heightPx <= 0) return 0
  return ((minutes - range.startMin) / span) * heightPx
}

/**
 * Minutes-of-day for a Y (px from the top of the grid). Rounds to the
 * nearest `snap` minutes (default 1 = exact minute); clamps to the visible
 * range.
 */
export function yToMinutes(
  yPx: number,
  heightPx: number,
  range: VisibleRange = FULL_DAY_RANGE,
  snap: number = 1,
): number {
  const span = range.endMin - range.startMin
  if (span <= 0 || heightPx <= 0) return range.startMin
  const raw = range.startMin + (yPx / heightPx) * span
  const snapped = Math.round(raw / snap) * snap
  return Math.min(Math.max(snapped, range.startMin), range.endMin)
}

/** Round-trip helper: minutes -> y -> minutes (used by tests and the UI). */
export function roundTripMinutes(
  minutes: number,
  heightPx: number,
  range: VisibleRange = FULL_DAY_RANGE,
): number {
  return yToMinutes(minutesToY(minutes, heightPx, range), heightPx, range, 1)
}

/**
 * Normalize a drag span. When the drag end is at or before the drag start,
 * the span crosses midnight: the end rolls into the next day (endMin > 1440).
 * Returns the span in absolute minutes-of-day (endMin may exceed 1440).
 */
export function normalizeDragSpan(
  startMin: number,
  endMin: number,
): { startMin: number; endMin: number; spansMidnight: boolean; durationMin: number } {
  const start = clampMinutes(startMin)
  if (endMin <= startMin) {
    // Dragged upwards / across midnight — end belongs to the next day.
    const end = clampMinutes(endMin) + MINUTES_PER_DAY
    return { startMin: start, endMin: end, spansMidnight: true, durationMin: end - start }
  }
  return {
    startMin: start,
    endMin: clampMinutes(endMin),
    spansMidnight: false,
    durationMin: clampMinutes(endMin) - start,
  }
}

/**
 * Normalize a pointer drag that creates an activity. Unlike
 * normalizeDragSpan, an upward drag is usually a reversed same-day
 * selection (drag 11:00 → 09:00 means 09:00–11:00); it is only read as a
 * midnight crossing when the reversed span would be absurdly long
 * (gap > 12h, e.g. 23:00 → 01:00 means 23:00–01:00 next day). A zero-length
 * drag (a click) is left to the caller, which opens a 30-minute default.
 */
export function normalizeCreateDrag(
  startMin: number,
  currentMin: number,
): { startMin: number; endMin: number; spansMidnight: boolean; durationMin: number } {
  const raw = currentMin - startMin
  if (raw >= 0) return normalizeDragSpan(startMin, currentMin)
  const gap = -raw
  // Reversed span longer than half a day is read as a midnight crossing.
  if (gap > HALF_DAY_MINUTES) {
    return {
      startMin: clampMinutes(startMin),
      endMin: clampMinutes(currentMin) + MINUTES_PER_DAY,
      spansMidnight: true,
      durationMin: MINUTES_PER_DAY - gap,
    }
  }
  return { startMin: clampMinutes(currentMin), endMin: clampMinutes(startMin), spansMidnight: false, durationMin: gap }
}

// ---------------------------------------------------------------------------
// Overlap layout: cluster → greedy column packing → right-expansion
// (Google Calendar standard, doc 03 §4, ADR-7).
// ---------------------------------------------------------------------------

export interface LayoutInput {
  id: string
  /** Minutes-of-day of the start (0–1440). */
  startMin: number
  /** Minutes-of-day of the end; may exceed 1440 for midnight-spanning items. */
  endMin: number
}

export interface PlacedActivity {
  id: string
  column: number
  columnCount: number
  /** Left edge as % of the grid width. */
  leftPct: number
  /** Width as % of the grid width. */
  widthPct: number
  /** Visual start (minutes-of-day), clamped to the day. */
  visualStartMin: number
  /** Visual end (minutes-of-day), >= start + MIN_VISUAL_MINUTES, clamped to 1440. */
  visualEndMin: number
}

function visualEnd(item: LayoutInput): number {
  return Math.min(Math.max(item.endMin, item.startMin + MIN_VISUAL_MINUTES), MINUTES_PER_DAY)
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  // Half-open intervals: [start, end).
  return aStart < bEnd && bStart < aEnd
}

/**
 * Lay out a day's activities. Overlapping activities share the width in
 * columns; non-overlapping ones expand to the full width. Every activity
 * stays visible and clickable.
 */
export function layoutActivities(items: LayoutInput[]): PlacedActivity[] {
  const sorted = [...items].sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin)
  const placed: PlacedActivity[] = []

  // 1. Cluster: consecutive items whose visual span touches the cluster.
  let cluster: LayoutInput[] = []
  let clusterEnd = -1
  const flushCluster = (): void => {
    if (cluster.length === 0) return
    placeCluster(cluster, placed)
    cluster = []
    clusterEnd = -1
  }
  for (const item of sorted) {
    const vEnd = visualEnd(item)
    const vStart = Math.min(Math.max(item.startMin, 0), MINUTES_PER_DAY)
    if (cluster.length > 0 && vStart >= clusterEnd) flushCluster()
    cluster.push(item)
    clusterEnd = Math.max(clusterEnd, vEnd)
  }
  flushCluster()
  return placed
}

function placeCluster(cluster: LayoutInput[], out: PlacedActivity[]): void {
  // 2. Greedy column packing: smallest column whose last item ended
  // (half-open: end <= start reuses the column).
  const columnEnds: number[] = []
  const columns: LayoutInput[][] = []
  const columnOf = new Map<string, number>()
  for (const item of cluster) {
    const vStart = Math.min(Math.max(item.startMin, 0), MINUTES_PER_DAY)
    const vEnd = visualEnd(item)
    let col = columns.findIndex((_, i) => (columnEnds[i] ?? 0) <= vStart)
    if (col === -1) {
      col = columns.length
      columns.push([])
      columnEnds.push(0)
    }
    columns[col].push(item)
    columnEnds[col] = vEnd
    columnOf.set(item.id, col)
  }
  const columnCount = Math.max(columns.length, 1)

  // 3. Right-expansion: widen across columns to the right until a column
  // holds an item overlapping this one.
  for (const item of cluster) {
    const col = columnOf.get(item.id) ?? 0
    const vStart = Math.min(Math.max(item.startMin, 0), MINUTES_PER_DAY)
    const vEnd = visualEnd(item)
    let span = 1
    for (let c = col + 1; c < columnCount; c++) {
      const blocked = columns[c].some((other) =>
        overlaps(vStart, vEnd, Math.max(other.startMin, 0), visualEnd(other)),
      )
      if (blocked) break
      span++
    }
    out.push({
      id: item.id,
      column: col,
      columnCount,
      leftPct: (col / columnCount) * 100,
      widthPct: (span / columnCount) * 100,
      visualStartMin: vStart,
      visualEndMin: vEnd,
    })
  }
}
