import { expect, test } from '@playwright/test'

/**
 * Pomodoro + Reminders e2e (Stream B).
 *
 * Prerequisite: the app shell mounts <PomodoroTimer /> and <Reminders />
 * in the header (coordinator integration). These specs freeze the clock
 * with page.clock and assert the visible triggers — not audible output,
 * which headless Chromium cannot verify (doc 03 §10).
 *
 * Audio note: with no user gesture the AudioContext stays suspended, so
 * play() reports "locked"; the timer/reminder state changes are still
 * asserted — sound failure must never block the notification itself.
 */

test.beforeEach(async ({ page }) => {
  await page.clock.pauseAt(new Date('2026-12-06T10:00:00+02:00'))
  await page.goto('/')
})

test('pomodoro timer shows 25:00, starts, pauses, and resumes', async ({
  page,
}) => {
  const timer = page.getByTestId('pomodoro-timer')
  await expect(timer).toBeVisible()
  await expect(timer).toContainText('25:00')
  await expect(timer).toContainText('Work')

  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(timer).toHaveAttribute('data-running', 'true')
  await page.clock.fastForward(60_000)
  await expect(timer).toContainText('24:00')

  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await expect(timer).toHaveAttribute('data-running', 'false')
  await page.clock.fastForward(60_000)
  await expect(timer).toContainText('24:00')

  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.clock.fastForward(30_000)
  await expect(timer).toContainText('23:30')
})

test('pomodoro auto-transitions work -> break after 25 minutes', async ({
  page,
}) => {
  const timer = page.getByTestId('pomodoro-timer')
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.clock.fastForward(25 * 60_000)
  await expect(timer).toHaveAttribute('data-phase', 'break')
  await expect(timer).toContainText('05:00')
  await expect(timer).toContainText('1 done')
})

test('pomodoro survives a page reload mid-session', async ({ page }) => {
  const timer = page.getByTestId('pomodoro-timer')
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.clock.fastForward(5 * 60_000)
  await expect(timer).toContainText('20:00')

  await page.reload()
  await expect(page.getByTestId('pomodoro-timer')).toContainText('20:00')
  await expect(page.getByTestId('pomodoro-timer')).toHaveAttribute(
    'data-running',
    'true',
  )
})

test('pomodoro settings change the break duration to 10 minutes', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Timer settings' }).click()
  const dialog = page.getByRole('dialog', { name: 'Pomodoro settings' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('radio', { name: '10 min', exact: true }).check()
  await page.getByRole('button', { name: 'Close', exact: true }).click()

  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.clock.fastForward(25 * 60_000)
  await expect(page.getByTestId('pomodoro-timer')).toContainText('10:00')
})

test('a reminder can be created and appears as a chip', async ({ page }) => {
  await page.getByRole('button', { name: 'Add reminder' }).click()
  await page.getByLabel('Time', { exact: true }).fill('10:30')
  await page.getByPlaceholder('e.g. Drink water').fill('Drink water')
  await page.getByRole('button', { name: 'Save', exact: true }).click()

  const chip = page.locator('[data-testid^="reminder-chip-"]', {
    hasText: 'Drink water',
  })
  await expect(chip).toContainText('10:30')
  await expect(chip).toHaveAttribute('data-status', 'upcoming')
})

test('a due reminder flashes, then keeps a triggered state', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Add reminder' }).click()
  await page.getByLabel('Time', { exact: true }).fill('10:02')
  await page.getByPlaceholder('e.g. Drink water').fill('Stand up')
  await page.getByRole('button', { name: 'Save', exact: true }).click()

  const chip = page
    .getByTestId('reminders')
    .locator('[data-testid^="reminder-chip-"]', { hasText: 'Stand up' })
  // Wait for the async save to land (chip rendered) BEFORE fast-forwarding:
  // if the clock jumps while the Dexie put is still in flight, no tick
  // ever sees the reminder and it stays 'upcoming' (flake root cause).
  await expect(chip).toBeVisible()
  await page.clock.fastForward(2 * 60_000)
  await expect(chip).toHaveAttribute('data-status', 'flashing')

  // 62 s (not 61 s): the flash window is exactly 60 s from the trigger
  // instant, and the trigger fires on the first 1 s tick at/after the due
  // time — a 1 s margin makes the boundary assertion robust to tick offset.
  await page.clock.fastForward(62_000)
  await expect(chip).toHaveAttribute('data-status', 'triggered')
  await expect(chip).toContainText('done')
})

test('a reminder can be dismissed while flashing', async ({ page }) => {
  await page.getByRole('button', { name: 'Add reminder' }).click()
  await page.getByLabel('Time', { exact: true }).fill('10:01')
  await page.getByPlaceholder('e.g. Drink water').fill('Call back')
  await page.getByRole('button', { name: 'Save', exact: true }).click()

  const chip = page
    .getByTestId('reminders')
    .locator('[data-testid^="reminder-chip-"]', { hasText: 'Call back' })
  // Wait for the async save to land before fast-forwarding (see the
  // flash test: a clock jump during the in-flight Dexie put leaves the
  // reminder unseen by every tick, so it never flashes).
  await expect(chip).toBeVisible()
  await page.clock.fastForward(60_000)
  await expect(chip).toHaveAttribute('data-status', 'flashing')
  await page.getByRole('button', { name: 'Dismiss notification' }).click()
  await expect(chip).toHaveAttribute('data-status', 'triggered')
})

test('reminders persist after a page reload', async ({ page }) => {
  await page.getByRole('button', { name: 'Add reminder' }).click()
  await page.getByLabel('Time', { exact: true }).fill('11:00')
  await page.getByPlaceholder('e.g. Drink water').fill('Lunch prep')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(
    page.locator('[data-testid^="reminder-chip-"]', {
      hasText: 'Lunch prep',
    }),
  ).toBeVisible()

  await page.reload()
  await expect(
    page.locator('[data-testid^="reminder-chip-"]', {
      hasText: 'Lunch prep',
    }),
  ).toBeVisible()
})
