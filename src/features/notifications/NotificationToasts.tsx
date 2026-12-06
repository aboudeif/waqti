import { useEffect, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import {
  dismissToast,
  getToasts,
  subscribeToasts,
  type NotificationToast,
} from './toastStore'
import ToastCanvas from './ToastCanvas'

/**
 * Notification toasts (issue 5). Mount once at the app root (see the mount
 * snippet in the issue-5 handoff — App.tsx is not edited by this change).
 *
 * - Fixed overlay at the bottom inline-end corner; the container is
 *   `pointer-events-none` and each toast re-enables them, so toasts never
 *   block the timeline (or anything else) underneath.
 * - Auto-dismiss is timestamp-based: each toast's timeout is scheduled
 *   from its stored `dismissAtMs` (doc 03 ADR-8), never from a counter.
 * - Messages are translated (`notifications` namespace + `prayer` for the
 *   prayer name); layout uses logical Tailwind classes for RTL, and
 *   light/dark comes from the theme variables via `dark:` classes.
 */

function ToastItem({ toast }: { toast: NotificationToast }) {
  const { t } = useTranslation(['notifications', 'prayer'])

  // Timestamp-based auto-dismiss: delay derived from the stored
  // dismissAtMs, so a toast shown late (e.g. after sleep/wake) still
  // lives exactly its remaining window — never a fixed extra 15 s.
  useEffect(() => {
    const delay = Math.max(0, toast.dismissAtMs - Date.now())
    const id = setTimeout(() => dismissToast(toast.id), delay)
    return () => clearTimeout(id)
  }, [toast.id, toast.dismissAtMs])

  let message: string
  switch (toast.kind) {
    case 'activity':
      message = t('notifications:activityCompleted', { title: toast.title })
      break
    case 'pomodoroWork':
      message = t('notifications:pomodoroWorkCompleted')
      break
    case 'pomodoroBreak':
      message = t('notifications:pomodoroBreakCompleted')
      break
    case 'reminder':
      message = toast.title
        ? t('notifications:reminderDue', { title: toast.title })
        : t('notifications:reminderDueUntitled')
      break
    case 'prayer':
      message = t('notifications:prayerTime', {
        prayer: t(`prayer:${toast.title}`),
      })
      break
  }

  return (
    <div
      role="status"
      data-testid="notification-toast"
      data-kind={toast.kind}
      data-toast-id={toast.id}
      className="pointer-events-auto flex w-80 max-w-[calc(100vw-2rem)] items-center gap-3 rounded-xl border border-neutral-200 bg-white/95 p-3 shadow-lg backdrop-blur dark:border-neutral-700 dark:bg-neutral-900/95"
    >
      <ToastCanvas
        kind={toast.kind}
        firedAtMs={toast.firedAtMs}
        dismissAtMs={toast.dismissAtMs}
      />
      <p className="min-w-0 flex-1 text-sm leading-snug text-neutral-900 dark:text-neutral-100">
        {message}
      </p>
      <button
        type="button"
        onClick={() => dismissToast(toast.id)}
        aria-label={t('notifications:dismiss')}
        title={t('notifications:dismiss')}
        className="shrink-0 rounded-full p-1.5 text-neutral-500 transition hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
      >
        <X className="h-4 w-4" aria-hidden />
      </button>
    </div>
  )
}

export default function NotificationToasts() {
  const toasts = useSyncExternalStore(subscribeToasts, getToasts)

  // The live region stays mounted even with no toasts, so assistive tech
  // picks up toasts as they appear.
  return (
    <div
      data-testid="notification-toasts"
      aria-live="polite"
      className="pointer-events-none fixed bottom-4 end-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col items-end gap-2"
    >
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} />
      ))}
    </div>
  )
}
