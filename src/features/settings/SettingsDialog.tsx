import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MapPin, Volume2 } from 'lucide-react'
import type { Volumes } from '../../lib/db/db'
import '../../lib/i18n/i18n'
import { audioEngine } from '../../features/audio/audioEngine'
import type { AudioCategory } from '../../features/audio/sounds'
import { useTheme, type ThemePreference } from '../../lib/theme/theme'
import { Button } from '../../components/ui/Button'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogRoot,
  DialogTitle,
} from '../../components/ui/Dialog'
import {
  SelectContent,
  SelectItem,
  SelectRoot,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/Select'
import { SliderField } from '../../components/ui/Slider'
import { SwitchField } from '../../components/ui/Switch'
import {
  CITIES,
  cityDisplayName,
  detectCityFromGeolocation,
} from '../prayer/cities'
import { PRAYER_METHODS, methodDisplayName } from '../prayer/methods'
import { useSettings } from './useSettings'
import { normalizeVolumes, type SettingsPatch } from './settingsStore'

export interface SettingsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

/** Common IANA zones offered in the picker (free-form entry is a later step). */
export const TIME_ZONE_OPTIONS = [
  'Africa/Cairo',
  'Africa/Casablanca',
  'Africa/Johannesburg',
  'Asia/Dubai',
  'Asia/Riyadh',
  'Asia/Qatar',
  'Asia/Kuwait',
  'Asia/Istanbul',
  'Europe/Istanbul',
  'Europe/London',
  'Europe/Paris',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Asia/Karachi',
  'Asia/Dhaka',
  'Asia/Jakarta',
  'Asia/Kuala_Lumpur',
] as const

type GeoStatus = 'idle' | 'locating' | 'found' | 'error'

const VOLUME_FIELDS: {
  key: keyof Volumes
  labelKey: string
  /** Audio category previewed by this row's preview button. */
  category: AudioCategory
}[] = [
  {
    key: 'activity',
    labelKey: 'settings:volumeActivity',
    category: 'activity',
  },
  {
    key: 'pomodoroWork',
    labelKey: 'settings:volumePomodoroWork',
    category: 'pomodoroWorkStart',
  },
  {
    key: 'pomodoroBreak',
    labelKey: 'settings:volumePomodoroBreak',
    category: 'pomodoroWorkComplete',
  },
  {
    key: 'reminder',
    labelKey: 'settings:volumeReminder',
    category: 'reminder',
  },
  { key: 'prayer', labelKey: 'settings:volumePrayer', category: 'prayer' },
]

/**
 * Settings dialog (FR-E3/E4, FR-D3/D4/D7, NFR-A1).
 *
 * Controlled: the coordinator renders <SettingsDialog open onOpenChange />
 * and provides its own trigger button. Every change persists immediately
 * via saveSettings (Dexie + localStorage mirror); sliders persist when
 * the value is committed (thumb release / keyboard commit).
 *
 * SOUND PREVIEWS: each volume row has a preview button that plays the
 * row's category via the shared audio engine (audioEngine.play). The
 * engine resolves 'locked'/'muted'/'disabled' instead of throwing when
 * audio is unavailable, so previews degrade gracefully.
 */
export default function SettingsDialog({
  open,
  onOpenChange,
}: SettingsDialogProps) {
  const { t, i18n } = useTranslation(['settings', 'common', 'prayer'])
  const { settings, update } = useSettings()
  const { theme, setTheme } = useTheme()

  // Persist + re-sync the audio engine so volumes/mute apply immediately
  // (previews and future notification sounds use the new values).
  const persist = useCallback(
    async (patch: SettingsPatch) => {
      const next = await update(patch)
      void audioEngine.syncSettings()
      return next
    },
    [update],
  )
  // Local slider state, always complete finite volumes: settings handed
  // over with a missing/partial `volumes` object (older stored row) must
  // never reach a slider as `undefined` (renders "NaN%").
  const [volumes, setVolumes] = useState<Volumes>(() =>
    normalizeVolumes(settings.volumes),
  )
  const [prevSettingsVolumes, setPrevSettingsVolumes] = useState<Volumes>(
    settings.volumes,
  )
  // Keep local slider state in sync when settings load / change elsewhere.
  // (Render-time adjustment, per React docs — not an effect — so dragging
  // a slider never triggers a cascading render.)
  if (settings.volumes !== prevSettingsVolumes) {
    setPrevSettingsVolumes(settings.volumes)
    setVolumes(normalizeVolumes(settings.volumes))
  }
  const [geoStatus, setGeoStatus] = useState<GeoStatus>('idle')
  const [geoMessage, setGeoMessage] = useState<string>('')

  const language = i18n.language

  // Display labels for the closed selects. Base UI's Select.Value falls
  // back to the raw value string until the popup has mounted, so each
  // select formats its value explicitly instead of showing ids like
  // 'egyptian' or 'alexandria'.
  const themeLabels: Record<string, string> = {
    light: t('settings:themeLight'),
    dark: t('settings:themeDark'),
    system: t('settings:themeSystem'),
  }
  const languageLabels: Record<string, string> = {
    en: t('settings:languageEnglish'),
    ar: t('settings:languageArabic'),
  }
  const cityLabels: Record<string, string> = Object.fromEntries(
    CITIES.map((city) => [city.id, cityDisplayName(city, language)]),
  )
  const methodLabels: Record<string, string> = Object.fromEntries(
    PRAYER_METHODS.map((method) => [
      method.id,
      methodDisplayName(method, language),
    ]),
  )
  const formatValue =
    (labels: Record<string, string>) => (value: string | null) =>
      value ? (labels[value] ?? value) : ''

  const handleThemeChange = (value: string | null) => {
    if (value !== 'light' && value !== 'dark' && value !== 'system') return
    const next = value as ThemePreference
    setTheme(next)
    void persist({ theme: next })
  }

  const handleLanguageChange = (value: string | null) => {
    if (value !== 'en' && value !== 'ar') return
    void persist({ language: value })
  }

  const handleTimeZoneChange = (value: string | null) => {
    if (!value) return
    void persist({ timeZone: value })
  }

  const handleCityChange = (value: string | null) => {
    if (!value) return
    void persist({ cityId: value })
  }

  const handleMethodChange = (value: string | null) => {
    if (!value) return
    void persist({ prayerMethod: value })
  }

  const handleVolumeCommit = (key: keyof Volumes) => (value: number) => {
    void persist({ volumes: { [key]: value } })
  }

  const handleGeolocation = async () => {
    setGeoStatus('locating')
    setGeoMessage(t('prayer:locating'))
    try {
      const result = await detectCityFromGeolocation()
      await persist({ cityId: result.city.id })
      setGeoStatus('found')
      setGeoMessage(t('prayer:locationFound'))
    } catch (error) {
      setGeoStatus('error')
      const denied =
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: number }).code === 1
      setGeoMessage(
        denied ? t('prayer:locationDenied') : t('prayer:locationUnavailable'),
      )
    }
  }

  return (
    <DialogRoot open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('settings:title')}</DialogTitle>
          <DialogDescription>{t('settings:description')}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-6">
          {/* Appearance */}
          <section aria-labelledby="settings-appearance-heading">
            <h3
              id="settings-appearance-heading"
              className="mb-2 text-sm font-semibold"
            >
              {t('settings:appearance')}
            </h3>
            <label className="mb-1 block text-sm" htmlFor="settings-theme">
              {t('settings:themeLabel')}
            </label>
            <SelectRoot value={theme} onValueChange={handleThemeChange}>
              <SelectTrigger
                id="settings-theme"
                aria-label={t('settings:themeLabel')}
              >
                <SelectValue>{formatValue(themeLabels)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="light">
                  {t('settings:themeLight')}
                </SelectItem>
                <SelectItem value="dark">{t('settings:themeDark')}</SelectItem>
                <SelectItem value="system">
                  {t('settings:themeSystem')}
                </SelectItem>
              </SelectContent>
            </SelectRoot>
          </section>

          {/* Language & region */}
          <section aria-labelledby="settings-region-heading">
            <h3
              id="settings-region-heading"
              className="mb-2 text-sm font-semibold"
            >
              {t('settings:region')}
            </h3>
            <div className="flex flex-col gap-4">
              <div>
                <label
                  className="mb-1 block text-sm"
                  htmlFor="settings-language"
                >
                  {t('settings:languageLabel')}
                </label>
                <SelectRoot
                  value={settings.language}
                  onValueChange={handleLanguageChange}
                >
                  <SelectTrigger
                    id="settings-language"
                    aria-label={t('settings:languageLabel')}
                  >
                    <SelectValue>{formatValue(languageLabels)}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="en">
                      {t('settings:languageEnglish')}
                    </SelectItem>
                    <SelectItem value="ar">
                      {t('settings:languageArabic')}
                    </SelectItem>
                  </SelectContent>
                </SelectRoot>
              </div>
              <div>
                <label
                  className="mb-1 block text-sm"
                  htmlFor="settings-timezone"
                >
                  {t('settings:timeZoneLabel')}
                </label>
                <SelectRoot
                  value={settings.timeZone}
                  onValueChange={handleTimeZoneChange}
                >
                  <SelectTrigger
                    id="settings-timezone"
                    aria-label={t('settings:timeZoneLabel')}
                  >
                    <SelectValue>
                      {(value: string | null) =>
                        value ? value.replace('_', ' ') : ''
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {TIME_ZONE_OPTIONS.map((zone) => (
                      <SelectItem key={zone} value={zone}>
                        {zone.replace('_', ' ')}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </SelectRoot>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  {t('settings:timeZoneHint')}
                </p>
              </div>
            </div>
          </section>

          {/* Prayer times */}
          <section aria-labelledby="settings-prayer-heading">
            <h3
              id="settings-prayer-heading"
              className="mb-2 text-sm font-semibold"
            >
              {t('settings:prayerSection')}
            </h3>
            <div className="flex flex-col gap-4">
              <div>
                <label className="mb-1 block text-sm" htmlFor="settings-city">
                  {t('settings:cityLabel')}
                </label>
                <SelectRoot
                  value={settings.cityId}
                  onValueChange={handleCityChange}
                >
                  <SelectTrigger
                    id="settings-city"
                    aria-label={t('settings:cityLabel')}
                  >
                    <SelectValue>{formatValue(cityLabels)}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {CITIES.map((city) => (
                      <SelectItem key={city.id} value={city.id}>
                        {cityDisplayName(city, language)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </SelectRoot>
                <div className="mt-2 flex flex-col items-start gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void handleGeolocation()}
                    disabled={geoStatus === 'locating'}
                  >
                    <MapPin aria-hidden="true" className="size-4" />
                    {t('prayer:useMyLocation')}
                  </Button>
                  {geoMessage ? (
                    <p role="status" className="text-xs text-[var(--muted)]">
                      {geoMessage}
                    </p>
                  ) : null}
                  <p className="text-xs text-[var(--muted)]">
                    {t('settings:geolocationNote')}
                  </p>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-sm" htmlFor="settings-method">
                  {t('settings:methodLabel')}
                </label>
                <SelectRoot
                  value={settings.prayerMethod}
                  onValueChange={handleMethodChange}
                >
                  <SelectTrigger
                    id="settings-method"
                    aria-label={t('settings:methodLabel')}
                  >
                    <SelectValue>{formatValue(methodLabels)}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {PRAYER_METHODS.map((method) => (
                      <SelectItem key={method.id} value={method.id}>
                        {methodDisplayName(method, language)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </SelectRoot>
              </div>
            </div>
          </section>

          {/* Sounds */}
          <section aria-labelledby="settings-sounds-heading">
            <h3
              id="settings-sounds-heading"
              className="mb-2 text-sm font-semibold"
            >
              {t('settings:soundsSection')}
            </h3>
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <span className="block text-sm">
                    {t('settings:soundsEnabledLabel')}
                  </span>
                  <span className="block text-xs text-[var(--muted)]">
                    {t('settings:soundsEnabledHint')}
                  </span>
                </div>
                <SwitchField
                  aria-label={t('settings:soundsEnabledLabel')}
                  checked={settings.soundsEnabled}
                  onCheckedChange={(checked) =>
                    void persist({ soundsEnabled: checked })
                  }
                />
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="block text-sm">
                  {t('settings:mutedLabel')}
                </span>
                <SwitchField
                  aria-label={t('settings:mutedLabel')}
                  checked={settings.muted}
                  onCheckedChange={(checked) =>
                    void persist({ muted: checked })
                  }
                />
              </div>

              {VOLUME_FIELDS.map(({ key, labelKey, category }) => (
                <div key={key}>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label
                      className="text-sm"
                      htmlFor={`settings-volume-${key}`}
                    >
                      {t(labelKey)}
                    </label>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => void audioEngine.play(category)}
                      aria-label={`${t('settings:previewSound')}: ${t(labelKey)}`}
                    >
                      <Volume2 aria-hidden="true" className="size-4" />
                      {t('settings:previewSound')}
                    </Button>
                  </div>
                  <SliderField
                    id={`settings-volume-${key}`}
                    aria-label={t(labelKey)}
                    min={0}
                    max={1}
                    step={0.05}
                    value={volumes[key]}
                    onValueChange={(value) =>
                      setVolumes((prev) => ({ ...prev, [key]: value }))
                    }
                    onValueCommitted={handleVolumeCommit(key)}
                  />
                </div>
              ))}
            </div>
          </section>
        </div>

        <div className="mt-6 flex justify-end">
          <DialogClose
            render={
              <Button type="button" variant="secondary">
                {t('common:close')}
              </Button>
            }
          />
        </div>
      </DialogContent>
    </DialogRoot>
  )
}
