import {
  DEFAULT_SETTINGS,
  DEFAULT_VOLUMES,
  getSettings,
  saveSettings,
  type Settings,
  type Volumes,
} from '../../lib/db/db'
import { getCity } from '../prayer/cities'
import { getMethod } from '../prayer/methods'

/**
 * Settings persistence (doc 03 §3, NFR-P1).
 *
 * Dexie is the source of truth after boot; a small localStorage mirror
 * (`waqti:settings`) keeps settings available when IndexedDB is
 * unavailable (e.g. private mode / quota) and lets the theme/language
 * apply before Dexie loads. Every failure degrades to defaults — the app
 * never crashes on bad or missing stored data.
 */

const MIRROR_KEY = 'waqti:settings'

function dbAvailable(): boolean {
  return typeof indexedDB !== 'undefined'
}

function readMirror(): Partial<Settings> | null {
  try {
    const raw = window.localStorage.getItem(MIRROR_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as unknown
    if (typeof parsed !== 'object' || parsed === null) return null
    return parsed as Partial<Settings>
  } catch {
    return null
  }
}

function writeMirror(settings: Settings): void {
  try {
    window.localStorage.setItem(MIRROR_KEY, JSON.stringify(settings))
  } catch {
    // Storage full/unavailable — Dexie (or memory) still holds the values.
  }
}

/**
 * Complete a partial volumes object: every key ends up a finite number in
 * [0, 1]. Missing keys, non-numbers, NaN/Infinity and out-of-range values
 * fall back to the default (0.8) / are clamped. A stored settings row
 * whose `volumes` is missing a key (older build, partial write, future
 * key added without a migration) must never reach a slider as `undefined`
 * — an undefined volume renders as "NaN%" and Base UI reports NaN back
 * for it, which then gets persisted.
 */
export function normalizeVolumes(
  partial: Partial<Volumes> | null | undefined,
): Volumes {
  const volumes: Volumes = { ...DEFAULT_VOLUMES }
  if (!partial || typeof partial !== 'object') return volumes
  ;(Object.keys(volumes) as (keyof Volumes)[]).forEach((key) => {
    const value = partial[key]
    if (typeof value === 'number' && Number.isFinite(value)) {
      volumes[key] = Math.min(1, Math.max(0, value))
    }
  })
  return volumes
}

/** Validate a stored/partial settings object; unknown values fall back to defaults. */
export function mergeSettings(
  partial: Partial<Settings> | null | undefined,
): Settings {
  const base: Settings = {
    ...DEFAULT_SETTINGS,
    volumes: { ...DEFAULT_SETTINGS.volumes },
  }
  if (!partial || typeof partial !== 'object') return base
  const next: Settings = { ...base }
  if (
    partial.theme === 'light' ||
    partial.theme === 'dark' ||
    partial.theme === 'system'
  ) {
    next.theme = partial.theme
  }
  if (partial.language === 'en' || partial.language === 'ar') {
    next.language = partial.language
  }
  if (typeof partial.timeZone === 'string' && partial.timeZone.length > 0) {
    try {
      new Intl.DateTimeFormat('en', { timeZone: partial.timeZone })
      next.timeZone = partial.timeZone
    } catch {
      // Invalid IANA zone — keep the default.
    }
  }
  if (typeof partial.cityId === 'string' && getCity(partial.cityId)) {
    next.cityId = partial.cityId
  }
  if (
    typeof partial.prayerMethod === 'string' &&
    getMethod(partial.prayerMethod)
  ) {
    next.prayerMethod = partial.prayerMethod
  }
  if (typeof partial.muted === 'boolean') next.muted = partial.muted
  if (typeof partial.soundsEnabled === 'boolean')
    next.soundsEnabled = partial.soundsEnabled
  if (partial.volumes && typeof partial.volumes === 'object') {
    next.volumes = normalizeVolumes(partial.volumes)
  }
  return next
}

export async function loadSettings(): Promise<Settings> {
  const mirror = readMirror()
  if (dbAvailable()) {
    try {
      const stored = await getSettings()
      const merged = mergeSettings(stored)
      writeMirror(merged)
      return merged
    } catch {
      return mergeSettings(mirror)
    }
  }
  return mergeSettings(mirror)
}

export type SettingsPatch = Omit<Partial<Omit<Settings, 'id'>>, 'volumes'> & {
  volumes?: Partial<Volumes>
}

export async function persistSettings(patch: SettingsPatch): Promise<Settings> {
  const current = await loadSettings()
  const next: Settings = {
    ...current,
    ...patch,
    // Normalize so a patch can never write a missing/non-finite volume
    // (e.g. NaN from a slider interaction) back into storage.
    volumes: normalizeVolumes({ ...current.volumes, ...(patch.volumes ?? {}) }),
  }
  writeMirror(next)
  if (dbAvailable()) {
    try {
      await saveSettings({ ...patch, volumes: next.volumes })
    } catch {
      // Mirror already saved; Dexie will catch up on next successful write.
    }
  }
  return next
}
