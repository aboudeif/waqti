import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { resolveTheme, ThemeProvider, useTheme } from '../theme'

function Probe() {
  const { theme, resolvedTheme, setTheme } = useTheme()
  return (
    <div>
      <span data-testid="theme">{theme}</span>
      <span data-testid="resolved">{resolvedTheme}</span>
      <button type="button" onClick={() => setTheme('dark')}>
        dark
      </button>
      <button type="button" onClick={() => setTheme('light')}>
        light
      </button>
      <button type="button" onClick={() => setTheme('system')}>
        system
      </button>
    </div>
  )
}

describe('theme', () => {
  afterEach(() => {
    cleanup()
    document.documentElement.classList.remove('dark')
    window.localStorage.removeItem('waqti:theme')
  })

  it('resolves system preference correctly', () => {
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
  })

  it('toggles the .dark class on <html> and persists the preference', async () => {
    const user = userEvent.setup()
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    )
    expect(screen.getByTestId('theme')).toHaveTextContent('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)

    await user.click(screen.getByRole('button', { name: 'dark' }))
    expect(screen.getByTestId('resolved')).toHaveTextContent('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(window.localStorage.getItem('waqti:theme')).toBe('dark')

    await user.click(screen.getByRole('button', { name: 'light' }))
    expect(document.documentElement.classList.contains('dark')).toBe(false)
  })

  it('throws outside a provider', () => {
    const renderOutside = () => render(<Probe />)
    expect(renderOutside).toThrow(
      'useTheme must be used inside <ThemeProvider>',
    )
  })
})
