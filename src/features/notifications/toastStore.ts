/**
 * Notification toast store (issue 5).
 *
 * Framework-free singleton: the firing sites call `showToast()` exactly
 * where the notification fires (activity completions, Pomodoro transitions,
 * reminders, prayer), and `<NotificationToasts />` subscribes and renders.
 *
 * DEDUP: a toast is keyed by the same deterministic fired-event id the
 * persisted log uses (`${kind}:${entityId}:${minuteBucket}`). `showToast`
 * is a no-op for an id it has already seen — even after the toast was
 * dismissed — so one fired event can never produce two toasts, and a
 * replayed firing (refresh / sleep / wake) never re-shows it.
 *
 * AUTO-DISMISS: timestamp-based (doc 03 ADR-8). Each toast stores
 * `firedAtMs` and `dismissAtMs = firedAtMs + TOAST_DURATION_MS`; the
 * component schedules its timeout from those timestamps, never from a
 * counter, so sleep/throttling cannot drift it.
 */

import { MS_PER_SECOND } from '../../lib/time/timeConstants'

export const TOAST_DURATION_MS = 15 * MS_PER_SECOND

export type ToastKind =
  'activity' | 'pomodoroWork' | 'pomodoroBreak' | 'reminder' | 'prayer'

export interface NotificationToast {
  /** Deterministic fired-event id — the dedup key. */
  id: string
  kind: ToastKind
  /** Entity label: activity/reminder title, or the prayer id for prayer. */
  title: string
  /** Instant the notification fired (shown from). */
  firedAtMs: number
  /** Instant the toast auto-dismisses (`firedAtMs + TOAST_DURATION_MS`). */
  dismissAtMs: number
}

export interface ShowToastInput {
  id: string
  kind: ToastKind
  title?: string
  /** Defaults to `Date.now()` — the moment the user sees the toast. */
  firedAtMs?: number
}

type Listener = () => void

const listeners = new Set<Listener>()
let toasts: NotificationToast[] = []
/** Ids ever shown (kept after dismissal so a replayed firing stays silent). */
const seenIds = new Set<string>()

export function getToasts(): NotificationToast[] {
  return toasts
}

export function subscribeToasts(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function emit(): void {
  for (const listener of [...listeners]) listener()
}

/**
 * Show a toast for a fired notification. Returns the toast, or `null` when
 * a toast for this id was already shown (dedup — see the module doc).
 */
export function showToast(input: ShowToastInput): NotificationToast | null {
  if (seenIds.has(input.id)) return null
  seenIds.add(input.id)
  const firedAtMs = input.firedAtMs ?? Date.now()
  const toast: NotificationToast = {
    id: input.id,
    kind: input.kind,
    title: input.title ?? '',
    firedAtMs,
    dismissAtMs: firedAtMs + TOAST_DURATION_MS,
  }
  toasts = [...toasts, toast]
  emit()
  return toast
}

/** Dismiss (hide) a visible toast. The id stays seen, so it never returns. */
export function dismissToast(id: string): void {
  if (!toasts.some((t) => t.id === id)) return
  toasts = toasts.filter((t) => t.id !== id)
  emit()
}

/** Test-only reset: clears visible toasts and the seen-id set. */
export function resetToastStore(): void {
  toasts = []
  seenIds.clear()
  emit()
}
