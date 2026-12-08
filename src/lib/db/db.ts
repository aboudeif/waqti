import Dexie, { type Table } from 'dexie';
import { DEFAULT_CITY_ID } from '../../features/prayer/cities';
import { DEFAULT_METHOD_ID } from '../../features/prayer/methods';
import {
  DEFAULT_TIME_ZONE,
  MS_PER_HOUR,
  MS_PER_MINUTE,
} from '../time/timeConstants';

// Dexie schema v1 — see doc 03 §3. Times are UTC epoch ms. Wall-clock
// display is always derived per the configured IANA zone at render time;
// never store local wall-clock fields or hardcoded UTC offsets.

export interface Activity {
  id: string;
  title: string;
  description?: string;
  startMs: number;
  endMs: number; // absolute instant; may be past midnight of the start day
  colorId: string; // palette id; resolved to hex per theme at render
  createdAt: number;
  updatedAt: number;
}

export interface Reminder {
  id: string;
  timeMs: number; // next due instant
  title?: string;
  description?: string;
  soundId: string;
  enabled: boolean;
  triggeredAt?: number;
  dismissedAt?: number;
}

export type PomodoroPhase = 'work' | 'break';

export interface PomodoroState {
  id: 'singleton';
  phase: PomodoroPhase;
  endAtMs: number | null;
  remainingMs: number; // snapshot for pause
  workMinutes: number;
  breakMinutes: 5 | 10;
  autoTransition: boolean;
  completedWorkSessions: number;
}

export type FiredKind = 'activity' | 'pomodoro' | 'reminder' | 'prayer';

export interface FiredEvent {
  id: string; // deterministic: `${kind}:${entityId}:${minuteBucket}`
  kind: FiredKind;
  entityId: string;
  firedAtMs: number;
}

export interface Volumes {
  activity: number;
  pomodoroWork: number;
  pomodoroBreak: number;
  reminder: number;
  prayer: number;
}

export interface Settings {
  id: 'singleton';
  theme: 'light' | 'dark' | 'system';
  language: 'en' | 'ar';
  timeZone: string;
  cityId: string;
  prayerMethod: string;
  volumes: Volumes;
  muted: boolean;
  soundsEnabled: boolean;
}

/** Default per-category volume (0..1). The single value every volume default derives from. */
export const DEFAULT_VOLUME = 0.8;

export const DEFAULT_VOLUMES: Volumes = {
  activity: DEFAULT_VOLUME,
  pomodoroWork: DEFAULT_VOLUME,
  pomodoroBreak: DEFAULT_VOLUME,
  reminder: DEFAULT_VOLUME,
  prayer: DEFAULT_VOLUME,
};

export const DEFAULT_SETTINGS: Settings = {
  id: 'singleton',
  theme: 'light',
  language: 'en',
  // Defaults are the canonical constants, not re-typed literals — one
  // source of truth per default (Master Instructions §6.3).
  timeZone: DEFAULT_TIME_ZONE,
  cityId: DEFAULT_CITY_ID,
  prayerMethod: DEFAULT_METHOD_ID,
  volumes: { ...DEFAULT_VOLUMES },
  muted: false,
  soundsEnabled: true,
};

/** Default Pomodoro durations, minutes (doc 02 FR-B2). */
export const DEFAULT_WORK_MINUTES = 25;
export const DEFAULT_BREAK_MINUTES: 5 | 10 = 5;

export const DEFAULT_POMODORO: PomodoroState = {
  id: 'singleton',
  phase: 'work',
  endAtMs: null,
  remainingMs: DEFAULT_WORK_MINUTES * MS_PER_MINUTE,
  workMinutes: DEFAULT_WORK_MINUTES,
  breakMinutes: DEFAULT_BREAK_MINUTES,
  autoTransition: true,
  completedWorkSessions: 0,
};

export class WaqtiDb extends Dexie {
  activities!: Table<Activity, string>;
  reminders!: Table<Reminder, string>;
  pomodoro!: Table<PomodoroState, string>;
  firedEvents!: Table<FiredEvent, string>;
  settings!: Table<Settings, string>;
  quarantine!: Table<{ id: string; table: string; row: unknown }, string>;

  constructor() {
    super('waqti');
    this.version(1).stores({
      activities: 'id, startMs, endMs',
      reminders: 'id, timeMs',
      pomodoro: 'id',
      firedEvents: 'id, firedAtMs',
      settings: 'id',
      quarantine: 'id',
    });
  }
}

export const db = new WaqtiDb();

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `id-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`;
}

