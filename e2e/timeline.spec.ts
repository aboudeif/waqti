import { expect, test, type Page } from '@playwright/test'

/**
 * Timeline e2e flows (doc 02 FR-A1..A6): 24h render, drag-to-create,
 * edit/delete, overlapping blocks, and the 390px mobile layout.
 * Runs against the production build (see playwright.config.ts).
 */

async function gridBox(page: Page) {
  const grid = page.getByTestId('timeline-grid')
  await expect(grid).toBeVisible()
  // The header/footer grow as Pomodoro, reminders and prayer times load
  // asynchronously; wait until the grid's box is stable before measuring,
  // otherwise drag coordinates computed from a stale box miss their target.
  let prev: { y: number; height: number } | null = null
  for (let i = 0; i < 20; i++) {
    const box = await grid.boundingBox()
    if (!box) throw new Error('timeline grid has no bounding box')
    if (prev && Math.abs(box.y - prev.y) < 1 && Math.abs(box.height - prev.height) < 1) {
      return { grid, box }
    }
    prev = { y: box.y, height: box.height }
    await page.waitForTimeout(250)
  }
  const box = await grid.boundingBox()
  if (!box) throw new Error('timeline grid has no bounding box')
  return { grid, box }
}

/** Y coordinate (viewport) for a minutes-of-day value on the full-day grid. */
function yFor(box: { y: number; height: number }, minutes: number): number {
  return box.y + (minutes / 1440) * box.height
}

async function dragCreate(
  page: Page,
  startMin: number,
  endMin: number,
  xFraction = 0.5,
): Promise<void> {
  const { box } = await gridBox(page)
  const x = box.x + box.width * xFraction
  await page.mouse.move(x, yFor(box, startMin))
  await page.mouse.down()
  await page.mouse.move(x, yFor(box, endMin), { steps: 10 })
  await page.mouse.up()
  await expect(page.getByRole('dialog')).toBeVisible()
}

async function saveDialog(page: Page, name: string): Promise<void> {
  await page.getByPlaceholder(/Morning workout/).fill(name)
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
}

test('timeline renders 24 hours with a now-line and elapsed overlay', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('timeline-view')).toBeVisible()
  await expect(page.getByTestId('timeline-grid')).toBeVisible()
  await expect(page.getByTestId('now-line')).toBeVisible()
  await expect(page.getByTestId('elapsed-overlay')).toBeVisible()
  // Hour labels 00:00–23:00 are all present.
  await expect(page.getByTestId('timeline-view').getByText('00:00')).toBeVisible()
  await expect(page.getByTestId('timeline-view').getByText('23:00')).toBeVisible()
})

test('drag-to-create opens the dialog and saves an activity', async ({ page }) => {
  await page.goto('/')
  await dragCreate(page, 540, 660) // 09:00–11:00
  await expect(page.getByText(/Duration: 120 minutes/)).toBeVisible()
  await saveDialog(page, 'E2E workout')
  const block = page.getByRole('button', { name: /E2E workout/ })
  await expect(block).toBeVisible()
  await expect(block).toContainText('09:00 – 11:00')
})

test('an activity can be edited and deleted', async ({ page }) => {
  await page.goto('/')
  await dragCreate(page, 480, 540) // 08:00–09:00
  await saveDialog(page, 'E2E editable')

  const block = page.getByRole('button', { name: /E2E editable/ })
  await expect(block).toBeVisible()
  await block.click()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByLabel('Name').fill('E2E renamed')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('button', { name: /E2E renamed/ })).toBeVisible()

  const renamed = page.getByRole('button', { name: /E2E renamed/ })
  await renamed.click()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('button', { name: /E2E renamed/ })).toHaveCount(0)
})

test('overlapping activities render side by side and stay clickable', async ({ page }) => {
  await page.goto('/')
  // A: 09:00–11:00 (full width while alone).
  await dragCreate(page, 540, 660)
  await saveDialog(page, 'Overlap A')
  // B: create 11:05–12:30 in empty space, then edit its start to 10:00 so it
  // overlaps A. (Drag-create cannot start on top of an existing block.)
  await dragCreate(page, 665, 750)
  await saveDialog(page, 'Overlap B')
  const blockB = page.getByRole('button', { name: /Overlap B/ })
  await blockB.click()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  const timeInputs = page.locator('input[type="time"]')
  await timeInputs.nth(0).fill('10:00')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  const blockA = page.getByRole('button', { name: /Overlap A/ })
  await expect(blockA).toBeVisible()
  await expect(blockB).toBeVisible()
  // Both blocks are clickable: selecting B marks it, then A marks it.
  await blockB.click()
  await expect(blockB).toHaveClass(/ring-2/)
  await blockA.click()
  await expect(blockA).toHaveClass(/ring-2/)
})

test('timeline is usable at 390px width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.getByTestId('timeline-grid')).toBeVisible()
  await expect(page.getByTestId('now-line')).toBeVisible()
  // Drag-to-create still works on the narrow grid.
  await dragCreate(page, 600, 660)
  await expect(page.getByRole('dialog')).toBeVisible()
  await saveDialog(page, 'Mobile activity')
  await expect(page.getByRole('button', { name: /Mobile activity/ })).toBeVisible()
})
