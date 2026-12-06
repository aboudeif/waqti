import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  dismissToast,
  getToasts,
  resetToastStore,
  showToast,
  subscribeToasts,
  TOAST_DURATION_MS,
} from '../toastStore'

describe('toastStore', () => {
  beforeEach(() => {
    resetToastStore()
  })

  it('shows a toast with a 15 s timestamp-based dismiss window', () => {
    const firedAtMs = 1_769_000_000_000
    const toast = showToast({
      id: 'activity:abc:123',
      kind: 'activity',
      title: 'Morning workout',
      firedAtMs,
    })
    expect(toast).not.toBeNull()
    expect(toast?.firedAtMs).toBe(firedAtMs)
    expect(toast?.dismissAtMs).toBe(firedAtMs + TOAST_DURATION_MS)
    expect(TOAST_DURATION_MS).toBe(15_000)
    expect(getToasts()).toHaveLength(1)
  })

  it('defaults firedAtMs to now when not given', () => {
    const before = Date.now()
    const toast = showToast({ id: 'reminder:x:1', kind: 'reminder' })
    expect(toast?.firedAtMs).toBeGreaterThanOrEqual(before)
    expect(toast?.dismissAtMs).toBe((toast?.firedAtMs ?? 0) + 15_000)
    expect(toast?.title).toBe('')
  })

  it('never shows a duplicate toast for one fired-event id', () => {
    showToast({ id: 'pomodoro:singleton:999', kind: 'pomodoroWork' })
    const dup = showToast({
      id: 'pomodoro:singleton:999',
      kind: 'pomodoroWork',
    })
    expect(dup).toBeNull()
    expect(getToasts()).toHaveLength(1)
  })

  it('does not re-show a toast for an id after it was dismissed', () => {
    showToast({ id: 'prayer:fajr:555', kind: 'prayer', title: 'fajr' })
    dismissToast('prayer:fajr:555')
    expect(getToasts()).toHaveLength(0)
    expect(
      showToast({ id: 'prayer:fajr:555', kind: 'prayer', title: 'fajr' }),
    ).toBeNull()
    expect(getToasts()).toHaveLength(0)
  })

  it('dismissToast removes only that toast and ignores unknown ids', () => {
    showToast({ id: 'a:1', kind: 'activity', title: 'A' })
    showToast({ id: 'b:2', kind: 'reminder', title: 'B' })
    dismissToast('nope')
    expect(getToasts()).toHaveLength(2)
    dismissToast('a:1')
    expect(getToasts().map((t) => t.id)).toEqual(['b:2'])
  })

  it('notifies subscribers on show and dismiss', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeToasts(listener)
    showToast({ id: 'a:1', kind: 'activity' })
    expect(listener).toHaveBeenCalledTimes(1)
    dismissToast('a:1')
    expect(listener).toHaveBeenCalledTimes(2)
    unsubscribe()
    showToast({ id: 'b:2', kind: 'reminder' })
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('reset clears toasts and the seen-id set', () => {
    showToast({ id: 'a:1', kind: 'activity' })
    resetToastStore()
    expect(getToasts()).toHaveLength(0)
    expect(showToast({ id: 'a:1', kind: 'activity' })).not.toBeNull()
  })
})
