import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import PrayerFooter from '../PrayerFooter'
import { getPrayerTimes } from '../prayerTimes'
import { getCityOrDefault } from '../cities'
import i18n from '../../../lib/i18n/i18n'

const { mockPlay } = vi.hoisted(() => ({
  mockPlay: vi.fn(async () => 'played' as const),
}))

vi.mock('../../audio/audioEngine', () => ({
  audioEngine: {
    play: mockPlay,
    syncSettings: vi.fn(async () => undefined),
  },
}))

const SETTINGS = {
  cityId: 'alexandria',
  prayerMethod: 'egyptian',
  timeZone: 'Africa/Cairo',
} as const

describe('PrayerFooter', () => {
  beforeEach(() => {
    mockPlay.mockClear()
    window.localStorage.clear()
  })

  afterEach(async () => {
    cleanup()
    await i18n.changeLanguage('en')
  })

  it('renders a live clock and all five prayer times', () => {
    // 2026-06-06 12:00 UTC = 15:00 in Africa/Cairo.
    render(
      <PrayerFooter settings={SETTINGS} now={Date.UTC(2026, 5, 6, 12, 0, 0)} />,
    )
    expect(screen.getByTestId('prayer-footer')).toBeInTheDocument()
    expect(screen.getByTestId('prayer-clock')).toHaveTextContent('15:00:00')
    for (const [name, time] of [
      ['Fajr', '04:09'],
      ['Dhuhr', '13:00'],
      ['Asr', '16:38'],
      ['Maghrib', '20:02'],
      ['Isha', '21:37'],
    ] as const) {
      const item = screen.getByText(name).closest('li')
      expect(item).not.toBeNull()
      expect(item).toHaveTextContent(time)
    }
    expect(screen.getByTestId('prayer-next')).toHaveTextContent('Next prayer')
  })

  it('highlights exactly the prayer whose minute is now, and plays its sound once', () => {
    const times = getPrayerTimes(
      getCityOrDefault('alexandria'),
      'egyptian',
      '2026-06-06',
    )
    const onPrayerTime = vi.fn()
    const events: unknown[] = []
    const listener = (event: Event) =>
      events.push((event as CustomEvent).detail)
    window.addEventListener('waqti:prayer-time', listener)
    try {
      const { rerender } = render(
        <PrayerFooter
          settings={SETTINGS}
          now={times.fajr.getTime()}
          onPrayerTime={onPrayerTime}
        />,
      )
      const fajr = screen.getByText('Fajr').closest('li')
      expect(fajr?.getAttribute('data-active')).toBe('true')
      expect(fajr?.getAttribute('aria-current')).toBe('true')
      for (const id of ['dhuhr', 'asr', 'maghrib', 'isha']) {
        expect(
          document
            .querySelector(`[data-prayer="${id}"]`)
            ?.getAttribute('data-active'),
        ).toBe('false')
      }
      expect(onPrayerTime).toHaveBeenCalledTimes(1)
      expect(onPrayerTime).toHaveBeenCalledWith('fajr', times.fajr.getTime())
      expect(events).toEqual([
        { prayerId: 'fajr', timeMs: times.fajr.getTime() },
      ])
      // The dedicated prayer sound plays exactly once for the minute.
      expect(mockPlay).toHaveBeenCalledTimes(1)
      expect(mockPlay).toHaveBeenCalledWith('prayer')

      // Re-render at the same instant: no duplicate firing or replay.
      rerender(
        <PrayerFooter
          settings={SETTINGS}
          now={times.fajr.getTime()}
          onPrayerTime={onPrayerTime}
        />,
      )
      expect(onPrayerTime).toHaveBeenCalledTimes(1)
      expect(mockPlay).toHaveBeenCalledTimes(1)
    } finally {
      window.removeEventListener('waqti:prayer-time', listener)
    }
  })

  it('removes the highlight when the minute ends', () => {
    const times = getPrayerTimes(
      getCityOrDefault('alexandria'),
      'egyptian',
      '2026-06-06',
    )
    const { rerender } = render(
      <PrayerFooter settings={SETTINGS} now={times.fajr.getTime()} />,
    )
    expect(
      screen.getByText('Fajr').closest('li')?.getAttribute('data-active'),
    ).toBe('true')
    rerender(
      <PrayerFooter settings={SETTINGS} now={times.fajr.getTime() + 60_000} />,
    )
    expect(
      screen.getByText('Fajr').closest('li')?.getAttribute('data-active'),
    ).toBe('false')
    expect(screen.getByTestId('prayer-next')).toHaveTextContent('Dhuhr')
  })

  it('renders Arabic names and RTL numerals when the language is Arabic', async () => {
    await i18n.changeLanguage('ar')
    render(
      <PrayerFooter settings={SETTINGS} now={Date.UTC(2026, 5, 6, 12, 0, 0)} />,
    )
    expect(screen.getByText('الفجر')).toBeInTheDocument()
    expect(screen.getByText('العشاء')).toBeInTheDocument()
    expect(document.documentElement.dir).toBe('rtl')
  })
})
