import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Bell,
  BellOff,
  BellRing,
  Check,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import {
  db,
  getSettings,
  hasFired,
  markFired,
  newId,
  type Reminder,
} from '../../lib/db/db'
import { audioEngine } from '../audio/audioEngine'
import { categoryForSoundId, REMINDER_SOUND_OPTIONS } from '../audio/sounds'
import { showToast } from '../notifications/toastStore'
import { DEFAULT_TIME_ZONE } from '../../lib/time/timeService'
import { MS_PER_HOUR, MS_PER_SECOND } from '../../lib/time/timeConstants'
import {
  formatReminderTime,
  hasTriggered,
  isDueNow,
  isFlashing,
  reminderFiredId,
  wallTimeToEpochMs,
} from './reminderLogic'

interface FormState {
  time: string // HH:MM
  title: string
  description: string
  soundId: string
  enabled: boolean
}

function emptyForm(now: number, timeZone: string): FormState {
  return {
    // A new reminder defaults to one hour from now.
    time: formatReminderTime(now + MS_PER_HOUR, timeZone),
    title: '',
    description: '',
    soundId: 'reminder',
    enabled: true,
  }
}

/**
 * Reminders (doc 02 FR-C1..C4). Default export; no props required.
 * Includes the "+" creation control and the reminder chips list shown next
 * to the Pomodoro timer. Due reminders fire once (persisted fired-event
 * log), flash for the notification period, keep a "triggered" state, and
 * can be dismissed. Overdue reminders fire once on load only if they are
 * from the same calendar day — never a whole day of old reminders.
 */
