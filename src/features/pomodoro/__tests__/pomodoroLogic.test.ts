import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PomodoroState } from '../../../lib/db/db';
import {
  advanceTimer,
  formatCountdown,
  isRunning,
  pauseTimer,
  progressFraction,
  remainingMs,
  resetTimer,
  resumeTimer,
  startBreak,
  startWork,
} from '../pomodoroLogic';

const BASE: PomodoroState = {
  id: 'singleton',
  phase: 'work',
  endAtMs: null,
  remainingMs: 25 * 60_000,
  workMinutes: 25,
  breakMinutes: 5,
  autoTransition: true,
  completedWorkSessions: 0,
};

describe('pomodoroLogic', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-06T10:00:00+02:00'));
  });

  it('startWork sets a timestamp-based end 25 minutes out', () => {
    const now = Date.now();
    const s = startWork(BASE, now);
    expect(s.phase).toBe('work');
    expect(s.endAtMs).toBe(now + 25 * 60_000);
    expect(isRunning(s)).toBe(true);
    expect(remainingMs(s, now + 60_000)).toBe(24 * 60_000);
  });

  it('pause stores the remaining snapshot; resume recomputes endAtMs', () => {
    const now = Date.now();
    const running = startWork(BASE, now);
    const paused = pauseTimer(running, now + 10 * 60_000);
    expect(paused.endAtMs).toBeNull();
    expect(paused.remainingMs).toBe(15 * 60_000);
    expect(isRunning(paused)).toBe(false);
    // 5 minutes pass while paused: the snapshot does not shrink.
    const resumed = resumeTimer(paused, now + 15 * 60_000);
    expect(resumed.endAtMs).toBe(now + 15 * 60_000 + 15 * 60_000);
    expect(remainingMs(resumed, now + 15 * 60_000)).toBe(15 * 60_000);
  });

  it('pause/resume are no-ops when already paused/running', () => {
    const now = Date.now();
    expect(pauseTimer(BASE, now)).toBe(BASE);
    const running = startWork(BASE, now);
    expect(resumeTimer(running, now)).toBe(running);
  });

  it('advanceTimer cycles work -> break -> work with autoTransition', () => {
    const now = Date.now();
    const running = startWork(BASE, now);
    // At the work end instant: one transition, break starts from that instant.
    const r1 = advanceTimer(running, now + 25 * 60_000);
    expect(r1.transitions).toEqual([
      { type: 'workComplete', endedAtMs: now + 25 * 60_000 },
    ]);
    expect(r1.state.phase).toBe('break');
    expect(r1.state.completedWorkSessions).toBe(1);
    expect(r1.state.endAtMs).toBe(now + 30 * 60_000);
    // At the break end: back to work.
    const r2 = advanceTimer(r1.state, now + 30 * 60_000);
    expect(r2.transitions).toEqual([
      { type: 'breakComplete', endedAtMs: now + 30 * 60_000 },
    ]);
    expect(r2.state.phase).toBe('work');
    expect(r2.state.endAtMs).toBe(now + 55 * 60_000);
  });

  it('without autoTransition the timer stops idle at the next phase', () => {
    const now = Date.now();
    const manual = { ...BASE, autoTransition: false };
    const running = startWork(manual, now);
    const r = advanceTimer(running, now + 25 * 60_000);
    expect(r.transitions).toHaveLength(1);
    expect(r.state.phase).toBe('break');
    expect(r.state.endAtMs).toBeNull();
    expect(r.state.remainingMs).toBe(5 * 60_000);
    expect(r.state.completedWorkSessions).toBe(1);
  });

  it('refresh recovery: walks through every missed cycle and never drifts', () => {
    const now = Date.now();
    const running = startWork(BASE, now);
    // App closed for 3h05m: cycles W(0-25) B(25-30) W(30-55) B(55-60)
    // W(60-85) B(85-90) W(90-115) B(115-120) W(120-145) B(145-150)
    // W(150-175) B(175-180) W(180-205): now=185 -> 20 min left in W7.
    const later = now + 185 * 60_000;
    const r = advanceTimer(running, later);
    expect(r.transitions).toHaveLength(12);
    expect(r.state.phase).toBe('work');
    expect(r.state.completedWorkSessions).toBe(6);
    expect(r.state.endAtMs).toBe(now + 205 * 60_000);
    expect(remainingMs(r.state, later)).toBe(20 * 60_000);
  });

  it('break duration 10 is honored', () => {
    const now = Date.now();
    const s = { ...BASE, breakMinutes: 10 as const };
    const r = advanceTimer(startWork(s, now), now + 25 * 60_000);
    expect(r.state.phase).toBe('break');
    expect(r.state.endAtMs).toBe(now + 35 * 60_000);
    expect(remainingMs(r.state, now + 25 * 60_000)).toBe(10 * 60_000);
  });

  it('startBreak and resetTimer behave', () => {
    const now = Date.now();
    const b = startBreak(BASE, now);
    expect(b.phase).toBe('break');
    expect(b.endAtMs).toBe(now + 5 * 60_000);
    const reset = resetTimer(b);
    expect(reset.phase).toBe('work');
    expect(reset.endAtMs).toBeNull();
    expect(reset.remainingMs).toBe(25 * 60_000);
    expect(reset.completedWorkSessions).toBe(b.completedWorkSessions);
  });

  it('formatCountdown renders MM:SS and clamps at zero', () => {
    expect(formatCountdown(25 * 60_000)).toBe('25:00');
    expect(formatCountdown(61_000)).toBe('01:01');
    expect(formatCountdown(999)).toBe('00:00');
    expect(formatCountdown(-5000)).toBe('00:00');
    expect(formatCountdown(90_000)).toBe('01:30');
  });

  it('progressFraction goes 0 -> 1 across a phase', () => {
    const now = Date.now();
    const s = startWork(BASE, now);
    expect(progressFraction(s, now)).toBe(0);
    expect(progressFraction(s, now + 12.5 * 60_000)).toBeCloseTo(0.5);
    expect(progressFraction(s, now + 25 * 60_000)).toBe(1);
    expect(progressFraction(s, now + 60 * 60_000)).toBe(1);
  });

  it('remainingMs never goes negative after the end instant passes', () => {
    const now = Date.now();
    const s = startWork(BASE, now);
    expect(remainingMs(s, now + 99 * 60_000)).toBe(0);
  });
});
