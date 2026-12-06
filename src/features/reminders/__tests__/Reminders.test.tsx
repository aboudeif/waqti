import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import Reminders from '../Reminders';
import type { Reminder } from '../../../lib/db/db';

const store = vi.hoisted(() => ({
  reminders: [] as Reminder[],
  fired: new Set<string>(),
  idCounter: 0,
}));

vi.mock('../../../lib/db/db', () => ({
  db: {
    reminders: {
      toArray: vi.fn(async () => [...store.reminders]),
      put: vi.fn(async (row: Reminder) => {
        store.reminders = [
          ...store.reminders.filter((r) => r.id !== row.id),
          { ...row },
        ];
      }),
      delete: vi.fn(async (id: string) => {
        store.reminders = store.reminders.filter((r) => r.id !== id);
      }),
    },
  },
  getSettings: vi.fn(async () => ({ timeZone: 'Africa/Cairo' })),
  hasFired: vi.fn(async (id: string) => store.fired.has(id)),
  markFired: vi.fn(async (_k: string, e: string, ms: number) => {
    const id = `${_k}:${e}:${Math.floor(ms / 60_000)}`;
    store.fired.add(id);
    return id;
  }),
  firedEventId: (k: string, e: string, ms: number) =>
    `${k}:${e}:${Math.floor(ms / 60_000)}`,
  newId: () => `id-${++store.idCounter}`,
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
    ns: ['reminders'],
    defaultNS: 'reminders',
    resources: { en: { reminders: {} } },
  });
});

describe('Reminders', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  beforeEach(() => {
    vi.useFakeTimers();
    // 10:00 in Cairo (UTC+02:00 in December) = 08:00 UTC.
    vi.setSystemTime(new Date('2026-12-06T10:00:00+02:00'));
    store.reminders = [];
    store.fired.clear();
    store.idCounter = 0;
    audioPlay.mockClear();
  });

  async function renderReminders() {
    render(<Reminders />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
  }

  it('renders empty state and the "+" creation control', async () => {
    await renderReminders();
    expect(screen.getByText('No reminders yet')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Add reminder' }),
    ).toBeInTheDocument();
  });

  it('creates a reminder from the form; the chip shows time + label', async () => {
    await renderReminders();
    fireEvent.click(screen.getByRole('button', { name: 'Add reminder' }));
    fireEvent.change(screen.getByLabelText('Time'), {
      target: { value: '10:30' },
    });
    fireEvent.change(screen.getByPlaceholderText('e.g. Drink water'), {
      target: { value: 'Drink water' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await act(async () => {});
    const chip = screen.getByTestId('reminder-chip-id-1');
    expect(chip).toHaveTextContent('10:30');
    expect(chip).toHaveTextContent('Drink water');
    expect(chip).toHaveAttribute('data-status', 'upcoming');
    expect(store.reminders).toHaveLength(1);
    expect(store.reminders[0].timeMs).toBe(Date.UTC(2026, 11, 6, 8, 30));
  });

  it('fires a due reminder once: sound, flash, then triggered state', async () => {
    store.reminders = [
      {
        id: 'r-due',
        timeMs: Date.UTC(2026, 11, 6, 8, 0), // 10:00 Cairo, due now
        title: 'Stand up',
        soundId: 'reminder',
        enabled: true,
      },
    ];
    await renderReminders();
    const chip = screen.getByTestId('reminder-chip-r-due');
    expect(chip).toHaveAttribute('data-status', 'flashing');
    expect(audioPlay).toHaveBeenCalledTimes(1);
    expect(audioPlay).toHaveBeenCalledWith('reminder');
    expect(store.reminders[0].triggeredAt).toBe(Date.now());

    // 61 s later the flash stops but the triggered state stays.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(61_000);
    });
    expect(chip).toHaveAttribute('data-status', 'triggered');
    expect(chip).toHaveTextContent('done');
    // Dedup: no second sound even though the tick keeps running.
    expect(audioPlay).toHaveBeenCalledTimes(1);
  });

  it('dismiss stops the flash and keeps the triggered state', async () => {
    store.reminders = [
      {
        id: 'r-due',
        timeMs: Date.UTC(2026, 11, 6, 8, 0),
        title: 'Stand up',
        soundId: 'reminder',
        enabled: true,
      },
    ];
    await renderReminders();
    const chip = screen.getByTestId('reminder-chip-r-due');
    expect(chip).toHaveAttribute('data-status', 'flashing');
    fireEvent.click(
      screen.getByRole('button', { name: 'Dismiss notification' }),
    );
    await act(async () => {});
    expect(chip).toHaveAttribute('data-status', 'triggered');
    expect(store.reminders[0].dismissedAt).toBe(Date.now());
  });

  it('never replays a reminder that was due on a previous day', async () => {
    store.reminders = [
      {
        id: 'r-old',
        timeMs: Date.UTC(2026, 11, 5, 8, 0), // yesterday 10:00 Cairo
        title: 'Yesterday',
        soundId: 'reminder',
        enabled: true,
      },
    ];
    await renderReminders();
    const chip = screen.getByTestId('reminder-chip-r-old');
    expect(chip).toHaveAttribute('data-status', 'upcoming');
    expect(audioPlay).not.toHaveBeenCalled();
    expect(store.reminders[0].triggeredAt).toBeUndefined();
  });

  it('does not fire a disabled reminder', async () => {
    store.reminders = [
      {
        id: 'r-off',
        timeMs: Date.UTC(2026, 11, 6, 8, 0),
        title: 'Off',
        soundId: 'reminder',
        enabled: false,
      },
    ];
    await renderReminders();
    expect(
      screen.getByTestId('reminder-chip-r-off'),
    ).toHaveAttribute('data-status', 'disabled');
    expect(audioPlay).not.toHaveBeenCalled();
  });

  it('edits and deletes a reminder', async () => {
    store.reminders = [
      {
        id: 'r1',
        timeMs: Date.UTC(2026, 11, 6, 9, 0), // 11:00 Cairo
        title: 'Old title',
        soundId: 'reminder',
        enabled: true,
      },
    ];
    await renderReminders();
    fireEvent.click(screen.getByRole('button', { name: 'Edit Old title' }));
    fireEvent.change(screen.getByPlaceholderText('e.g. Drink water'), {
      target: { value: 'New title' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await act(async () => {});
    expect(screen.getByTestId('reminder-chip-r1')).toHaveTextContent(
      'New title',
    );
    expect(store.reminders[0].title).toBe('New title');

    fireEvent.click(screen.getByRole('button', { name: 'Delete New title' }));
    await act(async () => {});
    expect(screen.queryByTestId('reminder-chip-r1')).not.toBeInTheDocument();
    expect(store.reminders).toHaveLength(0);
  });
});
