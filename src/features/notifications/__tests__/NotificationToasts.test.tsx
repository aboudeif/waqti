import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import NotificationToasts from '../NotificationToasts'
import {
  getToasts,
  resetToastStore,
  showToast,
  TOAST_DURATION_MS,
} from '../toastStore'
import i18n from '../../../lib/i18n/i18n'

describe('NotificationToasts', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-06T10:00:00+02:00'))
    resetToastStore()
  })

  afterEach(async () => {
    cleanup()
    vi.useRealTimers()
    await i18n.changeLanguage('en')
  })

  it('shows a translated toast with a canvas when an event fires', () => {
    render(<NotificationToasts />)
    act(() => {
      showToast({
        id: 'activity:abc:29499999',
        kind: 'activity',
        title: 'Morning workout',
      })
    })
    const toast = screen.getByTestId('notification-toast')
    expect(toast).toHaveAttribute('data-kind', 'activity')
    expect(toast).toHaveTextContent('Activity completed: Morning workout')
    expect(
      within(toast).getByTestId('notification-toast-canvas'),
    ).toBeInTheDocument()
    expect(
      within(toast).getByRole('button', { name: 'Dismiss' }),
    ).toBeInTheDocument()
  })

  it('translates the message and prayer name in Arabic', async () => {
    await i18n.changeLanguage('ar')
    render(<NotificationToasts />)
    act(() => {
      showToast({ id: 'prayer:fajr:1', kind: 'prayer', title: 'fajr' })
      showToast({ id: 'reminder:x:2', kind: 'reminder', title: 'اشرب الماء' })
    })
    const toasts = screen.getAllByTestId('notification-toast')
    expect(toasts).toHaveLength(2)
    expect(toasts[0]).toHaveTextContent('حان وقت الفجر')
    expect(toasts[1]).toHaveTextContent('تذكير: اشرب الماء')
  })

  it('shows the pomodoro transition messages', () => {
    render(<NotificationToasts />)
    act(() => {
      showToast({ id: 'pomodoro:singleton:1', kind: 'pomodoroWork' })
      showToast({ id: 'pomodoro:singleton:2', kind: 'pomodoroBreak' })
    })
    const toasts = screen.getAllByTestId('notification-toast')
    expect(toasts[0]).toHaveTextContent(
      'Work session complete — time for a break',
    )
    expect(toasts[1]).toHaveTextContent('Break over — time to get back to work')
  })

  it('auto-dismisses after 15 s (fake timers) and not before', () => {
    render(<NotificationToasts />)
    act(() => {
      showToast({ id: 'reminder:x:1', kind: 'reminder', title: 'Stand up' })
    })
    expect(screen.getByTestId('notification-toast')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(TOAST_DURATION_MS - 1000)
    })
    expect(screen.getByTestId('notification-toast')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(screen.queryByTestId('notification-toast')).not.toBeInTheDocument()
    expect(getToasts()).toHaveLength(0)
  })

  it('dismisses a toast immediately when its window already elapsed', () => {
    render(<NotificationToasts />)
    act(() => {
      // Fired 20 s ago: dismissAtMs is already in the past.
      showToast({
        id: 'activity:old:1',
        kind: 'activity',
        title: 'Late one',
        firedAtMs: Date.now() - 20_000,
      })
    })
    expect(screen.getByTestId('notification-toast')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(0)
    })
    expect(screen.queryByTestId('notification-toast')).not.toBeInTheDocument()
  })

  it('manual dismiss removes the toast and it never comes back', () => {
    render(<NotificationToasts />)
    act(() => {
      showToast({ id: 'reminder:x:1', kind: 'reminder', title: 'Call back' })
    })
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByTestId('notification-toast')).not.toBeInTheDocument()
    // A replayed firing for the same event stays silent.
    act(() => {
      showToast({ id: 'reminder:x:1', kind: 'reminder', title: 'Call back' })
    })
    expect(screen.queryByTestId('notification-toast')).not.toBeInTheDocument()
  })

  it('renders only one toast when the same event fires twice', () => {
    render(<NotificationToasts />)
    act(() => {
      showToast({ id: 'activity:dup:1', kind: 'activity', title: 'Gym' })
      showToast({ id: 'activity:dup:1', kind: 'activity', title: 'Gym' })
    })
    expect(screen.getAllByTestId('notification-toast')).toHaveLength(1)
  })

  it('renders the fixed overlay container even with no toasts', () => {
    const { container } = render(<NotificationToasts />)
    const region = screen.getByTestId('notification-toasts')
    expect(region).toHaveAttribute('aria-live', 'polite')
    expect(region.className).toContain('pointer-events-none')
    expect(region.className).toContain('fixed')
    expect(
      container.querySelector('[data-testid="notification-toast"]'),
    ).toBeNull()
  })
})
