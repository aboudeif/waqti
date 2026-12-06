import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import type { Activity } from '../../../lib/db/db'
import { epochMsForToday, formatDay } from '../../../lib/time/timeService'
import { TimelineView } from '../TimelineView'

// i18n is not bootstrapped in unit tests (main.tsx is not imported); init an
// empty instance so useTranslation('timeline') returns the English
// defaultValue passed in each t() call.
beforeAll(async () => {
  if (!i18n.isInitialized) {
    await i18n
      .use(initReactI18next)
      .init({
        lng: 'en',
        fallbackLng: 'en',
        ns: ['timeline', 'common'],
        defaultNS: 'common',
        resources: { en: { timeline: {}, common: {} } },
        interpolation: { escapeValue: false },
      })
  }
})

const TZ = 'Africa/Cairo'
// Real "today" (no fake timers: fake timers stall RTL's async queries).
const DAY = epochMsForToday(720, TZ)

function makeActivity(
  id: string,
  title: string,
  startMin: number,
  endMin: number,
  description?: string,
): Activity {
  return {
    id,
    title,
    description,
    startMs: epochMsForToday(startMin, TZ, DAY),
    endMs: epochMsForToday(endMin, TZ, DAY),
    colorId: 'blue',
    createdAt: DAY,
    updatedAt: DAY,
  }
}

const store = vi.hoisted(() => ({ activities: [] as Activity[], seq: 0 }))

vi.mock('../activities', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../activities')>()
  return {
    ...actual,
    loadDayActivities: vi.fn(async () => [...store.activities]),
    createActivity: vi.fn(async (input) => {
      const a: Activity = {
        id: `mock-${++store.seq}`,
        title: input.title,
        description: input.description,
        startMs: input.startMs,
        endMs: input.endMs,
        colorId: input.colorId,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }
      store.activities.push(a)
      return a
    }),
    updateActivity: vi.fn(async (id, patch) => {
      const found = store.activities.find((a) => a.id === id)
      if (!found) return null
      const next: Activity = {
        ...found,
        ...patch,
        description: patch.description ?? found.description,
        updatedAt: Date.now(),
      }
      store.activities = store.activities.map((a) => (a.id === id ? next : a))
      return next
    }),
    deleteActivity: vi.fn(async (id) => {
      store.activities = store.activities.filter((a) => a.id !== id)
    }),
    restoreActivity: vi.fn(async (a: Activity) => {
      store.activities.push(a)
      return a
    }),
  }
})

vi.mock('../../../lib/time/completions', () => ({
  checkActivityCompletions: vi.fn(async () => []),
}))

function mockGridRect(grid: HTMLElement, height = 1440): void {
  vi.spyOn(grid, 'getBoundingClientRect').mockReturnValue({
    top: 0,
    left: 0,
    bottom: height,
    right: 800,
    height,
    width: 800,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  })
}

beforeEach(() => {
  store.activities = []
  store.seq = 0
})

// RTL auto-cleanup does not register when vitest runs with globals: false.
afterEach(() => cleanup())

