import { TZDate } from '@date-fns/tz'
import { audioEngine } from '../../features/audio/audioEngine'
import {
  DEFAULT_TIME_ZONE,
  MINUTES_PER_DAY,
  MS_PER_MINUTE,
  MS_PER_SECOND,
} from './timeConstants'

/** Re-exported so existing import sites keep working. */
export { DEFAULT_TIME_ZONE }

/**
 * Centralized time engine (doc 03 §5, doc 02 NFR-P2).
 *
 * Single source of truth for "now" and for all wall-clock math. Every pure
 * function takes an explicit instant and IANA zone so tests can freeze time.
 * NEVER use getHours() on a local Date for zone math — all zone math goes
 * through TZDate / Intl.DateTimeFormat with an explicit timeZone.
 */

export function getNowMs(): number {
  return Date.now()
}

/** Minutes since midnight (00:00) of the day containing `epochMs`, in `timeZone`. */
export function minutesOfDay(epochMs: number, timeZone: string = DEFAULT_TIME_ZONE): number {
  const d = new TZDate(epochMs, timeZone)
  return d.getHours() * 60 + d.getMinutes()
}

/**
 * Epoch ms for `minutes` after midnight of the day containing `dateMs`
 * (defaults to today), in `timeZone`. `minutes` may exceed 1440 — the value
 * rolls into the next day (used for activities spanning midnight).
 *
 * Built from zone date parts via the TZDate constructor (not setHours /
 * setDate arithmetic) so Egypt DST days stay correct: 2026-04-24 has no
 * 00:00 (clocks jump 00:00 → 01:00), and that day's "midnight" resolves to
 * its first real instant, 01:00.
 */
export function epochMsForToday(
  minutes: number,
  timeZone: string = DEFAULT_TIME_ZONE,
  dateMs: number = Date.now(),
): number {
  const ref = new TZDate(dateMs, timeZone)
  return new TZDate(
    ref.getFullYear(),
    ref.getMonth(),
    ref.getDate(),
    0,
    minutes,
    0,
    0,
    timeZone,
  ).getTime()
}

/** Midnight (00:00) starting the day containing `epochMs`, in `timeZone`. */
export function dayStartMs(epochMs: number, timeZone: string = DEFAULT_TIME_ZONE): number {
  return epochMsForToday(0, timeZone, epochMs)
}

/** { startMs, endMs } of the day containing `epochMs`, in `timeZone`. */
export function dayBounds(
  epochMs: number,
  timeZone: string = DEFAULT_TIME_ZONE,
): { startMs: number; endMs: number } {
  const ref = new TZDate(epochMs, timeZone)
  const startMs = new TZDate(
    ref.getFullYear(),
    ref.getMonth(),
    ref.getDate(),
    0,
    0,
    0,
    0,
    timeZone,
  ).getTime()
  // Next midnight from date parts (not +24h / setDate): a DST day is 23h.
  const endMs = new TZDate(
    ref.getFullYear(),
    ref.getMonth(),
    ref.getDate() + 1,
    0,
    0,
    0,
    0,
    timeZone,
  ).getTime()
  return { startMs, endMs }
}

/** "HH:MM" wall-clock rendering of `epochMs` in `timeZone` / `locale`. */
export function formatClock(
  epochMs: number,
  timeZone: string = DEFAULT_TIME_ZONE,
  locale: string = 'en',
): string {
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).format(new Date(epochMs))
}

/** "HH:MM" rendering of a minutes-of-day value. */
export function formatMinutes(minutes: number, locale: string = 'en'): string {
  const m = ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY
  const h = Math.floor(m / 60)
  const min = m % 60
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(2000, 0, 1, h, min)))
}

/** Long date rendering, e.g. "Saturday, 6 December 2026". */
export function formatDay(
  epochMs: number,
  timeZone: string = DEFAULT_TIME_ZONE,
  locale: string = 'en',
): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone,
  }).format(new Date(epochMs))
}

/** True when both instants fall in the same UTC minute bucket. */
export function isSameMinute(a: number, b: number): boolean {
  return Math.floor(a / MS_PER_MINUTE) === Math.floor(b / MS_PER_MINUTE)
}

/** True when both instants fall on the same calendar day in `timeZone`. */
export function isSameDay(a: number, b: number, timeZone: string = DEFAULT_TIME_ZONE): boolean {
  return dayStartMs(a, timeZone) === dayStartMs(b, timeZone)
}

/** UTC minute bucket of an instant (used for fired-event dedup ids). */
export function minuteBucket(epochMs: number): number {
  return Math.floor(epochMs / MS_PER_MINUTE)
}

// ---------------------------------------------------------------------------
// timeBus — the single tick source (doc 03 §5).
// Ticks every 1s and immediately on visibilitychange / focus / online, so
// consumers recompute from Date.now() instead of counting ticks (sleep/wake
// and clock changes are handled by re-reading the real clock).
// ---------------------------------------------------------------------------

export type TimeListener = (nowMs: number) => void

class TimeBus {
  private listeners = new Set<TimeListener>()
  private intervalId: ReturnType<typeof setInterval> | null = null
  private boundEmit = (): void => {
    this.emit()
  }

  subscribe(listener: TimeListener): () => void {
    this.listeners.add(listener)
    if (this.listeners.size === 1) this.start()
    // Immediate value so subscribers never wait for the first tick.
    listener(Date.now())
    return () => {
      this.listeners.delete(listener)
      if (this.listeners.size === 0) this.stop()
    }
  }

  private start(): void {
    if (this.intervalId !== null) return
    this.intervalId = setInterval(() => this.emit(), MS_PER_SECOND)
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.boundEmit)
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', this.boundEmit)
      window.addEventListener('online', this.boundEmit)
    }
  }

  private stop(): void {
    if (this.intervalId !== null) {
      clearInterval(this.intervalId)
      this.intervalId = null
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.boundEmit)
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', this.boundEmit)
      window.removeEventListener('online', this.boundEmit)
    }
  }

  private emit(): void {
    const now = Date.now()
    for (const listener of [...this.listeners]) listener(now)
  }
}

/** Singleton tick bus. */
export const timeBus = new TimeBus()

// ---------------------------------------------------------------------------
// Activity-completion sound (doc 02 FR-A10).
// The audio engine owns playback: audioEngine.play('activity') never throws
// and reports what actually happened ('played' / 'synthesized' / 'locked' /
// 'muted' / 'disabled' / 'failed'). A custom player can be registered (e.g.
// by tests) to override it; otherwise the engine is used directly.
// ---------------------------------------------------------------------------

export type ActivitySoundPlayer = (category: 'activity') => void | Promise<void>

let activitySoundPlayer: ActivitySoundPlayer | null = null

export function registerActivitySoundPlayer(player: ActivitySoundPlayer | null): void {
  activitySoundPlayer = player
}

export function getActivitySoundPlayer(): ActivitySoundPlayer | null {
  return activitySoundPlayer
}

export async function playActivitySound(): Promise<void> {
  try {
    if (activitySoundPlayer) await activitySoundPlayer('activity')
    else await audioEngine.play('activity')
  } catch {
    // A failed playback must never crash the timeline (doc 02 §5).
  }
}
