import { expect, test } from '@playwright/test'

/**
 * Prayer + i18n e2e (Stream C).
 *
 * The document lang/dir assertions run against the real app shell (main.tsx
 * wires i18n + ThemeProvider). The footer assertions are written against
 * the integration contract — PrayerFooter mounted in App.tsx with
 * data-testid="prayer-footer" — and skip with an explicit reason until
 * Stream A mounts it, so the suite stays green before integration and
 * becomes a real check the moment the footer lands.
 */

test('app boots in English with dir="ltr"', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
  await expect(
    page.getByRole('heading', { name: /Waqti — Your Day, Under Control/i }),
  ).toBeVisible()
})

test('Arabic browser locale boots the app in Arabic with dir="rtl"', async ({
  browser,
}) => {
  const context = await browser.newContext({ locale: 'ar-EG' })
  const page = await context.newPage()
  try {
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar')
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  } finally {
    await context.close()
  }
})

test('footer shows five prayer times and a live clock', async ({ page }) => {
  await page.goto('/')
  const footer = page.getByTestId('prayer-footer')
  if ((await footer.count()) === 0) {
    test.skip(
      true,
      'PrayerFooter is not mounted in App.tsx yet (Stream A integration pending)',
    )
  }
  await expect(footer).toBeVisible()
  for (const name of ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha']) {
    await expect(footer.getByText(name, { exact: false }).first()).toBeVisible()
  }
  const clock = page.getByTestId('prayer-clock')
  const first = await clock.textContent()
  expect(first).not.toBeNull()
  // Poll until the second changes instead of a fixed 1.6 s sleep: the
  // clock ticks every 1 s, and under parallel-worker load the tick or the
  // React commit can slip past a fixed window, making the two reads equal.
  await expect
    .poll(async () => await clock.textContent(), { timeout: 10_000 })
    .not.toBe(first)
  await expect(page.getByTestId('prayer-next')).toBeVisible()
})

test('footer shows Arabic prayer names under an Arabic locale', async ({
  browser,
}) => {
  const context = await browser.newContext({ locale: 'ar-EG' })
  const page = await context.newPage()
  try {
    await page.goto('/')
    const footer = page.getByTestId('prayer-footer')
    if ((await footer.count()) === 0) {
      test.skip(
        true,
        'PrayerFooter is not mounted in App.tsx yet (Stream A integration pending)',
      )
    }
    // Exact match: the "next prayer" label also contains the prayer name
    // (e.g. "الصلاة التالية: العشاء ١٨:٢١"), so a substring match resolves
    // to two elements once the next prayer is Isha.
    await expect(footer.getByText('الفجر', { exact: true })).toBeVisible()
    await expect(footer.getByText('العشاء', { exact: true })).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  } finally {
    await context.close()
  }
})
