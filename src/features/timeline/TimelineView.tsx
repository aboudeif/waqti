import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Undo2, X } from 'lucide-react'
import type { Activity } from '../../lib/db/db'
import { getSettings } from '../../lib/db/db'
import { checkActivityCompletions } from '../../lib/time/completions'
import {
  DEFAULT_TIME_ZONE,
  formatClock,
  formatDay,
  formatMinutes,
  minuteBucket,
  minutesOfDay,
} from '../../lib/time/timeService'
import { MS_PER_DAY, MS_PER_SECOND } from '../../lib/time/timeConstants'
import { useNowMs } from '../../lib/time/useNow'
import {
  activityToMinutes,
  createActivity,
  deleteActivity,
  loadDayActivities,
  minutesToEpoch,
  restoreActivity,
  updateActivity,
} from './activities'
import { ActivityDialog, type ActivityFormData } from './ActivityDialog'
import {
  AFTERNOON_RANGE,
  CLICK_CREATE_DEFAULT_MINUTES,
  DRAG_SNAP_MINUTES,
  FULL_DAY_RANGE,
  MINUTES_PER_DAY,
  MIN_DURATION_MINUTES,
  MORNING_RANGE,
  layoutActivities,
  normalizeCreateDrag,
  yToMinutes,
  type PlacedActivity,
  type VisibleRange,
} from './layout'
import { DEFAULT_COLOR_ID, getPaletteColor } from './palette'

/**
 * TimelineView — the 24-hour interactive day timeline (doc 02 FR-A1..A10).
 *
 * - 24h vertical grid, hour labels, current hour highlighted, minute precision.
 * - Drag-to-create (5-min snap, exact minutes in the dialog), drag-to-move,
 *   8px edge handles to resize, keyboard adjust, delete, undo (depth 50).
 * - Overlap layout: cluster → greedy column packing → right-expansion.
 * - Now-line above all layers, blue elapsed overlay under the blocks.
 * - Midnight rollover: activities queried by absolute instants; a span
 *   crossing midnight renders on its start day and is marked "continues".
 * - Completion: at endMs + 60s each activity fires once via the persisted
 *   fired-event log; sound plays through the registered audio player
 *   (pending until the audio engine lands) and an in-app cue is shown.
 */

export interface TimelineViewProps {
  /** IANA zone; defaults to the stored setting, else Africa/Cairo. */
  timeZone?: string
  /** Day to show (epoch ms); defaults to today. */
  dateMs?: number
  className?: string
  onActivityComplete?: (activity: Activity) => void
}

type RangeKey = 'full' | 'morning' | 'afternoon' | 'around-now'

/** Half-width of the "around now" range, minutes (±3 h around now). */
const AROUND_NOW_HALF_WINDOW_MINUTES = 180
/** Minimum width of the "around now" range, minutes (6 h). */
const AROUND_NOW_MIN_WINDOW_MINUTES = 360
/** Keyboard nudge step, minutes (Shift = large step). */
const KEYBOARD_STEP_MINUTES = 5
const KEYBOARD_STEP_LARGE_MINUTES = 15
/** Blocks shorter than this get the one-line compact label. */
const COMPACT_LABEL_MAX_MINUTES = 120
/** Minimum drag-ghost height, % of the grid (keeps a click visible). */
const MIN_GHOST_HEIGHT_PCT = 0.5
/** Undo history depth (doc 02 FR-A4). */
const MAX_UNDO_DEPTH = 50
/** The now-line only needs 5 s accuracy. */
const TIMELINE_NOW_REFRESH_MS = 5 * MS_PER_SECOND

const RANGE_DEFS: Record<Exclude<RangeKey, 'around-now'>, VisibleRange> = {
  full: FULL_DAY_RANGE,
  morning: MORNING_RANGE,
  afternoon: AFTERNOON_RANGE,
}

interface UndoEntry {
  label: string
  undo: () => Promise<void>
}

type DragState =
  | { kind: 'create'; startMin: number; currentMin: number }
  | {
      kind: 'move'
      id: string
      origStartMin: number
      origEndMin: number
      deltaMin: number
    }
  | {
      kind: 'resize'
      id: string
      edge: 'top' | 'bottom'
      origStartMin: number
      origEndMin: number
      startMin: number
      endMin: number
    }
  | null

interface DialogState {
  mode: 'create' | 'edit'
  initial: ActivityFormData
  editingId: string | null
  /** Snapshot for undo when editing. */
  before: Activity | null
}

