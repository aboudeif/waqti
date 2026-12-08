import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Settings } from '../../lib/db/db'
import { firedEventId, hasFired, markFired } from '../../lib/db/db'
import '../../lib/i18n/i18n'
import { useNowMs } from '../../lib/time/useNow'
import { MS_PER_SECOND } from '../../lib/time/timeConstants'
import { audioEngine } from '../../features/audio/audioEngine'
import { showToast } from '../notifications/toastStore'
import { getCityOrDefault } from './cities'
import {
  cityLocalDateKey,
  formatClockTime,
  formatDayDate,
  formatPrayerTime,
  getActivePrayer,
  getNextPrayer,
  getPrayerTimesCached,
  nextDateKey,
  PRAYER_IDS,
  type DayPrayerTimes,
  type PrayerId,
} from './prayerTimes'
import { loadSettings, mergeSettings } from '../settings/settingsStore'

export interface PrayerFooterProps {
  /** Override the city (defaults to the persisted setting, Alexandria). */
  cityId?: string
  /** Override the calculation method (defaults to the persisted setting, Egyptian). */
  methodId?: string
  /** Override the display time zone (defaults to the persisted setting, Africa/Cairo). */
  timeZone?: string
  /** Override persisted settings (useful for tests and for App-level control). */
  settings?: Partial<Settings>
  /** Fixed "now" in epoch ms (tests). When given, the live tick is disabled. */
  now?: number
  /** Called once when a prayer minute starts (sound seam — see below). */
  onPrayerTime?: (prayerId: PrayerId, timeMs: number) => void
  className?: string
}

/**
 * Footer prayer display (FR-D1..D7): live digital clock + the five daily
 * prayer times, computed by adhan-js, with the active prayer highlighted
 * for its minute only.
 *
 * AUDIO: when a prayer minute starts, the dedicated prayer sound plays via
 * the shared audio engine (audioEngine.play('prayer') — never throws; it
 * resolves 'locked'/'muted'/'disabled'/'failed' instead of claiming a
 * sound it did not play). The component also still (1) calls onPrayerTime
 * and (2) dispatches a `waqti:prayer-time` CustomEvent on window with
 * detail { prayerId, timeMs }, so other streams/tests can observe the
 * firing without depending on audio.
 *
 * TIME: the live clock reads the shared time bus (useNowMs, 1s tick +
 * visibility/focus/online recompute) instead of owning its own interval.
 *
 * Hijri date: DEFERRED by design (doc 03 §14) — not rendered here.
 */
