import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import { ThemeProvider } from './lib/theme/theme'

// RTL auto-cleanup does not register when vitest runs with globals: false.
afterEach(() => cleanup())

// Zone returned by the mocked settings store; each test sets it before
// rendering. The mock reads these lazily, when getSettings is called.
const mockTimeZone = { current: 'Africa/Cairo' }
const mockSettingsFailure = { current: false }

// The header date reads the zone from stored settings (Dexie), which is
// unavailable in jsdom — mock only getSettings so the rest of the db
// module (and every other consumer) stays real.
vi.mock('./lib/db/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./lib/db/db')>()
  return {
    ...actual,
    getSettings: () =>
      mockSettingsFailure.current
        ? Promise.reject(new Error('storage unavailable'))
        : Promise.resolve({
            ...actual.DEFAULT_SETTINGS,
            timeZone: mockTimeZone.current,
          }),
  }
})

describe('App', () => {
  it('renders the Waqti heading', () => {
    render(<App />)
    expect(
      screen.getByRole('heading', { name: /Waqti — Your Day, Under Control/i }),
    ).toBeInTheDocument()
  })

  it('renders the settings dialog above every timeline layer', async () => {
    const user = userEvent.setup()
    render(
      <ThemeProvider>
        <App />
      </ThemeProvider>,
    )
    await user.click(screen.getByRole('button', { name: /^Settings$/ }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toBeVisible()
    const backdrop = document.querySelector('[class*="bg-black/50"]')
    expect(backdrop).not.toBeNull()
    // Regression: the dialog used to carry no z-index while the timeline
    // layers use z-10 (blocks) up to z-40 (now-line) in the same root
    // stacking context, so the shaded blocks and the now-line painted
    // straight over the open dialog. Both dialog layers must sit above
    // every timeline layer.
    expect(backdrop).toHaveClass('z-50')
    expect(dialog).toHaveClass('z-50')
    const zValues = Array.from(
      document.querySelectorAll('[class*="z-"]'),
    ).flatMap((el) =>
      [...el.className.matchAll(/z-(\d+)/g)].map((m) => Number(m[1])),
    )
    expect(zValues.length).toBeGreaterThan(0)
    expect(Math.max(...zValues)).toBe(50)
  })

  describe('header date timezone', () => {
    // 2026-12-06T01:30:00Z is 03:30 in Cairo (6 Dec) but 20:30 in New
    // York (5 Dec), so the two zones render different dates.
    const frozenNow = Date.parse('2026-12-06T01:30:00Z')

    it('renders the header date in the configured timezone', async () => {
      mockTimeZone.current = 'America/New_York'
      const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(frozenNow)
      try {
        render(<App />)
        const header = screen.getByRole('banner')
        expect(
          await within(header).findByText('Saturday, December 5, 2026'),
        ).toBeInTheDocument()
      } finally {
        nowSpy.mockRestore()
        mockTimeZone.current = 'Africa/Cairo'
      }
    })

    it('falls back to the default zone without settings', async () => {
      mockSettingsFailure.current = true
      const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(frozenNow)
      try {
        render(<App />)
        const header = screen.getByRole('banner')
        expect(
          await within(header).findByText('Sunday, December 6, 2026'),
        ).toBeInTheDocument()
      } finally {
        nowSpy.mockRestore()
        mockSettingsFailure.current = false
      }
    })
  })
})
