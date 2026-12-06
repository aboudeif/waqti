import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DEFAULT_SETTINGS, type Settings } from '../../../lib/db/db'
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

vi.mock('../useSettings', () => ({
  useSettings: () => ({
    settings: { ...DEFAULT_SETTINGS },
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
