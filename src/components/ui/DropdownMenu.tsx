import { Menu } from '@base-ui/react/menu'
import type { ComponentProps, ReactNode } from 'react'
import { cx } from './cx'

/**
 * Dropdown menu primitives (Base UI Menu). Logical classes only.
 * Usage:
 *   <DropdownMenu>
 *     <DropdownMenuTrigger>…</DropdownMenuTrigger>
 *     <DropdownMenuContent>
 *       <DropdownMenuItem onClick={…}>…</DropdownMenuItem>
 *     </DropdownMenuContent>
 *   </DropdownMenu>
 */

export function DropdownMenu(props: ComponentProps<typeof Menu.Root>) {
  return <Menu.Root {...props} />
}

export function DropdownMenuTrigger(
  props: ComponentProps<typeof Menu.Trigger>,
) {
  return <Menu.Trigger {...props} />
}

/** Convenience: Portal + Positioner + Popup in one. */
export function DropdownMenuContent({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <Menu.Portal>
      <Menu.Positioner
        className="z-50 outline-none"
        sideOffset={4}
        align="start"
      >
        <Menu.Popup
          className={cx(
            'min-w-44 overflow-y-auto rounded-md border border-[var(--border)] bg-[var(--surface)] p-1',
            'text-[var(--foreground)] shadow-lg outline-none',
            className,
          )}
        >
          {children}
        </Menu.Popup>
      </Menu.Positioner>
    </Menu.Portal>
  )
}

export function DropdownMenuItem({
  className,
  ...props
}: Omit<ComponentProps<typeof Menu.Item>, 'className'> & {
  className?: string
}) {
  return (
    <Menu.Item
      className={cx(
        'flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none',
        'data-[highlighted]:bg-[var(--surface-muted)] data-[disabled]:opacity-50',
        className,
      )}
      {...props}
    />
  )
}

export function DropdownMenuLabel({
  className,
  ...props
}: Omit<ComponentProps<typeof Menu.GroupLabel>, 'className'> & {
  className?: string
}) {
  return (
    <Menu.GroupLabel
      className={cx(
        'px-2 py-1.5 text-xs font-medium text-[var(--muted)]',
        className,
      )}
      {...props}
    />
  )
}

export function DropdownMenuSeparator({
  className,
  ...props
}: Omit<ComponentProps<typeof Menu.Separator>, 'className'> & {
  className?: string
}) {
  return (
    <Menu.Separator
      className={cx('mx-2 my-1 h-px bg-[var(--border)]', className)}
      {...props}
    />
  )
}

export function DropdownMenuGroup(props: ComponentProps<typeof Menu.Group>) {
  return <Menu.Group {...props} />
}

export const DropdownMenuPrimitive = Menu
export default DropdownMenu
