import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PomodoroState } from '../../../lib/db/db';
import PomodoroTimer from '../PomodoroTimer';

// --- In-memory fake of lib/db/db (no IndexedDB in jsdom) -----------------
const store = vi.hoisted(() => ({
  pomodoro: {
    id: 'singleton',
    phase: 'work',
    endAtMs: null,
    remainingMs: 25 * 60_000,
    workMinutes: 25,
    breakMinutes: 5,
    autoTransition: true,
    completedWorkSessions: 0,
  } as PomodoroState,
  settings: {
    id: 'singleton',
    theme: 'light',
    language: 'en',
    timeZone: 'Africa/Cairo',
    cityId: 'alexandria',
    prayerMethod: 'egyptian',
    volumes: {
      activity: 0.8,
      pomodoroWork: 0.8,
      pomodoroBreak: 0.8,
      reminder: 0.8,
      prayer: 0.8,
    },
    muted: false,
    soundsEnabled: true,
  },
  fired: new Set<string>(),
}));

vi.mock('../../../lib/db/db', () => ({
  DEFAULT_POMODORO: {
    id: 'singleton',
    phase: 'work',
    endAtMs: null,
    remainingMs: 25 * 60_000,
    workMinutes: 25,
    breakMinutes: 5,
    autoTransition: true,
    completedWorkSessions: 0,
  },
  DEFAULT_SETTINGS: {},
  db: {
    pomodoro: {
      get: vi.fn(async () => ({ ...store.pomodoro })),
      put: vi.fn(async (row: unknown) => {
        store.pomodoro = { ...(row as typeof store.pomodoro) };
      }),
    },
  },
  ensureDefaults: vi.fn(async () => {}),
  getSettings: vi.fn(async () => ({ ...store.settings })),
  saveSettings: vi.fn(async (patch: Record<string, unknown>) => {
    store.settings = {
      ...store.settings,
      ...patch,
      volumes: { ...store.settings.volumes, ...((patch.volumes as object) ?? {}) },
    };
    return { ...store.settings };
  }),
  hasFired: vi.fn(async (id: string) => store.fired.has(id)),
  markFired: vi.fn(async (_k: string, e: string, ms: number) => {
    const id = `${_k}:${e}:${Math.floor(ms / 60_000)}`;
    store.fired.add(id);
    return id;
  }),
  firedEventId: (k: string, e: string, ms: number) =>
    `${k}:${e}:${Math.floor(ms / 60_000)}`,
}));

const audioPlay = vi.hoisted(() => vi.fn(async () => 'played' as const));
vi.mock('../../audio/audioEngine', () => ({
  audioEngine: {
    isUnlocked: () => true,
    installUnlockListeners: vi.fn(),
    syncSettings: vi.fn(async () => {}),
    tryUnlock: vi.fn(async () => true),
    play: audioPlay,
  },
}));

beforeAll(async () => {
  await i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: 'en',
    ns: ['pomodoro'],
    defaultNS: 'pomodoro',
    resources: { en: { pomodoro: {} } },
  });
});

describe('PomodoroTimer', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-06T10:00:00+02:00'));
    store.pomodoro = {
      id: 'singleton',
      phase: 'work',
      endAtMs: null,
      remainingMs: 25 * 60_000,
      workMinutes: 25,
      breakMinutes: 5,
      autoTransition: true,
      completedWorkSessions: 0,
    };
    store.fired.clear();
    audioPlay.mockClear();
  });

  async function renderTimer() {
    render(<PomodoroTimer />);
    await act(async () => {});
    return screen.getByTestId('pomodoro-timer');
  }

  it('renders the idle work timer at 25:00', async () => {
    const timer = await renderTimer();
    expect(timer).toHaveTextContent('25:00');
    expect(timer).toHaveTextContent('Work');
    expect(timer).toHaveAttribute('data-phase', 'work');
    expect(timer).toHaveAttribute('data-running', 'false');
    expect(
      screen.getByRole('button', { name: 'Start' }),
    ).toBeInTheDocument();
  });

  it('play starts the countdown; pause freezes it; resume continues', async () => {
    const timer = await renderTimer();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(timer).toHaveAttribute('data-running', 'true');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(timer).toHaveTextContent('24:00');

    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(timer).toHaveAttribute('data-running', 'false');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(timer).toHaveTextContent('24:00');

    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(timer).toHaveTextContent('23:30');
  });

  it('auto-transitions work -> break at the end instant and plays the break sound', async () => {
    const timer = await renderTimer();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(25 * 60_000);
    });
    expect(timer).toHaveAttribute('data-phase', 'break');
    expect(timer).toHaveTextContent('05:00');
    expect(timer).toHaveTextContent('1 done');
    expect(audioPlay).toHaveBeenCalledWith('pomodoroWorkComplete');
    // Dedup: advancing further does not replay the transition sound.
    const calls = audioPlay.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(audioPlay.mock.calls.length).toBe(calls);
  });

  it('recovers a session that ended while the app was closed', async () => {
    const now = Date.now();
    // Work phase ended 3 minutes ago; auto-transition should already have
    // started the break (ends 2 minutes from now).
    store.pomodoro = {
      ...store.pomodoro,
      endAtMs: now - 3 * 60_000,
      remainingMs: 0,
    };
    const timer = await renderTimer();
    expect(timer).toHaveAttribute('data-phase', 'break');
    expect(timer).toHaveTextContent('02:00');
    expect(store.pomodoro.completedWorkSessions).toBe(1);
  });

  it('settings panel changes the break duration to 10 minutes', async () => {
    await renderTimer();
    fireEvent.click(
      screen.getByRole('button', { name: 'Timer settings' }),
    );
    expect(
      screen.getByRole('dialog', { name: 'Pomodoro settings' }),
    ).toBeInTheDocument();
    const radios = screen.getAllByRole('radio');
    fireEvent.click(radios[1]); // 10 min
    expect(store.pomodoro.breakMinutes).toBe(10);
  });

  it('skip moves to the next phase immediately', async () => {
    const timer = await renderTimer();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Skip to next session' }),
    );
    await act(async () => {});
    expect(timer).toHaveAttribute('data-phase', 'break');
    expect(timer).toHaveTextContent('05:00');
  });
});
