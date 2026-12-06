import type { PomodoroState } from '../../lib/db/db';

/**
 * Pure Pomodoro state machine (doc 02 FR-B2/B6, doc 03 §5/ADR-8).
 *
 * Timestamp-based: every countdown derives from `endAtMs` and `Date.now()`;
 * nothing counts down by decrementing a counter. All functions are pure
 * (explicit `now`) so Vitest can freeze time with `vi.setSystemTime`.
 */

export type PomodoroEventType = 'workComplete' | 'breakComplete';

export interface PomodoroTransition {
  type: PomodoroEventType;
  /** The instant the phase ended (used for the dedup fired-event id). */
  endedAtMs: number;
}

export interface AdvanceResult {
  state: PomodoroState;
  transitions: PomodoroTransition[];
}

/** Duration of the state's current phase, in ms. */
export function phaseDurationMs(state: PomodoroState): number {
  const minutes = state.phase === 'work' ? state.workMinutes : state.breakMinutes;
  return Math.max(1, minutes) * 60_000;
}

/** Milliseconds left in the current phase, computed from timestamps. */
export function remainingMs(state: PomodoroState, now: number): number {
  if (state.endAtMs !== null) return Math.max(0, state.endAtMs - now);
  return Math.max(0, state.remainingMs);
}

export function isRunning(state: PomodoroState): boolean {
  return state.endAtMs !== null;
}

/** Elapsed fraction of the current phase, 0..1 (drives the circle arc). */
export function progressFraction(state: PomodoroState, now: number): number {
  const total = phaseDurationMs(state);
  const remaining = remainingMs(state, now);
  return Math.min(1, Math.max(0, (total - remaining) / total));
}

function startPhase(
  state: PomodoroState,
  phase: PomodoroState['phase'],
  now: number,
): PomodoroState {
  const duration = phase === 'work' ? state.workMinutes * 60_000 : state.breakMinutes * 60_000;
  return { ...state, phase, endAtMs: now + duration, remainingMs: duration };
}

/** Start (or restart) a work session from now. */
export function startWork(state: PomodoroState, now: number): PomodoroState {
  return startPhase(state, 'work', now);
}

/** Start a break session from now. */
export function startBreak(state: PomodoroState, now: number): PomodoroState {
  return startPhase(state, 'break', now);
}

/** Pause: snapshot the remaining time, clear the end timestamp. */
export function pauseTimer(state: PomodoroState, now: number): PomodoroState {
  if (state.endAtMs === null) return state;
  return { ...state, endAtMs: null, remainingMs: remainingMs(state, now) };
}

/** Resume: recompute the end timestamp from the paused snapshot. */
export function resumeTimer(state: PomodoroState, now: number): PomodoroState {
  if (state.endAtMs !== null) return state;
  return { ...state, endAtMs: now + Math.max(0, state.remainingMs) };
}

/** Reset to an idle work phase (keeps durations, settings, session count). */
export function resetTimer(state: PomodoroState): PomodoroState {
  return {
    ...state,
    phase: 'work',
    endAtMs: null,
    remainingMs: state.workMinutes * 60_000,
  };
}

/**
 * Advance the timer to `now`, walking through every phase boundary that has
 * passed (e.g. after a refresh or sleep). With autoTransition the next phase
 * starts from the previous phase's end instant, so the schedule never
 * drifts; without it the timer stops idle at the start of the next phase.
 * Iterations are capped as a safety net against pathological stored state.
 */
export function advanceTimer(state: PomodoroState, now: number): AdvanceResult {
  let current = state;
  const transitions: PomodoroTransition[] = [];
  for (let i = 0; i < 10_000; i++) {
    if (current.endAtMs === null || now < current.endAtMs) break;
    const endedAtMs = current.endAtMs;
    if (current.phase === 'work') {
      transitions.push({ type: 'workComplete', endedAtMs });
      current = {
        ...current,
        phase: 'break',
        completedWorkSessions: current.completedWorkSessions + 1,
      };
    } else {
      transitions.push({ type: 'breakComplete', endedAtMs });
      current = { ...current, phase: 'work' };
    }
    const nextDuration =
      (current.phase === 'work' ? current.workMinutes : current.breakMinutes) *
      60_000;
    if (current.autoTransition) {
      current = { ...current, endAtMs: endedAtMs + nextDuration, remainingMs: nextDuration };
    } else {
      current = { ...current, endAtMs: null, remainingMs: nextDuration };
      break;
    }
  }
  return { state: current, transitions };
}

/** "MM:SS" countdown text; clamps at zero, never negative. */
export function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