function isDarkPreferred(): boolean {
  if (typeof window === 'undefined') return false
  if (document.documentElement.classList.contains('dark')) return true
  if (typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

function usePrefersDark(): boolean {
  const [dark, setDark] = useState(() => isDarkPreferred())
  useEffect(() => {
    const update = (): void => setDark(isDarkPreferred())
    const observer = new MutationObserver(update)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    })
    // Sync once on mount: the initializer above runs before the
    // ThemeProvider's effect adds `.dark`, and under StrictMode the
    // double-invoked effect can disconnect the first observer before its
    // microtask fires — so the boot-time toggle would otherwise be missed
    // and blocks would keep the light palette in dark mode.
    update()
    if (typeof window.matchMedia === 'function') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)')
      mq.addEventListener('change', update)
      return () => {
        observer.disconnect()
        mq.removeEventListener('change', update)
      }
    }
    return () => observer.disconnect()
  }, [])
  return dark
}

export function TimelineView({
  timeZone: timeZoneProp,
  dateMs,
  className,
  onActivityComplete,
}: TimelineViewProps) {
  const { t, i18n } = useTranslation('timeline')
  const locale = i18n.language || 'en'
  const [timeZone, setTimeZone] = useState(timeZoneProp ?? DEFAULT_TIME_ZONE)
  const nowMs = useNowMs(TIMELINE_NOW_REFRESH_MS)
  const viewDayMs = dateMs ?? nowMs
  const dark = usePrefersDark()

  const [activities, setActivities] = useState<Activity[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [dialog, setDialog] = useState<DialogState | null>(null)
  const [drag, setDrag] = useState<DragState>(null)
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([])
  const [completedNotice, setCompletedNotice] = useState<string[]>([])
  const [rangeKey, setRangeKey] = useState<RangeKey>('full')

  const gridRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<DragState>(null)
  const dragStartYRef = useRef(0)
  // Rect frozen at drag start: pointer math must stay stable even if the
  // header/footer change height (async content settling) mid-drag.
  const dragRectRef = useRef<DOMRect | null>(null)
  const activitiesRef = useRef<Activity[]>([])
  const dialogRef = useRef<DialogState | null>(null)
  // Sync refs after render (never assign refs during render).
  useEffect(() => {
    activitiesRef.current = activities
    dialogRef.current = dialog
  })

  const range: VisibleRange = useMemo(() => {
    if (rangeKey === 'around-now') {
      const nowMin = minutesOfDay(nowMs, timeZone)
      const startMin = Math.max(0, nowMin - AROUND_NOW_HALF_WINDOW_MINUTES)
      const endMin = Math.min(
        MINUTES_PER_DAY,
        nowMin + AROUND_NOW_HALF_WINDOW_MINUTES,
      )
      // Keep at least a 6h window.
      if (endMin - startMin < AROUND_NOW_MIN_WINDOW_MINUTES) {
        if (startMin === 0)
          return { startMin: 0, endMin: AROUND_NOW_MIN_WINDOW_MINUTES }
        return {
          startMin: MINUTES_PER_DAY - AROUND_NOW_MIN_WINDOW_MINUTES,
          endMin: MINUTES_PER_DAY,
        }
      }
      return { startMin, endMin }
    }
    return RANGE_DEFS[rangeKey]
  }, [rangeKey, nowMs, timeZone])

  const nowMin = minutesOfDay(nowMs, timeZone)
  const currentHour = Math.floor(nowMin / 60)

  // Follow a timeZone prop when the parent passes one (render-phase
  // adjustment: the prop is stable between changes, so this never
  // interrupts user input).
  const [prevTimeZoneProp, setPrevTimeZoneProp] = useState(timeZoneProp)
  if (timeZoneProp !== undefined && timeZoneProp !== prevTimeZoneProp) {
    setPrevTimeZoneProp(timeZoneProp)
    setTimeZone(timeZoneProp)
  }

  // Resolve the configured timezone from stored settings when no prop given.
  useEffect(() => {
    if (timeZoneProp) return
    let cancelled = false
    getSettings()
      .then((s) => {
        if (!cancelled && s.timeZone) setTimeZone(s.timeZone)
      })
      .catch(() => {
        // Storage unavailable — keep the Africa/Cairo default.
      })
    return () => {
      cancelled = true
    }
  }, [timeZoneProp])

  // Load the day's activities. State updates happen only in promise
  // callbacks (external-system sync), never synchronously in an effect.
  const load = useCallback(() => {
    return loadDayActivities(viewDayMs, timeZone).then(
      (rows) => setActivities(rows),
      () => {
        // Storage failure must degrade gracefully, never crash (doc 02 §5).
        setActivities([])
      },
    )
  }, [viewDayMs, timeZone])

  useEffect(() => {
    void load()
  }, [load])

  // Midnight rollover: reload when the viewed day changes.
  const dayKey = `${Math.floor(viewDayMs / MS_PER_DAY)}`
  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayKey])

  const pushUndo = useCallback((entry: UndoEntry) => {
    setUndoStack((prev) => [...prev.slice(-(MAX_UNDO_DEPTH - 1)), entry])
  }, [])

  const undo = useCallback(async () => {
    const entry = undoStack[undoStack.length - 1]
    if (!entry) return
    setUndoStack((prev) => prev.slice(0, -1))
    try {
      await entry.undo()
    } catch {
      // Undo failure is non-fatal; the list is already updated locally.
    }
    await load()
  }, [undoStack, load])

  // Ctrl+Z / Cmd+Z undo (not while typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement | null
      const typing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) {
        e.preventDefault()
        void undo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo])

  // Activity completion check — runs when the minute changes.
  const currentMinuteBucket = minuteBucket(nowMs)
  useEffect(() => {
    if (activitiesRef.current.length === 0) return
    let cancelled = false
    checkActivityCompletions(activitiesRef.current, nowMs, { timeZone })
      .then((fired) => {
        if (cancelled || fired.length === 0) return
        setCompletedNotice((prev) => [...prev, ...fired.map((a) => a.title)])
        for (const activity of fired) onActivityComplete?.(activity)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentMinuteBucket])

  const placed = useMemo<PlacedActivity[]>(() => {
    return layoutActivities(
      activities.map((a) => ({
        id: a.id,
        ...activityToMinutes(a, viewDayMs, timeZone),
      })),
    )
  }, [activities, viewDayMs, timeZone])

  const placedById = useMemo(
    () => new Map(placed.map((p) => [p.id, p])),
    [placed],
  )
  const activityById = useMemo(
    () => new Map(activities.map((a) => [a.id, a])),
    [activities],
  )

  // ---- pointer geometry -------------------------------------------------
  const minutesFromClientY = useCallback(
    (clientY: number, snap: number = DRAG_SNAP_MINUTES): number => {
      const el = gridRef.current
      if (!el) return range.startMin
      const rect = dragRectRef.current ?? el.getBoundingClientRect()
      if (rect.height <= 0) return range.startMin
      return yToMinutes(clientY - rect.top, rect.height, range, snap)
    },
    [range],
  )

  const finishCreateDrag = useCallback(
    (state: { kind: 'create'; startMin: number; currentMin: number }) => {
      // A press without a real drag is a click: open a 30-minute default.
      if (Math.abs(state.currentMin - state.startMin) < DRAG_SNAP_MINUTES) {
        const startMin = state.startMin
        const endMin = Math.min(
          startMin + CLICK_CREATE_DEFAULT_MINUTES,
          MINUTES_PER_DAY,
        )
        setDialog({
          mode: 'create',
          initial: {
            title: '',
            description: '',
            startMin:
              endMin - startMin < MIN_DURATION_MINUTES
                ? Math.max(0, endMin - CLICK_CREATE_DEFAULT_MINUTES)
                : startMin,
            endMin,
            colorId: DEFAULT_COLOR_ID,
          },
          editingId: null,
          before: null,
        })
        return
      }
      const span = normalizeCreateDrag(state.startMin, state.currentMin)
      setDialog({
        mode: 'create',
        initial: {
          title: '',
          description: '',
          startMin: span.startMin,
          endMin: span.endMin,
          colorId: DEFAULT_COLOR_ID,
        },
        editingId: null,
        before: null,
      })
    },
    [],
  )

  const finishMoveResize = useCallback(
    async (state: Extract<DragState, { kind: 'move' | 'resize' }>) => {
      const activity = activityById.get(state.id)
      if (!activity) return
      let startMin: number
      let endMin: number
      if (state.kind === 'move') {
        const duration = state.origEndMin - state.origStartMin
        startMin = Math.min(
          Math.max(state.origStartMin + state.deltaMin, 0),
          MINUTES_PER_DAY,
        )
        endMin = startMin + duration
      } else {
        startMin = state.startMin
        endMin = state.endMin
      }
      if (startMin === state.origStartMin && endMin === state.origEndMin) {
        setSelectedId(state.id)
        return
      }
      const { startMs, endMs } = minutesToEpoch(
        viewDayMs,
        startMin,
        endMin,
        timeZone,
      )
      const before = { ...activity }
      const next = await updateActivity(state.id, { startMs, endMs })
      if (next) {
        setActivities((prev) => prev.map((a) => (a.id === state.id ? next : a)))
        setSelectedId(state.id)
        pushUndo({
          label: activity.title,
          undo: async () => {
            await updateActivity(state.id, {
              title: before.title,
              description: before.description,
              startMs: before.startMs,
              endMs: before.endMs,
              colorId: before.colorId,
            })
          },
        })
      }
    },
    [activityById, viewDayMs, timeZone, pushUndo],
  )

  const onGridPointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return
    if ((e.target as HTMLElement).closest('[data-activity-block]')) return
    dragRectRef.current = e.currentTarget.getBoundingClientRect()
    const startMin = minutesFromClientY(e.clientY)
    const state: DragState = { kind: 'create', startMin, currentMin: startMin }
    dragRef.current = state
    setDrag(state)
    dragStartYRef.current = e.clientY
    e.currentTarget.setPointerCapture?.(e.pointerId)
    setSelectedId(null)
  }

  const onGridPointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    const state = dragRef.current
    if (!state) return
    if (state.kind === 'create') {
      const next = { ...state, currentMin: minutesFromClientY(e.clientY) }
      dragRef.current = next
      setDrag(next)
    } else if (state.kind === 'move') {
      const rect =
        dragRectRef.current ?? gridRef.current?.getBoundingClientRect()
      if (!rect) return
      const span = range.endMin - range.startMin
      const deltaMin =
        rect.height > 0
          ? Math.round(
              (((e.clientY - dragStartYRef.current) / rect.height) * span) /
                DRAG_SNAP_MINUTES,
            ) * DRAG_SNAP_MINUTES
          : 0
      const next = { ...state, deltaMin }
      dragRef.current = next
      setDrag(next)
    } else {
      const currentMin = minutesFromClientY(e.clientY)
      const next =
        state.edge === 'top'
          ? {
              ...state,
              startMin: Math.min(
                Math.max(currentMin, 0),
                state.origEndMin - MIN_DURATION_MINUTES,
              ),
              endMin: state.origEndMin,
            }
          : {
              ...state,
              startMin: state.origStartMin,
              endMin: Math.max(
                Math.min(currentMin, state.origStartMin + MINUTES_PER_DAY),
                state.origStartMin + MIN_DURATION_MINUTES,
              ),
            }
      dragRef.current = next
      setDrag(next)
    }
  }

  const onGridPointerUp = (e: React.PointerEvent<HTMLDivElement>): void => {
    const state = dragRef.current
    dragRef.current = null
    dragRectRef.current = null
    setDrag(null)
    if (!state) return
    if (state.kind === 'create') {
      finishCreateDrag(state)
    } else {
      void finishMoveResize(state)
    }
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId)
    } catch {
      // No capture held (jsdom) — ignore.
    }
  }

  const onBlockPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    activity: Activity,
    edge: 'top' | 'bottom' | null,
  ): void => {
    if (e.button !== 0) return
    e.stopPropagation()
    dragRectRef.current = gridRef.current?.getBoundingClientRect() ?? null
    const { startMin, endMin } = activityToMinutes(
      activity,
      viewDayMs,
      timeZone,
    )
    const state: DragState =
      edge === null
        ? {
            kind: 'move',
            id: activity.id,
            origStartMin: startMin,
            origEndMin: endMin,
            deltaMin: 0,
          }
        : {
            kind: 'resize',
            id: activity.id,
            edge,
            origStartMin: startMin,
            origEndMin: endMin,
            startMin,
            endMin,
          }
    dragRef.current = state
    setDrag(state)
    dragStartYRef.current = e.clientY
    setSelectedId(activity.id)
    // Capture on the grid so moves keep tracking outside the block.
    gridRef.current?.setPointerCapture?.(e.pointerId)
  }

  // ---- dialog save / delete ---------------------------------------------
  const handleDialogSave = async (data: ActivityFormData): Promise<void> => {
    if (!dialog) return
    const { startMs, endMs } = minutesToEpoch(
      viewDayMs,
      data.startMin,
      data.endMin,
      timeZone,
    )
    if (dialog.mode === 'create') {
      const created = await createActivity({
        title: data.title,
        description: data.description,
        startMs,
        endMs,
        colorId: data.colorId,
      })
      setActivities((prev) =>
        [...prev, created].sort((a, b) => a.startMs - b.startMs),
      )
      setSelectedId(created.id)
      pushUndo({
        label: created.title,
        undo: async () => {
          await deleteActivity(created.id)
        },
      })
    } else if (dialog.editingId && dialog.before) {
      const before = dialog.before
      const next = await updateActivity(dialog.editingId, {
        title: data.title,
        description: data.description,
        startMs,
        endMs,
        colorId: data.colorId,
      })
      if (next) {
        setActivities((prev) => prev.map((a) => (a.id === next.id ? next : a)))
        pushUndo({
          label: before.title,
          undo: async () => {
            await updateActivity(before.id, {
              title: before.title,
              description: before.description,
              startMs: before.startMs,
              endMs: before.endMs,
              colorId: before.colorId,
            })
          },
        })
      }
    }
    setDialog(null)
  }

  const handleDialogDelete = async (): Promise<void> => {
    if (!dialog?.editingId || !dialog.before) return
    const removed = dialog.before
    await deleteActivity(removed.id)
    setActivities((prev) => prev.filter((a) => a.id !== removed.id))
    setSelectedId(null)
    pushUndo({
      label: removed.title,
      undo: async () => {
        await restoreActivity(removed)
      },
    })
    setDialog(null)
  }

  const openEditDialog = (activity: Activity): void => {
    const { startMin, endMin } = activityToMinutes(
      activity,
      viewDayMs,
      timeZone,
    )
    setDialog({
      mode: 'edit',
      initial: {
        title: activity.title,
        description: activity.description ?? '',
        startMin,
        endMin,
        colorId: activity.colorId,
      },
      editingId: activity.id,
      before: { ...activity },
    })
  }

  // ---- keyboard adjust ----------------------------------------------------
  // Takes the activity directly (not selectedId): focus + keydown can fire
  // back-to-back before the selection state flushes.
  const adjustSelected = async (
    activity: Activity,
    kind: 'move' | 'resize-start' | 'resize-end',
    deltaMin: number,
  ): Promise<void> => {
    const { startMin, endMin } = activityToMinutes(
      activity,
      viewDayMs,
      timeZone,
    )
    let nextStart = startMin
    let nextEnd = endMin
    if (kind === 'move') {
      const duration = endMin - startMin
      nextStart = Math.min(Math.max(startMin + deltaMin, 0), MINUTES_PER_DAY)
      nextEnd = nextStart + duration
    } else if (kind === 'resize-start') {
      nextStart = Math.min(
        Math.max(startMin + deltaMin, 0),
        endMin - MIN_DURATION_MINUTES,
      )
    } else {
      nextEnd = Math.max(
        Math.min(endMin + deltaMin, startMin + MINUTES_PER_DAY),
        startMin + MIN_DURATION_MINUTES,
      )
    }
    if (nextStart === startMin && nextEnd === endMin) return
    const before = { ...activity }
    const { startMs, endMs } = minutesToEpoch(
      viewDayMs,
      nextStart,
      nextEnd,
      timeZone,
    )
    const next = await updateActivity(activity.id, { startMs, endMs })
    if (next) {
      setActivities((prev) => prev.map((a) => (a.id === next.id ? next : a)))
      pushUndo({
        label: before.title,
        undo: async () => {
          await updateActivity(before.id, {
            startMs: before.startMs,
            endMs: before.endMs,
            title: before.title,
            description: before.description,
            colorId: before.colorId,
          })
        },
      })
    }
  }

  const onBlockKeyDown = (e: React.KeyboardEvent, activity: Activity): void => {
    const step = e.shiftKey ? KEYBOARD_STEP_LARGE_MINUTES : KEYBOARD_STEP_MINUTES
    if (e.key === 'Enter') {
      e.preventDefault()
      openEditDialog(activity)
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      setSelectedId(activity.id)
      void (async () => {
        await deleteActivity(activity.id)
        setActivities((prev) => prev.filter((a) => a.id !== activity.id))
        pushUndo({
          label: activity.title,
          undo: async () => {
            await restoreActivity(activity)
          },
        })
      })()
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      const delta = e.key === 'ArrowUp' ? -step : step
      if (e.altKey) void adjustSelected(activity, 'resize-start', delta)
      else if (e.ctrlKey || e.metaKey)
        void adjustSelected(activity, 'resize-end', delta)
      else void adjustSelected(activity, 'move', delta)
    }
  }

  // ---- rendering helpers --------------------------------------------------
  const pct = (minutes: number): number =>
    ((minutes - range.startMin) / (range.endMin - range.startMin)) * 100

  const hours: number[] = []
  for (let h = Math.ceil(range.startMin / 60); h * 60 < range.endMin; h++)
    hours.push(h)

  const dragGhost = (): {
    topPct: number
    heightPct: number
    label: string
  } | null => {
    if (!drag) return null
    if (drag.kind === 'create') {
      if (Math.abs(drag.currentMin - drag.startMin) < DRAG_SNAP_MINUTES) {
        return {
          topPct: pct(drag.startMin),
          heightPct: Math.max(
            pct(
              Math.min(
                drag.startMin + CLICK_CREATE_DEFAULT_MINUTES,
                MINUTES_PER_DAY,
              ),
            ) - pct(drag.startMin),
            MIN_GHOST_HEIGHT_PCT,
          ),
          label: `${formatMinutes(drag.startMin, locale)} – ${formatMinutes(Math.min(drag.startMin + CLICK_CREATE_DEFAULT_MINUTES, MINUTES_PER_DAY), locale)}`,
        }
      }
      const span = normalizeCreateDrag(drag.startMin, drag.currentMin)
      const top = Math.min(span.startMin, span.endMin)
      const bottom = Math.min(
        Math.max(span.endMin, span.startMin + MIN_DURATION_MINUTES),
        MINUTES_PER_DAY,
      )
      return {
        topPct: pct(top),
        heightPct: Math.max(pct(bottom) - pct(top), MIN_GHOST_HEIGHT_PCT),
        label: `${formatMinutes(span.startMin, locale)} – ${formatMinutes(span.endMin, locale)}`,
      }
    }
    if (drag.kind === 'move') {
      const duration = drag.origEndMin - drag.origStartMin
      const start = Math.min(
        Math.max(drag.origStartMin + drag.deltaMin, 0),
        MINUTES_PER_DAY,
      )
      return {
        topPct: pct(start),
        heightPct: Math.max(
          pct(Math.min(start + duration, MINUTES_PER_DAY)) - pct(start),
          MIN_GHOST_HEIGHT_PCT,
        ),
        label: `${formatMinutes(start, locale)} – ${formatMinutes(start + duration, locale)}`,
      }
    }
    return {
      topPct: pct(drag.startMin),
      heightPct: Math.max(
        pct(Math.min(drag.endMin, MINUTES_PER_DAY)) - pct(drag.startMin),
        MIN_GHOST_HEIGHT_PCT,
      ),
      label: `${formatMinutes(drag.startMin, locale)} – ${formatMinutes(drag.endMin, locale)}`,
    }
  }
  const ghost = dragGhost()
  const nowVisible = nowMin >= range.startMin && nowMin <= range.endMin

  return (
    <section
      data-testid="timeline-view"
      aria-label={t('timeline.label', 'Daily timeline')}
      className={`flex h-full min-h-0 flex-col ${className ?? ''}`}
    >
      {/* Toolbar: date, range/zoom controls, undo */}
      <div className="flex flex-wrap items-center gap-2 px-1 pb-2">
        <h2 className="me-2 text-base font-semibold text-neutral-900 dark:text-neutral-100">
          {formatDay(viewDayMs, timeZone, locale)}
        </h2>
        <div
          className="flex gap-1"
          role="group"
          aria-label={t('range.label', 'Time range')}
        >
          {(
            [
              ['full', t('range.full', 'All day')],
              ['morning', t('range.morning', 'Morning')],
              ['afternoon', t('range.afternoon', 'Afternoon')],
              ['around-now', t('range.aroundNow', 'Current time')],
            ] as [RangeKey, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={rangeKey === key}
              onClick={() => setRangeKey(key)}
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                rangeKey === key
                  ? 'bg-blue-600 text-white'
                  : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void undo()}
          disabled={undoStack.length === 0}
          aria-label={t('undo.label', 'Undo')}
          title={t('undo.label', 'Undo')}
          className="ms-auto flex items-center gap-1 rounded-lg border border-neutral-300 px-3 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-600 dark:text-neutral-200 dark:hover:bg-neutral-800"
        >
          <Undo2 size={14} aria-hidden />
          {t('undo.label', 'Undo')} (Ctrl+Z)
        </button>
      </div>

      {completedNotice.length > 0 ? (
        <div
          role="status"
          className="mb-2 flex items-center justify-between gap-2 rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-900 dark:bg-blue-950 dark:text-blue-100"
        >
          <span>
            {t('completed.notice', 'Completed: {{titles}}', {
              titles: completedNotice.join(', '),
            })}
          </span>
          <button
            type="button"
            aria-label={t('completed.dismiss', 'Dismiss')}
            onClick={() => setCompletedNotice([])}
            className="rounded p-1 hover:bg-blue-100 dark:hover:bg-blue-900"
          >
            <X size={16} aria-hidden />
          </button>
        </div>
      ) : null}

      {/* Grid: hour labels + interactive strip */}
      <div className="relative flex min-h-0 flex-1">
        <div className="relative w-12 shrink-0 sm:w-14" aria-hidden="true">
          {hours.map((h) => (
            <span
              key={h}
              className="absolute -translate-y-1/2 text-[11px] text-neutral-500 dark:text-neutral-400"
              style={{ top: `${pct(h * 60)}%` }}
            >
              {formatMinutes(h * 60, locale)}
            </span>
          ))}
        </div>

        <div
          ref={gridRef}
          data-testid="timeline-grid"
          role="region"
          aria-label={t(
            'timeline.gridLabel',
            'Timeline grid. Drag on empty space to create an activity.',
          )}
          onPointerDown={onGridPointerDown}
          onPointerMove={onGridPointerMove}
          onPointerUp={onGridPointerUp}
          onPointerCancel={onGridPointerUp}
          className="relative min-h-0 flex-1 touch-none select-none overflow-hidden rounded-lg border border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-900"
        >
          {/* Hour rows */}
          {hours.map((h) => (
            <div
              key={h}
              aria-hidden="true"
              className={`absolute inset-x-0 border-t ${
                h === currentHour
                  ? 'border-blue-300 bg-blue-50/60 dark:border-blue-800 dark:bg-blue-950/40'
                  : 'border-neutral-100 dark:border-neutral-800'
              }`}
              style={{
                top: `${pct(h * 60)}%`,
                height: `${pct(h * 60 + 60) - pct(h * 60)}%`,
              }}
            />
          ))}

          {/* Elapsed overlay: 00:00 → now, UNDER the blocks */}
          {nowVisible ? (
            <div
              data-testid="elapsed-overlay"
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 bg-blue-500/10 dark:bg-blue-400/10"
              style={{ height: `${pct(nowMin)}%` }}
            />
          ) : null}

          {/* Activity blocks */}
          {activities.map((activity) => {
            const p = placedById.get(activity.id)
            if (!p) return null
            const { startMin, endMin } = activityToMinutes(
              activity,
              viewDayMs,
              timeZone,
            )
            const spansMidnight = endMin > MINUTES_PER_DAY
            const colors = getPaletteColor(activity.colorId, dark)
            const isSelected = selectedId === activity.id
            const isDragging =
              drag !== null && drag.kind !== 'create' && drag.id === activity.id
            // Adaptive label: at this grid height (~0.4px per minute) even a
            // 60-minute block is shorter than the stacked title + time +
            // description rows, and `overflow-hidden` used to clip the text
            // to nothing (a 30-minute block showed ~5px of its title).
            // Short blocks therefore get one compact line (title + time);
            // tall blocks keep the stacked layout. The block deliberately
            // has NO overflow-hidden: a short block's label is allowed to
            // spill below the coloured box (calendar-style) instead of
            // being clipped invisible — the box keeps its true time span.
            const durationMin = endMin - startMin
            const compact = durationMin < COMPACT_LABEL_MAX_MINUTES
            return (
              <div
                key={activity.id}
                data-activity-block
                data-testid={`activity-block-${activity.id}`}
                role="button"
                tabIndex={0}
                aria-label={`${activity.title}, ${formatMinutes(startMin, locale)} – ${formatMinutes(endMin, locale)}${spansMidnight ? `, ${t('block.continues', 'continues past midnight')}` : ''}`}
                title={`${activity.title} — ${t('block.keyboardHint', 'Enter to edit, arrows to move, Delete to remove')}`}
                onPointerDown={(e) => onBlockPointerDown(e, activity, null)}
                onKeyDown={(e) => onBlockKeyDown(e, activity)}
                onFocus={() => setSelectedId(activity.id)}
                className={`absolute rounded-md border text-start ${
                  compact ? 'px-1.5 py-0' : 'px-2 py-1'
                } ${
                  isSelected
                    ? 'z-20 ring-2 ring-blue-600 dark:ring-blue-400'
                    : 'z-10'
                } ${isDragging ? 'opacity-60' : ''}`}
                style={{
                  top: `${pct(p.visualStartMin)}%`,
                  height: `calc(${pct(p.visualEndMin) - pct(p.visualStartMin)}% - 2px)`,
                  left: `calc(${p.leftPct}% + 1px)`,
                  width: `calc(${p.widthPct}% - 2px)`,
                  backgroundColor: colors.background,
                  borderColor: colors.border,
                  color: colors.text,
                }}
              >
                {/* Resize handles (8px hit zones) */}
                <div
                  data-resize="top"
                  role="separator"
                  aria-label={t('block.resizeTop', 'Resize start')}
                  onPointerDown={(e) => onBlockPointerDown(e, activity, 'top')}
                  className="absolute inset-x-0 top-0 h-2 cursor-ns-resize touch-none"
                />
                <div
                  data-resize="bottom"
                  role="separator"
                  aria-label={t('block.resizeBottom', 'Resize end')}
                  onPointerDown={(e) =>
                    onBlockPointerDown(e, activity, 'bottom')
                  }
                  className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize touch-none"
                />
                {compact ? (
                  <div className="flex items-center gap-1 text-xs leading-4">
                    <span className="min-w-0 flex-1 truncate font-semibold">
                      {activity.title}
                    </span>
                    <span aria-hidden="true" className="shrink-0 opacity-60">
                      ·
                    </span>
                    <span className="shrink-0 opacity-80">
                      {formatMinutes(startMin, locale)} –{' '}
                      {formatMinutes(endMin, locale)}
                      {spansMidnight
                        ? ` ${t('block.continuesShort', '↳ next day')}`
                        : ''}
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="pointer-events-none truncate text-xs font-semibold sm:text-sm">
                      {activity.title}
                    </div>
                    <div className="pointer-events-none truncate text-[11px] opacity-80">
                      {formatMinutes(startMin, locale)} –{' '}
                      {formatMinutes(endMin, locale)}
                      {spansMidnight
                        ? ` ${t('block.continuesShort', '↳ next day')}`
                        : ''}
                    </div>
                    {activity.description ? (
                      <div className="pointer-events-none hidden truncate text-[11px] opacity-70 sm:block">
                        {activity.description}
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            )
          })}

          {/* Drag ghost */}
          {ghost ? (
            <div
              data-testid="drag-ghost"
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 z-30 rounded-md border-2 border-dashed border-blue-500 bg-blue-500/15"
              style={{ top: `${ghost.topPct}%`, height: `${ghost.heightPct}%` }}
            >
              <span className="absolute start-1 top-1 rounded bg-blue-600 px-1.5 py-0.5 text-[11px] text-white">
                {ghost.label}
              </span>
            </div>
          ) : null}

          {/* Now-line: ABOVE all layers (the line only — its time chip
              lives in the hour-label gutter below, so it never paints over
              an activity block's text). */}
          {nowVisible ? (
            <div
              data-testid="now-line"
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 z-40"
              style={{ top: `${pct(nowMin)}%` }}
            >
              <div className="h-0.5 w-full bg-red-600" />
            </div>
          ) : null}
        </div>

        {/* Now-line time chip: in the hour-label gutter, aligned with the
            line via the same percentage. The gutter is the only strip no
            activity text ever occupies; inside the grid the chip used to
            cover the title of whichever activity spans "now". */}
        {nowVisible ? (
          <span
            data-testid="now-line-label"
            aria-hidden="true"
            className="pointer-events-none absolute start-0 z-40 flex w-12 -translate-y-1/2 justify-center sm:w-14"
            style={{ top: `${pct(nowMin)}%` }}
          >
            <span className="rounded bg-red-600 px-1 py-0.5 text-[11px] font-medium whitespace-nowrap text-white">
              {formatClock(nowMs, timeZone, locale)}
            </span>
          </span>
        ) : null}
      </div>

      <p className="pt-2 text-center text-xs text-neutral-500 dark:text-neutral-400">
        {t(
          'timeline.hint',
          'Drag on empty space to create an activity. Drag a block to move it, drag its edges to resize.',
        )}
      </p>

      {dialog ? (
        <ActivityDialog
          open
          mode={dialog.mode}
          initial={dialog.initial}
          onSave={(data) => void handleDialogSave(data)}
          onClose={() => setDialog(null)}
          onDelete={
            dialog.mode === 'edit' ? () => void handleDialogDelete() : undefined
          }
        />
      ) : null}
    </section>
  )
}

export default TimelineView
