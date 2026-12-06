import { expect, test } from '@playwright/test'

/**
 * Notification toasts e2e (issue 5).
 *
 * Prerequisite: <NotificationToasts /> is mounted in App.tsx (mount
 * snippet in the issue-5 handoff). These specs run against the production
 * build (vite preview) and freeze the clock with page.clock, asserting the
 * visible toast — not audible output, which headless Chromium cannot
 * verify (doc 03 §10).
 *
 * The toast auto-dismiss uses a real setTimeout scheduled from the stored
 * dismiss timestamp, so page.clock.fastForward() drives it exactly like
 * the app's other timestamp-based scheduling.
 */

test.beforeEach(async ({ page }) => {
  await page.clock.pauseAt(new Date('2026-12-06T10:00:00+02:00'))
  await page.goto('/')
})

async function createReminder(
  page: import('@playwright/test').Page,
  time: string,
  title: string,
) {
  await page.getByRole('button', { name: 'Add reminder' }).click()
  await page.getByLabel('Time', { exact: true }).fill(time)
  await page.getByPlaceholder('e.g. Drink water').fill(title)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  // Wait for the async save to land before fast-forwarding: a clock jump
  // during the in-flight Dexie put leaves the reminder unseen by every
  // tick, so it never fires (same flake root cause as the flash test).
  await expect(
    page.locator('[data-testid^="reminder-chip-"]', { hasText: title }),
  ).toBeVisible()
}

test('a due reminder shows a toast with a canvas, and it can be dismissed', async ({
  page,
}) => {
  await createReminder(page, '10:02', 'Stand up')

  await page.clock.fastForward(2 * 60_000)
  const toast = page.getByTestId('notification-toast')
  await expect(toast).toBeVisible()
  await expect(toast).toHaveAttribute('data-kind', 'reminder')
  await expect(toast).toContainText('Reminder: Stand up')
  await expect(toast.getByTestId('notification-toast-canvas')).toBeVisible()

  // The toast is an overlay: the timeline underneath stays usable.
  await expect(page.getByTestId('timeline-grid')).toBeVisible()

  await toast.getByRole('button', { name: 'Dismiss' }).click()
  await expect(toast).toBeHidden()

  // No replay: the fired-event log dedups the reminder, so further ticks
  // never re-show the toast for this event.
  await page.clock.fastForward(5 * 60_000)
  await expect(page.getByTestId('notification-toast')).toHaveCount(0)
})

test('a toast auto-dismisses after 15 seconds', async ({ page }) => {
  await createReminder(page, '10:01', 'Drink water')

  await page.clock.fastForward(60_000)
  const toast = page.getByTestId('notification-toast')
  await expect(toast).toBeVisible()

  await page.clock.fastForward(14_000)
  await expect(toast).toBeVisible()
  await page.clock.fastForward(1000)
  await expect(toast).toBeHidden()
})

test('a pomodoro work -> break transition shows a toast', async ({ page }) => {
  const timer = page.getByTestId('pomodoro-timer')
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.clock.fastForward(25 * 60_000)
  await expect(timer).toHaveAttribute('data-phase', 'break')

  const toast = page.getByTestId('notification-toast')
  await expect(toast).toBeVisible()
  await expect(toast).toHaveAttribute('data-kind', 'pomodoroWork')
  await expect(toast).toContainText('Work session complete — time for a break')
  await expect(toast.getByTestId('notification-toast-canvas')).toBeVisible()
})

test('a fired reminder does not replay its toast after a reload', async ({
  page,
}) => {
  await createReminder(page, '10:01', 'Call back')

  await page.clock.fastForward(60_000)
  await expect(page.getByTestId('notification-toast')).toBeVisible()
  await page
    .getByTestId('notification-toast')
    .getByRole('button', { name: 'Dismiss' })
    .click()

  await page.reload()
  await expect(page.getByTestId('pomodoro-timer')).toBeVisible()
  await page.clock.fastForward(60_000)
  await expect(page.getByTestId('notification-toast')).toHaveCount(0)
})
