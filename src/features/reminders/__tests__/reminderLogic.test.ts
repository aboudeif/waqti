import { describe, expect, it } from 'vitest';
import {
  formatReminderTime,
  hasTriggered,
  isDueNow,
  isFlashing,
  reminderFiredId,
  wallTimeToEpochMs,
  zoneOffsetMs,
  type ReminderLike,
} from '../reminderLogic';

const TZ = 'Africa/Cairo';

function reminder(over: Partial<ReminderLike> = {}): ReminderLike {
  return {
    id: 'r1',
    timeMs: Date.UTC(2026, 11, 6, 8, 0), // 10:00 in Cairo (+02:00, Dec)
    enabled: true,
    ...over,
  };
}

describe('reminderLogic', () => {
  it('zoneOffsetMs returns +02:00 for Cairo in December', () => {
    expect(zoneOffsetMs(Date.UTC(2026, 11, 6, 12, 0), TZ)).toBe(2 * 60 * 60 * 1000);
  });

  it('zoneOffsetMs returns +03:00 for Cairo in summer (DST)', () => {
    expect(zoneOffsetMs(Date.UTC(2026, 6, 6, 12, 0), TZ)).toBe(3 * 60 * 60 * 1000);
  });

  it('wallTimeToEpochMs converts a Cairo wall time to the right instant', () => {
    // 10:00 on 2026-12-06 in Cairo = 08:00 UTC.
    const now = Date.UTC(2026, 11, 6, 7, 0); // 09:00 Cairo
    expect(wallTimeToEpochMs('10:00', now, TZ)).toBe(Date.UTC(2026, 11, 6, 8, 0));
    // Summer: 10:00 Cairo = 07:00 UTC.
    const summer = Date.UTC(2026, 6, 6, 7, 0);
    expect(wallTimeToEpochMs('10:00', summer, TZ)).toBe(Date.UTC(2026, 6, 6, 7, 0));
  });

  it('formatReminderTime renders HH:MM in the zone', () => {
    expect(formatReminderTime(Date.UTC(2026, 11, 6, 8, 30), TZ)).toBe('10:30');
  });

  it('isDueNow fires when the instant passed on the same day', () => {
    const r = reminder();
    expect(isDueNow(r, Date.UTC(2026, 11, 6, 8, 0), TZ)).toBe(true);
    expect(isDueNow(r, Date.UTC(2026, 11, 6, 8, 30), TZ)).toBe(true);
    expect(isDueNow(r, Date.UTC(2026, 11, 6, 7, 59), TZ)).toBe(false);
  });

  it('isDueNow never fires a reminder from a previous day', () => {
    const r = reminder();
    // Due yesterday 10:00 Cairo; app opened today 09:00 Cairo.
    expect(isDueNow(r, Date.UTC(2026, 11, 7, 7, 0), TZ)).toBe(false);
    // Due today 10:00, app opened tomorrow: no replay.
    expect(isDueNow(r, Date.UTC(2026, 11, 7, 8, 0), TZ)).toBe(false);
  });

  it('isDueNow respects the enabled flag', () => {
    expect(isDueNow(reminder({ enabled: false }), Date.UTC(2026, 11, 6, 9, 0), TZ)).toBe(false);
  });

  it('reminderFiredId is deterministic per reminder + due minute', () => {
    const r = reminder();
    expect(reminderFiredId(r)).toBe(
      `reminder:r1:${Math.floor(Date.UTC(2026, 11, 6, 8, 0) / 60_000)}`,
    );
    expect(reminderFiredId(r)).toBe(reminderFiredId(r));
  });

  it('isFlashing is true only inside the notification period and until dismissed', () => {
    const triggered = reminder({ triggeredAt: 1_000_000 });
    expect(isFlashing(triggered, 1_000_000 + 30_000)).toBe(true);
    expect(isFlashing(triggered, 1_000_000 + 59_999)).toBe(true);
    expect(isFlashing(triggered, 1_000_000 + 60_000)).toBe(false);
    expect(isFlashing(triggered, 1_000_000 + 120_000)).toBe(false);
    const dismissed = reminder({
      triggeredAt: 1_000_000,
      dismissedAt: 1_000_000 + 5_000,
    });
    expect(isFlashing(dismissed, 1_000_000 + 10_000)).toBe(false);
    expect(isFlashing(reminder(), 2_000_000)).toBe(false);
  });

  it('hasTriggered stays true after the flash period ends and after dismiss', () => {
    const triggered = reminder({ triggeredAt: 1_000_000 });
    expect(hasTriggered(triggered)).toBe(true);
    expect(hasTriggered(reminder())).toBe(false);
    // Dismiss stops the flash (see isFlashing) but the triggered record stays.
    const dismissed = reminder({
      triggeredAt: 1_000_000,
      dismissedAt: 1_000_000 + 5_000,
    });
    expect(hasTriggered(dismissed)).toBe(true);
  });
});