describe('TimelineView', () => {
  it('renders the 24-hour grid, now-line and elapsed overlay', async () => {
    render(<TimelineView timeZone={TZ} dateMs={DAY} />)
    expect(await screen.findByTestId('timeline-grid')).toBeInTheDocument()
    expect(screen.getByText('00:00')).toBeInTheDocument()
    expect(screen.getByText('23:00')).toBeInTheDocument()
    expect(screen.getByTestId('now-line')).toBeInTheDocument()
    expect(screen.getByTestId('elapsed-overlay')).toBeInTheDocument()
    // The now-line label shows the real current time in Cairo. It lives
    // in the hour-label gutter (see below), not inside the now-line div.
    expect(screen.getByTestId('now-line-label')).toHaveTextContent(
      new Intl.DateTimeFormat('en', {
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
        timeZone: TZ,
      }).format(new Date()),
    )
    expect(screen.getByText(formatDay(DAY, TZ, 'en'))).toBeInTheDocument()
  })

  it('creates an activity by dragging on empty space', async () => {
    const user = userEvent.setup()
    render(<TimelineView timeZone={TZ} dateMs={DAY} />)
    const grid = await screen.findByTestId('timeline-grid')
    mockGridRect(grid)

    fireEvent.pointerDown(grid, { button: 0, pointerId: 1, clientY: 540 }) // 09:00
    fireEvent.pointerMove(grid, { pointerId: 1, clientY: 660 }) // 11:00
    fireEvent.pointerUp(grid, { pointerId: 1, clientY: 660 })

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText(/Duration: 120 minutes/)).toBeInTheDocument()
    await user.type(screen.getByPlaceholderText(/Morning workout/), 'Test activity')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(screen.getByText('Test activity')).toBeInTheDocument())
    expect(screen.getByText('09:00 – 11:00')).toBeInTheDocument()
  })

  it('creates a 30-minute activity on a click without dragging', async () => {
    const user = userEvent.setup()
    render(<TimelineView timeZone={TZ} dateMs={DAY} />)
    const grid = await screen.findByTestId('timeline-grid')
    mockGridRect(grid)

    fireEvent.pointerDown(grid, { button: 0, pointerId: 1, clientY: 480 }) // 08:00
    fireEvent.pointerUp(grid, { pointerId: 1, clientY: 480 })

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText(/Duration: 30 minutes/)).toBeInTheDocument()
    await user.type(screen.getByPlaceholderText(/Morning workout/), 'Quick one')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.getByText('Quick one')).toBeInTheDocument())
  })

  it('edits an activity and deletes it, with undo restoring it', async () => {
    const user = userEvent.setup()
    store.activities = [makeActivity('a1', 'Workout', 540, 660)]
    render(<TimelineView timeZone={TZ} dateMs={DAY} />)
    const block = await screen.findByTestId('activity-block-a1')
    expect(block).toHaveTextContent('Workout')

    // Edit via keyboard: focus + Enter opens the dialog.
    block.focus()
    fireEvent.keyDown(block, { key: 'Enter' })
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    const nameInput = screen.getByDisplayValue('Workout')
    await user.clear(nameInput)
    await user.type(nameInput, 'Workout (updated)')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.getByText('Workout (updated)')).toBeInTheDocument())

    // Delete from the edit dialog.
    const updated = await screen.findByTestId('activity-block-a1')
    updated.focus()
    fireEvent.keyDown(updated, { key: 'Enter' })
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.queryByText('Workout (updated)')).not.toBeInTheDocument())

    // Undo restores it.
    await user.click(screen.getByRole('button', { name: /Undo/ }))
    await waitFor(() => expect(screen.getByText('Workout (updated)')).toBeInTheDocument())
  })

  it('renders overlapping activities side by side and all stay clickable', async () => {
    store.activities = [
      makeActivity('a', 'A', 540, 660),
      makeActivity('b', 'B', 600, 720),
      makeActivity('c', 'C', 630, 690),
    ]
    render(<TimelineView timeZone={TZ} dateMs={DAY} />)
    const a = await screen.findByTestId('activity-block-a')
    const b = await screen.findByTestId('activity-block-b')
    const c = await screen.findByTestId('activity-block-c')

    // The doc example packs into 3 columns.
    expect(a.style.left).toBe('calc(0% + 1px)')
    expect(b.style.left).toContain('33.333')
    expect(c.style.left).toContain('66.666')

    // Every overlapping block is focusable/clickable; selecting C marks it.
    c.focus()
    await waitFor(() => expect(c).toHaveClass('ring-2'))
    b.focus()
    await waitFor(() => expect(b).toHaveClass('ring-2'))
  })

  it('moves a block with the arrow keys', async () => {
    store.activities = [makeActivity('a1', 'Movable', 600, 660)]
    render(<TimelineView timeZone={TZ} dateMs={DAY} />)
    const block = await screen.findByTestId('activity-block-a1')
    block.focus()
    fireEvent.keyDown(block, { key: 'ArrowDown' }) // +5 min
    await waitFor(() => expect(screen.getByText('10:05 – 11:05')).toBeInTheDocument())
  })

  it('shows a midnight-spanning activity with a continuation note', async () => {
    store.activities = [makeActivity('late', 'Night shift', 1380, 1500)]
    render(<TimelineView timeZone={TZ} dateMs={DAY} />)
    const block = await screen.findByTestId('activity-block-late')
    expect(block).toHaveTextContent('23:00 – 01:00')
    expect(block).toHaveTextContent('next day')
  })

  it('labels the time range around now as "Current time"', () => {
    render(<TimelineView timeZone={TZ} dateMs={DAY} />)
    expect(
      screen.getByRole('button', { name: 'Current time' }),
    ).toBeInTheDocument()
    expect(screen.queryByText('Around now')).not.toBeInTheDocument()
  })

  it('shows a 30-minute activity title and time on one compact line', async () => {
    store.activities = [makeActivity('short', 'Standup call', 570, 600)]
    render(<TimelineView timeZone={TZ} dateMs={DAY} />)
    const block = await screen.findByTestId('activity-block-short')
    // Regression: the old overflow-hidden clipped a 30-minute block's
    // title to a ~5px sliver; the label must be allowed to spill below
    // the box instead of being clipped invisible.
    expect(block).not.toHaveClass('overflow-hidden')
    expect(block).toHaveTextContent('Standup call')
    expect(screen.getByText('09:30 – 10:00')).toBeInTheDocument()
  })

  it('still shows the title of a 5-minute activity', async () => {
    store.activities = [makeActivity('tiny', 'Quick call', 600, 605)]
    render(<TimelineView timeZone={TZ} dateMs={DAY} />)
    const block = await screen.findByTestId('activity-block-tiny')
    expect(block).not.toHaveClass('overflow-hidden')
    expect(block).toHaveTextContent('Quick call')
    expect(screen.getByText('10:00 – 10:05')).toBeInTheDocument()
  })

  it('shows title, time and description on a two-hour activity', async () => {
    store.activities = [
      makeActivity('long', 'Deep work block', 720, 840, 'Focus time'),
    ]
    render(<TimelineView timeZone={TZ} dateMs={DAY} />)
    const block = await screen.findByTestId('activity-block-long')
    expect(block).toHaveTextContent('Deep work block')
    expect(screen.getByText('12:00 – 14:00')).toBeInTheDocument()
    expect(block).toHaveTextContent('Focus time')
  })

  it('keeps the elapsed overlay below the activity blocks', async () => {
    store.activities = [makeActivity('a1', 'Workout', 540, 660)]
    render(<TimelineView timeZone={TZ} dateMs={DAY} />)
    const block = await screen.findByTestId('activity-block-a1')
    const overlay = screen.getByTestId('elapsed-overlay')
    // The overlay carries no z-index (paints below the z-10 blocks) and
    // comes before them in DOM order — it must never cover activity text.
    expect(overlay.className).not.toMatch(/z-\d+/)
    expect(block).toHaveClass('z-10')
    expect(
      overlay.compareDocumentPosition(block) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('renders the now-line label in the gutter, not over the blocks', async () => {
    store.activities = [makeActivity('a1', 'Workout', 540, 660)]
    render(<TimelineView timeZone={TZ} dateMs={DAY} />)
    const label = await screen.findByTestId('now-line-label')
    // The label is a sibling of the grid (in the hour-label gutter), so
    // the red chip can never paint over an activity block's text, while
    // the line itself stays above all layers.
    expect(label.closest('[data-testid="timeline-grid"]')).toBeNull()
    expect(screen.getByTestId('now-line')).toHaveTextContent('')
    expect(screen.getByTestId('now-line')).toHaveClass('z-40')
  })

  it('switches activity text to the dark palette when .dark is added', async () => {
    store.activities = [makeActivity('a1', 'Workout', 540, 660)]
    render(<TimelineView timeZone={TZ} dateMs={DAY} />)
    const block = await screen.findByTestId('activity-block-a1')
    expect(block).toHaveStyle({ color: 'rgb(30, 64, 175)' })
    // Regression: the palette used to stay on the light colours when the
    // `.dark` class landed after mount (the boot-time toggle was missed),
    // leaving dark text on a dark background.
    document.documentElement.classList.add('dark')
    try {
      await waitFor(() =>
        expect(block).toHaveStyle({ color: 'rgb(191, 219, 254)' }),
      )
    } finally {
      document.documentElement.classList.remove('dark')
    }
  })
})
