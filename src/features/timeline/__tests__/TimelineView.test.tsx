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

function makeActivity(id: string, title: string, startMin: number, endMin: number): Activity {
  return {
    id,
    title,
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
    // The now-line label shows the real current time in Cairo.
    expect(screen.getByTestId('now-line')).toHaveTextContent(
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
})
