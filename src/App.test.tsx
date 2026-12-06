import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import { ThemeProvider } from './lib/theme/theme'

// RTL auto-cleanup does not register when vitest runs with globals: false.
afterEach(() => cleanup())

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
})