export default function PrayerFooter({
  cityId,
  methodId,
  timeZone,
  settings: settingsProp,
  now: nowProp,
  onPrayerTime,
  className,
}: PrayerFooterProps) {
  const { t, i18n } = useTranslation(['prayer', 'common'])
  // Live mode reads the shared time bus (1s tick + visibility/focus/
  // online recompute); test mode (`now` prop) is fully controlled by the
  // caller and ignores the bus.
  const liveNowMs = useNowMs(MS_PER_SECOND)
  const nowMs = nowProp ?? liveNowMs
  const [loadedSettings, setLoadedSettings] = useState<Settings | null>(null)

  useEffect(() => {
    let alive = true
    // Apply persisted volumes/mute so the prayer sound honours settings
    // even if no other audio consumer has mounted yet.
    void audioEngine.syncSettings()
    loadSettings()
      .then((loaded) => {
        if (alive) setLoadedSettings(loaded)
      })
      .catch(() => {
        // Defaults apply; settings load failure never breaks the footer.
      })
    return () => {
      alive = false
    }
  }, [])

  const settings = useMemo(
    () =>
      mergeSettings({
        ...loadedSettings,
        ...settingsProp,
        ...(cityId ? { cityId } : {}),
        ...(methodId ? { prayerMethod: methodId } : {}),
        ...(timeZone ? { timeZone } : {}),
      }),
    [loadedSettings, settingsProp, cityId, methodId, timeZone],
  )

  const city = getCityOrDefault(settings.cityId)
  const zone = settings.timeZone
  const language = i18n.language

  // The city-local date key; the times memo recomputes only when it rolls.
  const dateKey = cityLocalDateKey(new Date(nowMs), city.timeZone)

  const times: DayPrayerTimes = useMemo(
    () => getPrayerTimesCached(city, settings.prayerMethod, dateKey),
    [city, settings.prayerMethod, dateKey],
  )

  const activePrayer = getActivePrayer(times, nowMs)
  const next = useMemo(() => {
    const today = getNextPrayer(times, nowMs)
    if (today) return today
    const tomorrow = getPrayerTimesCached(
      city,
      settings.prayerMethod,
      nextDateKey(times.dateKey),
    )
    return { id: 'fajr' as PrayerId, timeMs: tomorrow.fajr.getTime() }
  }, [times, nowMs, city, settings.prayerMethod])

  // Fire the prayer sound + notification seam exactly once per prayer minute.
  const firedRef = useRef<string | null>(null)
  useEffect(() => {
    if (!activePrayer) return
    const key = `${times.dateKey}:${activePrayer}`
    if (firedRef.current === key) return
    firedRef.current = key
    const timeMs = times[activePrayer].getTime()
    void audioEngine.play('prayer')
    window.dispatchEvent(
      new CustomEvent('waqti:prayer-time', {
        detail: { prayerId: activePrayer, timeMs },
      }),
    )
    onPrayerTime?.(activePrayer, timeMs)
    // Toast for the prayer, deduped through the persisted fired-event log
    // so a reopen inside the same prayer minute never replays it. The
    // check is async (Dexie) and must not delay the sound/callback above,
    // which existing callers observe synchronously. Storage failure falls
    // back to showing the toast once — `firedRef` above still prevents
    // duplicates within this session, and the toast store dedups by id.
    void (async () => {
      const id = firedEventId('prayer', activePrayer, timeMs)
      try {
        if (await hasFired(id)) return
        await markFired('prayer', activePrayer, timeMs)
      } catch {
        // Storage unavailable — fall through and show the toast once.
      }
      showToast({ id, kind: 'prayer', title: activePrayer })
    })()
  }, [activePrayer, times, onPrayerTime])

  const nowDate = new Date(nowMs)

  return (
    <footer
      data-testid="prayer-footer"
      role="contentinfo"
      aria-label={t('prayer:title')}
      className={
        className ??
        'flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 text-sm'
      }
    >
      <div className="flex items-center gap-2">
        <span className="font-semibold tabular-nums" data-testid="prayer-clock">
          {formatClockTime(nowDate, language, zone)}
        </span>
        <span className="text-[var(--muted)]">
          {formatDayDate(nowDate, language, zone)}
        </span>
      </div>

      <ul
        aria-label={t('prayer:title')}
        className="flex flex-wrap items-center gap-x-3 gap-y-1"
      >
        {PRAYER_IDS.map((id) => {
          const isActive = activePrayer === id
          return (
            <li
              key={id}
              data-prayer={id}
              data-active={isActive ? 'true' : 'false'}
              aria-current={isActive ? 'true' : undefined}
              className={
                isActive
                  ? 'rounded-md bg-[var(--accent)] px-2 py-0.5 font-semibold text-[var(--accent-foreground)] transition-colors motion-reduce:transition-none'
                  : 'rounded-md px-2 py-0.5 transition-colors motion-reduce:transition-none'
              }
            >
              <span className="me-1">{t(`prayer:${id}`)}</span>
              <time dateTime={times[id].toISOString()} className="tabular-nums">
                {formatPrayerTime(times[id], language, zone)}
              </time>
            </li>
          )
        })}
      </ul>

      <span className="ms-auto text-[var(--muted)]" data-testid="prayer-next">
        {t('prayer:nextPrayer')}: {t(`prayer:${next.id}`)}{' '}
        {formatPrayerTime(new Date(next.timeMs), language, zone)}
      </span>
    </footer>
  )
}