export default function Reminders() {
  const { t } = useTranslation('reminders')
  const [reminders, setReminders] = useState<Reminder[]>([])
  const [timeZone, setTimeZone] = useState(DEFAULT_TIME_ZONE)
  const [now, setNow] = useState(() => Date.now())
  const [loaded, setLoaded] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<FormState>(() =>
    emptyForm(Date.now(), DEFAULT_TIME_ZONE),
  )
  const remindersRef = useRef<Reminder[]>([])
  const timeZoneRef = useRef(DEFAULT_TIME_ZONE)
  const processingRef = useRef(false)

  const persist = useCallback(async (next: Reminder[]) => {
    remindersRef.current = next
    setReminders(next)
  }, [])

  const saveReminder = useCallback(
    async (row: Reminder) => {
      try {
        await db.reminders.put(row)
      } catch {
        // Persistence failure must not lose the in-memory reminder.
      }
      await persist(
        [...remindersRef.current.filter((r) => r.id !== row.id), row].sort(
          (a, b) => a.timeMs - b.timeMs,
        ),
      )
    },
    [persist],
  )

  /** Fire every reminder that is due now and has not fired yet. */
  const checkDue = useCallback(
    async (atNow: number) => {
      if (processingRef.current) return
      processingRef.current = true
      try {
        for (const r of remindersRef.current) {
          if (!isDueNow(r, atNow, timeZoneRef.current)) continue
          try {
            const id = reminderFiredId(r)
            if (await hasFired(id)) continue
            await markFired('reminder', r.id, r.timeMs)
            // Toast alongside the sound; the fired-event log above (and
            // the toast store's seen-id set) guarantee one toast per due
            // reminder, never a replay.
            showToast({ id, kind: 'reminder', title: r.title ?? '' })
            const updated: Reminder = { ...r, triggeredAt: atNow }
            await saveReminder(updated)
            const result = await audioEngine.play(categoryForSoundId(r.soundId))
            if (result === 'failed' || result === 'locked') {
              console.warn(`Reminder sound ${result} for ${r.id}`)
            }
          } catch (err) {
            // One bad reminder (or a storage failure) must not abort the
            // rest of the due check or crash the app.
            console.warn(`Reminder firing failed for ${r.id}:`, err)
          }
        }
      } finally {
        processingRef.current = false
      }
    },
    [saveReminder],
  )

  // Boot: load reminders + timezone; fire overdue (same-day) reminders once.
  useEffect(() => {
    let cancelled = false
    audioEngine.installUnlockListeners()
    void audioEngine.syncSettings()
    ;(async () => {
      try {
        const [rows, s] = await Promise.all([
          db.reminders.toArray(),
          getSettings(),
        ])
        if (cancelled) return
        const tz = s?.timeZone ?? DEFAULT_TIME_ZONE
        timeZoneRef.current = tz
        setTimeZone(tz)
        const sorted = [...rows].sort((a, b) => a.timeMs - b.timeMs)
        remindersRef.current = sorted
        setReminders(sorted)
        setLoaded(true)
        await checkDue(Date.now())
      } catch {
        if (!cancelled) setLoaded(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [checkDue])

  // 1 s tick + recompute on visibility/focus (sleep/wake, clock changes).
  // The tick also refreshes `now` so flashing expires visually.
  useEffect(() => {
    const tick = () => {
      const atNow = Date.now()
      setNow(atNow)
      void checkDue(atNow)
    }
    tick()
    const id = setInterval(tick, MS_PER_SECOND)
    document.addEventListener('visibilitychange', tick)
    window.addEventListener('focus', tick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
      window.removeEventListener('focus', tick)
    }
  }, [checkDue])

  const openCreate = () => {
    setEditingId(null)
    setForm(emptyForm(Date.now(), timeZoneRef.current))
    setFormOpen(true)
  }

  const openEdit = (r: Reminder) => {
    setEditingId(r.id)
    setForm({
      time: formatReminderTime(r.timeMs, timeZoneRef.current),
      title: r.title ?? '',
      description: r.description ?? '',
      soundId: r.soundId,
      enabled: r.enabled,
    })
    setFormOpen(true)
  }

  const handleSave = () => {
    if (!form.time) return
    const atNow = Date.now()
    const timeMs = wallTimeToEpochMs(form.time, atNow, timeZoneRef.current)
    const existing =
      editingId !== null
        ? remindersRef.current.find((r) => r.id === editingId)
        : undefined
    const timeChanged = existing !== undefined && existing.timeMs !== timeMs
    const row: Reminder = {
      id: existing?.id ?? newId(),
      timeMs,
      title: form.title.trim() || undefined,
      description: form.description.trim() || undefined,
      soundId: form.soundId,
      enabled: form.enabled,
      // A re-scheduled reminder starts fresh (no stale triggered state).
      triggeredAt: timeChanged ? undefined : existing?.triggeredAt,
      dismissedAt: timeChanged ? undefined : existing?.dismissedAt,
    }
    void saveReminder(row)
    setFormOpen(false)
    setEditingId(null)
  }

  const handleDelete = (id: string) => {
    void (async () => {
      try {
        await db.reminders.delete(id)
      } catch {
        // Keep going; the in-memory list is the visible state.
      }
      await persist(remindersRef.current.filter((r) => r.id !== id))
    })()
  }

  const handleDismiss = (r: Reminder) => {
    void saveReminder({ ...r, dismissedAt: now })
  }

  const handleToggleEnabled = (r: Reminder) => {
    void saveReminder({ ...r, enabled: !r.enabled })
  }

  const sorted = [...reminders].sort((a, b) => a.timeMs - b.timeMs)

  return (
    <div
      className="flex min-w-0 flex-col gap-1.5"
      data-testid="reminders"
      aria-label={t('title', { defaultValue: 'Reminders' })}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={openCreate}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-neutral-300 bg-white/60 text-neutral-700 backdrop-blur transition hover:bg-white hover:text-neutral-900 dark:border-neutral-600 dark:bg-neutral-800/60 dark:text-neutral-200 dark:hover:bg-neutral-700"
          aria-label={t('addReminder', { defaultValue: 'Add reminder' })}
          title={t('addReminder', { defaultValue: 'Add reminder' })}
        >
          <Plus className="h-4 w-4" aria-hidden />
        </button>

        {loaded &&
          sorted.map((r) => {
            const flashing = isFlashing(r, now)
            const triggered = hasTriggered(r)
            const label = r.title ?? t('reminder', { defaultValue: 'Reminder' })
            return (
              <span
                key={r.id}
                data-testid={`reminder-chip-${r.id}`}
                data-status={
                  flashing
                    ? 'flashing'
                    : triggered
                      ? 'triggered'
                      : r.enabled
                        ? 'upcoming'
                        : 'disabled'
                }
                className={`group/chip flex max-w-[220px] items-center gap-1.5 rounded-full border px-2 py-1 text-xs transition ${
                  flashing
                    ? 'animate-pulse border-orange-400 bg-orange-100 text-orange-900 dark:border-orange-500 dark:bg-orange-950 dark:text-orange-100'
                    : triggered
                      ? 'border-neutral-300 bg-neutral-100 text-neutral-600 dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-300'
                      : r.enabled
                        ? 'border-neutral-300 bg-white/70 text-neutral-800 backdrop-blur dark:border-neutral-600 dark:bg-neutral-800/70 dark:text-neutral-100'
                        : 'border-neutral-200 bg-white/40 text-neutral-500 dark:border-neutral-700 dark:bg-neutral-800/40 dark:text-neutral-400'
                }`}
              >
                {flashing ? (
                  <BellRing className="h-3.5 w-3.5 shrink-0" aria-hidden />
                ) : triggered ? (
                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />
                ) : r.enabled ? (
                  <Bell className="h-3.5 w-3.5 shrink-0" aria-hidden />
                ) : (
                  <BellOff className="h-3.5 w-3.5 shrink-0" aria-hidden />
                )}
                <span className="font-semibold tabular-nums">
                  {formatReminderTime(r.timeMs, timeZone)}
                </span>
                <span className="truncate">{label}</span>
                {triggered && !flashing && (
                  <span className="shrink-0 text-[10px] uppercase tracking-wide opacity-70">
                    {t('triggered', { defaultValue: 'done' })}
                  </span>
                )}
                <span className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover/chip:opacity-100 group-focus-within/chip:opacity-100">
                  {flashing && (
                    <button
                      type="button"
                      onClick={() => handleDismiss(r)}
                      className="rounded-full p-0.5 hover:bg-white/70 dark:hover:bg-neutral-700"
                      aria-label={t('dismiss', {
                        defaultValue: 'Dismiss notification',
                      })}
                      title={t('dismiss', {
                        defaultValue: 'Dismiss notification',
                      })}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEdit(r)}
                    className="rounded-full p-0.5 hover:bg-white/70 dark:hover:bg-neutral-700"
                    aria-label={`${t('edit', { defaultValue: 'Edit' })} ${label}`}
                    title={t('edit', { defaultValue: 'Edit' })}
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(r.id)}
                    className="rounded-full p-0.5 hover:bg-white/70 hover:text-red-600 dark:hover:bg-neutral-700 dark:hover:text-red-400"
                    aria-label={`${t('delete', { defaultValue: 'Delete' })} ${label}`}
                    title={t('delete', { defaultValue: 'Delete' })}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </span>
                <button
                  type="button"
                  onClick={() => handleToggleEnabled(r)}
                  className="sr-only"
                  aria-label={`${r.enabled ? t('disable') : t('enable')} ${label}`}
                >
                  {r.enabled ? t('disable') : t('enable')}
                </button>
              </span>
            )
          })}

        {loaded && sorted.length === 0 && !formOpen && (
          <span className="text-xs text-neutral-500 dark:text-neutral-400">
            {t('empty', { defaultValue: 'No reminders yet' })}
          </span>
        )}
      </div>

      {formOpen && (
        <div
          role="dialog"
          aria-label={
            editingId
              ? t('editTitle', { defaultValue: 'Edit reminder' })
              : t('createTitle', { defaultValue: 'New reminder' })
          }
          className="w-72 rounded-xl border border-neutral-200 bg-white/90 p-3 shadow-lg backdrop-blur-md dark:border-neutral-700 dark:bg-neutral-900/90"
        >
          <h3 className="mb-2 text-sm font-semibold text-neutral-900 dark:text-neutral-100">
            {editingId
              ? t('editTitle', { defaultValue: 'Edit reminder' })
              : t('createTitle', { defaultValue: 'New reminder' })}
          </h3>
          <div className="space-y-2">
            <label className="block text-xs text-neutral-700 dark:text-neutral-300">
              {t('time', { defaultValue: 'Time' })}
              <input
                type="time"
                value={form.time}
                onChange={(e) => setForm({ ...form, time: e.target.value })}
                className="mt-0.5 w-full rounded-md border border-neutral-300 bg-white px-2 py-1 text-sm dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-100"
                aria-label={t('time', { defaultValue: 'Time' })}
              />
            </label>
            <label className="block text-xs text-neutral-700 dark:text-neutral-300">
              {t('titleLabel', { defaultValue: 'Title (optional)' })}
              <input
                type="text"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder={t('titlePlaceholder', {
                  defaultValue: 'e.g. Drink water',
                })}
                className="mt-0.5 w-full rounded-md border border-neutral-300 bg-white px-2 py-1 text-sm dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-100"
              />
            </label>
            <label className="block text-xs text-neutral-700 dark:text-neutral-300">
              {t('description', { defaultValue: 'Description (optional)' })}
              <input
                type="text"
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
                className="mt-0.5 w-full rounded-md border border-neutral-300 bg-white px-2 py-1 text-sm dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-100"
              />
            </label>
            <label className="block text-xs text-neutral-700 dark:text-neutral-300">
              {t('sound', { defaultValue: 'Sound' })}
              <select
                value={form.soundId}
                onChange={(e) => setForm({ ...form, soundId: e.target.value })}
                className="mt-0.5 w-full rounded-md border border-neutral-300 bg-white px-2 py-1 text-sm dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-100"
                aria-label={t('sound', { defaultValue: 'Sound' })}
              >
                {REMINDER_SOUND_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {t(opt.labelKey, { defaultValue: opt.labelEn })}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(e) =>
                  setForm({ ...form, enabled: e.target.checked })
                }
                className="h-4 w-4 accent-orange-500"
              />
              {t('enabled', { defaultValue: 'Enabled' })}
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false)
                  setEditingId(null)
                }}
                className="rounded-md px-3 py-1.5 text-xs text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
              >
                {t('cancel', { defaultValue: 'Cancel' })}
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="rounded-md bg-orange-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-orange-600"
              >
                {t('save', { defaultValue: 'Save' })}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
