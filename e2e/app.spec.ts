import { expect, test } from '@playwright/test'

test('app loads and shows the Waqti heading', async ({ page }) => {
  await page.goto('/')
  await expect(
    page.getByRole('heading', { name: /Waqti — Your Day, Under Control/i }),
  ).toBeVisible()
})
