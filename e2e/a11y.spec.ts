import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

/**
 * Accessibility gate (doc 03 §10): axe-core in the real browser against
 * the production build. Fails on serious or critical WCAG 2.2 AA
 * violations; minor/moderate findings are reported but do not fail the
 * gate. Automated axe catches ~57% of WCAG issues — a manual keyboard
 * pass remains a release-gate item (doc 07).
 */
test('main screen has no serious or critical axe violations', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.getByTestId('timeline-view')).toBeVisible()

  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()

  const blocking = results.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  )
  for (const v of blocking) {
    console.log(
      `axe ${v.impact}: ${v.id} — ${v.help} (${v.nodes.length} nodes)`,
    )
  }
  expect(blocking).toEqual([])
})