/** Seed the singleton rows on first boot; safe to call on every boot. */
export async function ensureDefaults(): Promise<void> {
  const [settings, pomo] = await Promise.all([
    db.settings.get('singleton'),
    db.pomodoro.get('singleton'),
  ]);
  if (!settings) await db.settings.put({ ...DEFAULT_SETTINGS });
  if (!pomo) await db.pomodoro.put({ ...DEFAULT_POMODORO });
}

export async function getSettings(): Promise<Settings> {
  const s = await db.settings.get('singleton');
  // Heal on read: an older/partial row (e.g. missing volume keys) is served
  // complete, so no consumer can ever see an undefined volume.
  if (s) return { ...DEFAULT_SETTINGS, ...s, volumes: healVolumes(s.volumes) };
  await db.settings.put({ ...DEFAULT_SETTINGS });
  return { ...DEFAULT_SETTINGS };
}

export async function saveSettings(patch: Partial<Omit<Settings, 'id'>>): Promise<Settings> {
  const current = await getSettings();
  const next: Settings = {
    ...current,
    ...patch,
    volumes: healVolumes({ ...current.volumes, ...(patch.volumes ?? {}) }),
  };
  await db.settings.put(next);
  return next;
}

/**
 * Heal a possibly partial volumes object: missing, non-numeric, non-finite,
 * or out-of-range keys fall back to the default (DEFAULT_VOLUME) / are clamped to [0, 1].
 * Pure function, unit-tested in src/lib/db/__tests__/db.test.ts.
 *
 * This is the SINGLE implementation of volume healing (Master Instructions
 * §6.2: no duplicated business logic). `settingsStore.normalizeVolumes`
 * and the audio engine's `normalizeVolumes` both delegate here.
 */
export function healVolumes(volumes: unknown): Volumes {
  const v = isRecord(volumes) ? volumes : {};
  const out: Volumes = { ...DEFAULT_VOLUMES };
  (Object.keys(DEFAULT_VOLUMES) as (keyof Volumes)[]).forEach((key) => {
    const value = v[key];
    out[key] =
      typeof value === 'number' && Number.isFinite(value)
        ? Math.min(1, Math.max(0, value))
        : DEFAULT_VOLUMES[key];
  });
  return out;
}

/** Deterministic dedup id: kind + entity + the UTC minute bucket. */
export function firedEventId(kind: FiredKind, entityId: string, instantMs: number): string {
  const bucket = Math.floor(instantMs / MS_PER_MINUTE);
  return `${kind}:${entityId}:${bucket}`;
}

export async function hasFired(id: string): Promise<boolean> {
  return (await db.firedEvents.get(id)) !== undefined;
}

export async function markFired(
  kind: FiredKind,
  entityId: string,
  instantMs: number,
): Promise<string> {
  const id = firedEventId(kind, entityId, instantMs);
  await db.firedEvents.put({
    id,
    kind,
    entityId,
    firedAtMs: Date.now(),
  });
  return id;
}

/** Fired-event entries older than this are pruned on boot. */
export const FIRED_EVENT_RETENTION_MS = 48 * MS_PER_HOUR;

/** Drop fired-event entries older than 48h; run on boot. */
export async function pruneFiredEvents(): Promise<void> {
  const cutoff = Date.now() - FIRED_EVENT_RETENTION_MS;
  await db.firedEvents.where('firedAtMs').below(cutoff).delete();
}

// ---- Validation (bad rows are quarantined, never crash the app) ----

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

export function isValidActivity(row: unknown): row is Activity {
  if (!isRecord(row)) return false;
  return (
    typeof row.id === 'string' &&
    typeof row.title === 'string' &&
    typeof row.startMs === 'number' &&
    typeof row.endMs === 'number' &&
    Number.isFinite(row.startMs) &&
    Number.isFinite(row.endMs) &&
    row.endMs > row.startMs &&
    typeof row.colorId === 'string'
  );
}

export function isValidReminder(row: unknown): row is Reminder {
  if (!isRecord(row)) return false;
  return (
    typeof row.id === 'string' &&
    typeof row.timeMs === 'number' &&
    Number.isFinite(row.timeMs) &&
    typeof row.soundId === 'string' &&
    typeof row.enabled === 'boolean'
  );
}

export async function quarantine(table: string, row: unknown): Promise<void> {
  await db.quarantine.put({
    id: `${table}:${Date.now()}:${Math.floor(Math.random() * 1e9)}`,
    table,
    row,
  });
}
