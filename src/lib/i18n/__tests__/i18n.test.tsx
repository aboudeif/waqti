import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { useTranslation } from 'react-i18next'
import i18n, { localeForLanguage, setLanguage } from '../i18n'
import { REMINDER_SOUND_OPTIONS } from '../../../features/audio/sounds'
import { PALETTE } from '../../../features/timeline/palette'

function Probe() {
  const { t } = useTranslation(['common', 'prayer', 'settings'])
  return (
    <div>
      <span data-testid="app-name">{t('common:appName')}</span>
      <span data-testid="settings-title">{t('settings:title')}</span>
      <span data-testid="fajr">{t('prayer:fajr')}</span>
    </div>
  )
}

describe('i18n', () => {
  afterEach(async () => {
    cleanup()
    await i18n.changeLanguage('en')
  })

  it('renders English by default with dir="ltr"', () => {
    render(<Probe />)
    expect(screen.getByTestId('app-name')).toHaveTextContent('Waqti')
    expect(screen.getByTestId('settings-title')).toHaveTextContent('Settings')
    expect(screen.getByTestId('fajr')).toHaveTextContent('Fajr')
    expect(document.documentElement.lang).toBe('en')
    expect(document.documentElement.dir).toBe('ltr')
  })

  it('renders Arabic with dir="rtl" after switching language', async () => {
    const { rerender } = render(<Probe />)
    await setLanguage('ar')
    rerender(<Probe />)
    expect(screen.getByTestId('app-name')).toHaveTextContent('وقتي')
    expect(screen.getByTestId('settings-title')).toHaveTextContent('الإعدادات')
    expect(screen.getByTestId('fajr')).toHaveTextContent('الفجر')
    expect(document.documentElement.lang).toBe('ar')
    expect(document.documentElement.dir).toBe('rtl')
    expect(window.localStorage.getItem('waqti:lang')).toBe('ar')
  })

  it('falls back to English for keys missing from a namespace', () => {
    // timeline/pomodoro/reminders keys belong to other streams; a missing
    // key must render English (fallbackLng) rather than crash.
    const { t } = i18n
    expect(t('timeline:missingKey', { defaultValue: 'English default' })).toBe(
      'English default',
    )
  })

  it('maps languages to Intl locales (ar-EG uses Eastern Arabic numerals)', () => {
    expect(localeForLanguage('en')).toBe('en')
    expect(localeForLanguage('ar')).toBe('ar-EG')
    const formatted = new Intl.NumberFormat(localeForLanguage('ar')).format(12)
    expect(/[٠-٩]/.test(formatted)).toBe(true)
  })

  it('has a translation for every reminder sound option in both languages', () => {
    // Regression (compliance audit 2026-12-08): the six sound-option
    // labelKeys existed only as hardcoded English `labelEn` fallbacks —
    // Arabic users saw English in the sound dropdown. Every key must
    // resolve in both locales, with a real Arabic translation.
    for (const opt of REMINDER_SOUND_OPTIONS) {
      const en = i18n.getResource('en', 'reminders', opt.labelKey)
      const ar = i18n.getResource('ar', 'reminders', opt.labelKey)
      expect(typeof en).toBe('string')
      expect((en as string).length).toBeGreaterThan(0)
      expect(typeof ar).toBe('string')
      expect((ar as string).length).toBeGreaterThan(0)
      expect(ar).not.toBe(en)
    }
  })

  it('has a translation for every palette colour name in both languages', () => {
    // Regression (compliance audit 2026-12-08): colour swatches used the
    // hardcoded English palette `name` for aria-label/title, so Arabic
    // users got English tooltips. Names now resolve via timeline.colors.*.
    for (const entry of PALETTE) {
      const en = i18n.getResource('en', 'timeline', entry.nameKey)
      const ar = i18n.getResource('ar', 'timeline', entry.nameKey)
      expect(typeof en).toBe('string')
      expect((en as string).length).toBeGreaterThan(0)
      expect(typeof ar).toBe('string')
      expect((ar as string).length).toBeGreaterThan(0)
      expect(ar).not.toBe(en)
    }
  })
})
