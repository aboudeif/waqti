import { Popover } from '@base-ui/react/popover'
import type { ComponentProps, ReactNode } from 'react'
import { cx } from './cx'

/** Popover primitives (Base UI). Positioning is handled by Base UI/floating-ui. */

export function PopoverRoot(props: ComponentProps<typeof Popover.Root>) {
  return <Popover.Root {...props} />
}

export function PopoverTrigger(props: ComponentProps<typeof Popover.Trigger>) {
  return <Popover.Trigger {...props} />
}

export function PopoverClose(props: ComponentProps<typeof Popover.Close>) {
  return <Popover.Close {...props} />
}

/** Convenience: Portal + Positioner + Popup in one. */
export function PopoverContent({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <Popover.Portal>
      <Popover.Positioner className="z-50 outline-none" sideOffset={6}>
        <Popover.Popup
          className={cx(
            'w-72 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 text-[var(--foreground)] shadow-lg outline-none',
            className,
          )}
        >
          {children}
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  )
}

export function PopoverTitle({
  className,
  ...props
}: Omit<ComponentProps<typeof Popover.Title>, 'className'> & {
  className?: string
}) {
  return (
    <Popover.Title
      className={cx('text-sm font-semibold text-start', className)}
      {...props}
    />
  )
}

export function PopoverDescription({
  className,
  ...props
}: Omit<ComponentProps<typeof Popover.Description>, 'className'> & {
  className?: string
}) {
  return (
    <Popover.Description
      className={cx('mt-1 text-sm text-[var(--muted)] text-start', className)}
      {...props}
    />
  )
}

export const PopoverPrimitive = Popover
export default PopoverRoot
