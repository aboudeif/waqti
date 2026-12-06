import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { axe } from 'vitest-axe'
import App from '../App'

/**
 * Component-level axe smoke test (jsdom; colour-contrast rules do not
 * run in jsdom — real contrast is covered by the Playwright axe spec in
 * e2e/a11y.spec.ts).
 *
 * Note: the assertion reads results.violations directly instead of the
 * vitest-axe toHaveNoViolations matcher — the matcher's types do not
 * resolve to a value under Vitest 5 + verbatimModuleSyntax
 * (TS1485/TS1362), so the matcher cannot be imported as a value.
 */
describe('App accessibility', () => {
  afterEach(() => cleanup())

  it('has no axe violations on the main screen', async () => {
    const { container } = render(<App />)
    const results = await axe(container)
    expect(results.violations).toEqual([])
  })
})
