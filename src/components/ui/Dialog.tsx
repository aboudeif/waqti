import { Dialog } from '@base-ui/react/dialog'
import type { ComponentProps, ReactNode } from 'react'
import { cx } from './cx'

/**
 * Dialog primitives (Base UI). Logical classes only — the popup is centred
 * with inset-inline-start + a direction-aware translate so it stays
 * centred in both LTR and RTL.
 *
 * Backdrop and popup both carry z-50: they render through a portal into
 * <body> with no z-index of their own, while the timeline layers use
 * z-10 (blocks) up to z-40 (now-line) in the same root stacking context —
 * without an explicit z-index the shaded blocks and the now-line painted
 * straight over the dialog.
 */

export function DialogRoot(props: ComponentProps<typeof Dialog.Root>) {
  return <Dialog.Root {...props} />
}

export function DialogTrigger(props: ComponentProps<typeof Dialog.Trigger>) {
  return <Dialog.Trigger {...props} />
}

export function DialogBackdrop({
  className,
  ...props
}: Omit<ComponentProps<typeof Dialog.Backdrop>, 'className'> & {
  className?: string
}) {
  return (
    <Dialog.Backdrop
      className={cx(
        'fixed inset-0 z-50 bg-black/50 transition-opacity',
        className,
      )}
      {...props}
    />
  )
}

export function DialogPopup({
  className,
  ...props
}: Omit<ComponentProps<typeof Dialog.Popup>, 'className'> & {
  className?: string
}) {
  return (
    <Dialog.Popup
      className={cx(
        'fixed start-1/2 top-1/2 z-50 max-h-[85dvh] w-full max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto',
        'rounded-lg border border-[var(--border)] bg-[var(--surface)] p-6 text-[var(--foreground)] shadow-lg',
        'outline-none rtl:translate-x-1/2',
        className,
      )}
      {...props}
    />
  )
}

export function DialogTitle({
  className,
  ...props
}: Omit<ComponentProps<typeof Dialog.Title>, 'className'> & {
  className?: string
}) {
  return (
    <Dialog.Title
      className={cx('text-lg font-semibold text-start', className)}
      {...props}
    />
  )
}

export function DialogDescription({
  className,
  ...props
}: Omit<ComponentProps<typeof Dialog.Description>, 'className'> & {
  className?: string
}) {
  return (
    <Dialog.Description
      className={cx('mt-1 text-sm text-[var(--muted)] text-start', className)}
      {...props}
    />
  )
}

export function DialogClose(props: ComponentProps<typeof Dialog.Close>) {
  return <Dialog.Close {...props} />
}

/** Convenience: Portal + Backdrop + Popup in one, for controlled dialogs. */
export function DialogContent({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <Dialog.Portal>
      <DialogBackdrop />
      <DialogPopup className={className}>{children}</DialogPopup>
    </Dialog.Portal>
  )
}

export function DialogHeader({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cx('mb-4 flex flex-col gap-1', className)}>{children}</div>
  )
}

export function DialogFooter({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <div
      className={cx(
        'mt-6 flex flex-wrap items-center justify-end gap-2',
        className,
      )}
    >
      {children}
    </div>
  )
}

export const DialogPrimitive = Dialog
export default DialogRoot
