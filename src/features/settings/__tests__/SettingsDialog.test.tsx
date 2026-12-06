import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  DEFAULT_SETTINGS,
  type Settings,
  type Volumes,
} from '../../../lib/db/db'
import { ThemeProvider } from '../../../lib/theme/theme'
import i18n from '../../../lib/i18n/i18n'
import SettingsDialog from '../SettingsDialog'

const update = vi.fn(async (patch: Partial<Settings>) => {
  // Mirror the real useSettings: a language patch switches i18next live.
  if (patch.language) await i18n.changeLanguage(patch.language)
  return {
    ...DEFAULT_SETTINGS,
    ...patch,
  }
})

const { mockPlay } = vi.hoisted(() => ({
  mockPlay: vi.fn(async () => 'played' as const),
}))

vi.mock('../../audio/audioEngine', () => ({
  audioEngine: {
    play: mockPlay,
    syncSettings: vi.fn(async () => undefined),
  },
}))

const { mockSettings } = vi.hoisted(() => ({
  // Set to full defaults in beforeEach; individual tests may replace it
  // with a partial volumes object to simulate an older stored row.
  mockSettings: { current: null as unknown as Settings },
}))

vi.mock('../useSettings', () => ({
  useSettings: () => ({
    settings: mockSettings.current,
    loading: false,
    update,
  }),
}))

function renderDialog() {
  return render(
    <ThemeProvider>
      <SettingsDialog open onOpenChange={() => undefined} />
    </ThemeProvider>,
  )
}

describe('SettingsDialog', () => {
  beforeEach(() => {
    update.mockClear()
    mockPlay.mockClear()
    mockSettings.current = {
      ...DEFAULT_SETTINGS,
      volumes: { ...DEFAULT_SETTINGS.volumes },
    }
    window.localStorage.clear()
    document.documentElement.classList.remove('dark')
  })

  afterEach(async () => {
    cleanup()
    await i18n.changeLanguage('en')
  })

  it('renders all sections with enabled sound previews', async () => {
    renderDialog()
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('Settings')
    expect(screen.getByText('Appearance')).toBeInTheDocument()
    expect(screen.getByText('Language & region')).toBeInTheDocument()
    expect(screen.getByText('Prayer times')).toBeInTheDocument()
    expect(screen.getByText('Sounds')).toBeInTheDocument()
    // Closed selects show human labels, not raw ids.
    expect(
      screen.getByRole('combobox', { name: 'Language' }),
    ).toHaveTextContent('English')
    expect(screen.getByRole('combobox', { name: 'City' })).toHaveTextContent(
      'Alexandria',
    )
    const previews = screen.getAllByText('Preview sound')
    expect(previews.length).toBe(5)
    for (const preview of previews) {
      expect(preview.closest('button')).toBeEnabled()
    }
  })

  it('previews each sound category through the audio engine', async () => {
    const user = userEvent.setup()
    renderDialog()
    await screen.findByRole('dialog')
    await user.click(
      screen.getByRole('button', { name: 'Preview sound: Prayer time' }),
    )
    expect(mockPlay).toHaveBeenCalledWith('prayer')
    await user.click(
      screen.getByRole('button', {
        name: 'Preview sound: Activity completed',
      }),
    )
    expect(mockPlay).toHaveBeenCalledWith('activity')
  })

  it('changes language and persists it', async () => {
    const user = userEvent.setup()
    renderDialog()
    await user.click(screen.getByRole('combobox', { name: 'Language' }))
    await user.click(screen.getByRole('option', { name: 'العربية' }))
    expect(update).toHaveBeenCalledWith({ language: 'ar' })
    // The dialog itself switches language live (i18n is real here).
    expect(await screen.findByText('الإعدادات')).toBeInTheDocument()
    expect(document.documentElement.dir).toBe('rtl')
  })

  it('changes theme, applies .dark, and persists it', async () => {
    const user = userEvent.setup()
    renderDialog()
    await user.click(screen.getByRole('combobox', { name: 'Theme' }))
    await user.click(screen.getByRole('option', { name: 'Dark' }))
    expect(update).toHaveBeenCalledWith({ theme: 'dark' })
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it('changes city and prayer method and persists them', async () => {
    const user = userEvent.setup()
    renderDialog()
    await user.click(screen.getByRole('combobox', { name: 'City' }))
    await user.click(screen.getByRole('option', { name: 'Cairo' }))
    expect(update).toHaveBeenCalledWith({ cityId: 'cairo' })

    await user.click(
      screen.getByRole('combobox', { name: 'Calculation method' }),
    )
    await user.click(
      screen.getByRole('option', { name: 'Muslim World League' }),
    )
    expect(update).toHaveBeenCalledWith({ prayerMethod: 'muslim-world-league' })
  })

  it('toggles mute and persists it', async () => {
    const user = userEvent.setup()
    renderDialog()
    await user.click(screen.getByRole('switch', { name: 'Mute all sounds' }))
    expect(update).toHaveBeenCalledWith({ muted: true })
  })

  it('renders no NaN and no percentages when stored volumes are partial', async () => {
    // A stored settings row missing volume keys (older build / partial
    // write) used to render "NaN%" for those rows: volumes[key] was
    // undefined and the percentage label computed Math.round(undefined*100).
    mockSettings.current = {
      ...DEFAULT_SETTINGS,
      volumes: { activity: 0.5 } as unknown as Volumes,
    }
    renderDialog()
    const dialog = await screen.findByRole('dialog')
    expect(dialog.textContent).not.toContain('NaN')
    expect(dialog.textContent).not.toContain('%')
    // Present keys keep their value; missing keys fall back to the default.
    expect(
      screen.getByRole('slider', { name: 'Activity completed' }),
    ).toHaveAttribute('aria-valuenow', '0.5')
    for (const name of [
      'Pomodoro work started',
      'Pomodoro break',
      'Reminders',
      'Prayer time',
    ]) {
      expect(screen.getByRole('slider', { name })).toHaveAttribute(
        'aria-valuenow',
        '0.8',
      )
    }
  })

  it('volume sliders work when stored volumes are partial', async () => {
    const user = userEvent.setup()
    mockSettings.current = {
      ...DEFAULT_SETTINGS,
      volumes: { activity: 0.5 } as unknown as Volumes,
    }
    renderDialog()
    const prayer = await screen.findByRole('slider', { name: 'Prayer time' })
    prayer.focus()
    await user.keyboard('{ArrowRight}')
    // The missing key started at the default 0.8; one step is 0.05, and
    // the commit persists a finite number (never NaN).
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith({ volumes: { prayer: 0.85 } }),
    )
    expect(
      screen.getByRole('slider', { name: 'Prayer time' }),
    ).toHaveAttribute('aria-valuenow', '0.85')
  })

  it('shows a manual fallback message when geolocation is unavailable', async () => {
    const user = userEvent.setup()
    renderDialog()
    const original = navigator.geolocation
    Object.defineProperty(navigator, 'geolocation', {
      value: undefined,
      configurable: true,
    })
    try {
      await user.click(screen.getByRole('button', { name: /Use my location/i }))
      expect(
        await screen.findByText(
          'Location is unavailable. Choose a city manually.',
        ),
      ).toBeInTheDocument()
    } finally {
      Object.defineProperty(navigator, 'geolocation', {
        value: original,
        configurable: true,
      })
    }
  })
})
