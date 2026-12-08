import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Settings as SettingsIcon } from 'lucide-react'
import { TimelineView } from './features/timeline/TimelineView'
import PomodoroTimer from './features/pomodoro/PomodoroTimer'
import Reminders from './features/reminders/Reminders'
import PrayerFooter from './features/prayer/PrayerFooter'
import SettingsDialog from './features/settings/SettingsDialog'
import NotificationToasts from './features/notifications/NotificationToasts'
import { getSettings } from './lib/db/db'
import { DEFAULT_TIME_ZONE, formatDay, getNowMs } from './lib/time/timeService'
import { MS_PER_SECOND } from './lib/time/timeConstants'
import { useNowMs } from './lib/time/useNow'

/**
 * Application shell (doc 02 FR-E1/E2): 100dvh grid — header / main / footer.
 * Main renders the TimelineView. Header holds the Pomodoro timer, reminders
 * and settings; footer holds the prayer times. Each slot keeps its stable
 * id/data-slot so tests and the coordinator can find it.
 */

/** The header date only needs 30 s accuracy (it shows a day, not a clock). */
const HEADER_DATE_REFRESH_MS = 30 * MS_PER_SECOND

export default function App() {
  const { t, i18n } = useTranslation('common')
  const nowMs = useNowMs(HEADER_DATE_REFRESH_MS)
  const [mountedAt] = useState(() => getNowMs())
  const [settingsOpen, setSettingsOpen] = useState(false)

  // Header date follows the configured timezone (doc 02 FR-E1): the same
  // mount-time resolution TimelineView uses — stored settings, falling
  // back to the Africa/Cairo default when storage is unavailable.
  const [timeZone, setTimeZone] = useState(DEFAULT_TIME_ZONE)

  useEffect(() => {
    let cancelled = false
    getSettings()
      .then((s) => {
        if (!cancelled && s.timeZone) setTimeZone(s.timeZone)
      })
      .catch(() => {
        // Storage unavailable — keep the Africa/Cairo default.
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const lang = i18n.language || 'en'
    document.documentElement.lang = lang
    // i18n.dir exists only after i18next init (main.tsx); fall back when
    // App is rendered standalone (e.g. in a unit test).
    document.documentElement.dir =
      typeof i18n.dir === 'function'
        ? i18n.dir(lang)
        : lang === 'ar'
          ? 'rtl'
          : 'ltr'
  }, [i18n.language, i18n])

  return (
    <div className="grid h-dvh grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      <header className="flex flex-wrap items-center gap-3 border-b border-neutral-200 px-4 py-2 dark:border-neutral-800">
        <div
          id="pomodoro-slot"
          data-slot="pomodoro"
          className="flex items-center gap-2"
        >
          <PomodoroTimer />
        </div>
        <div
          id="reminders-slot"
          data-slot="reminders"
          className="flex items-center gap-2"
        >
          <Reminders />
        </div>
        <h1 className="order-first w-full text-lg font-semibold sm:order-none sm:w-auto">
          {t('header.title', 'Waqti — Your Day, Under Control')}
        </h1>
        <div className="ms-auto flex items-center gap-3">
          <span className="text-sm text-neutral-500 dark:text-neutral-400">
            {formatDay(
              nowMs || mountedAt,
              timeZone,
              i18n.language || 'en',
            )}
          </span>
          <div id="settings-slot" data-slot="settings">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label={t('settings', 'Settings')}
              title={t('settings', 'Settings')}
              className="rounded-lg p-2 text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
            >
              <SettingsIcon size={20} aria-hidden />
            </button>
          </div>
        </div>
      </header>

      <main className="min-h-0 overflow-hidden px-2 py-2 sm:px-4">
        <TimelineView />
      </main>

      {/*
        Plain div, not <footer>: PrayerFooter renders the single
        contentinfo landmark itself — two nested <footer> elements
        violate axe landmark-contentinfo-is-top-level / duplicate rules.
      */}
      <div className="border-t border-neutral-200 px-4 py-2 text-sm text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
        <div id="prayer-footer-slot" data-slot="prayer-footer">
          <PrayerFooter />
        </div>
      </div>

      {/*
        Mounted lazily: SettingsDialog calls useTheme(), which requires the
        ThemeProvider that main.tsx supplies. Mounting only when opened keeps
        <App /> renderable standalone (e.g. App.test.tsx) while the dialog
        still mounts under the provider in the real app.
      */}
      {settingsOpen ? (
        <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
      ) : null}

      {/* Notification toasts: fixed overlay, mounted once at the app root. */}
      <NotificationToasts />
    </div>
  )
}
