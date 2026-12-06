import { Select } from '@base-ui/react/select'
import { Check, ChevronDown } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { cx } from './cx'

/**
 * Select primitives (Base UI). Single-value string select.
 * Usage:
 *   <SelectRoot value={v} onValueChange={setV}>
 *     <SelectTrigger aria-label="…"><SelectValue placeholder="…" /></SelectTrigger>
 *     <SelectContent>
 *       <SelectItem value="a">A</SelectItem>
 *     </SelectContent>
 *   </SelectRoot>
 * NOTE: Base UI's Select.Value falls back to the raw value string until
 * the popup has mounted, so pass a label formatter when values are ids:
 *   <SelectValue>{(value) => labels[value] ?? value}</SelectValue>
 * The trigger has role="combobox" (not "button").
 */

export function SelectRoot(
  props: ComponentProps<typeof Select.Root<string, false>>,
) {
  return <Select.Root {...props} />
}

export function SelectTrigger({
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof Select.Trigger>, 'className'> & {
  className?: string
}) {
  return (
    <Select.Trigger
      className={cx(
        'flex h-9 w-full items-center justify-between gap-2 rounded-md border border-[var(--border)]',
        'bg-[var(--surface)] px-3 py-2 text-sm text-[var(--foreground)]',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]',
        'disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
        className,
      )}
      {...props}
    >
      {children}
      <Select.Icon className="text-[var(--muted)]">
        <ChevronDown aria-hidden="true" />
      </Select.Icon>
    </Select.Trigger>
  )
}

export function SelectValue(props: ComponentProps<typeof Select.Value>) {
  return <Select.Value {...props} />
}

/** Convenience: Portal + Positioner + Popup + List in one. */
export function SelectContent({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <Select.Portal>
      <Select.Positioner className="z-50 outline-none" sideOffset={4}>
        <Select.Popup
          className={cx(
            'max-h-72 min-w-40 overflow-y-auto rounded-md border border-[var(--border)]',
            'bg-[var(--surface)] p-1 text-[var(--foreground)] shadow-lg outline-none',
            className,
          )}
        >
          <Select.List>{children}</Select.List>
        </Select.Popup>
      </Select.Positioner>
    </Select.Portal>
  )
}

export function SelectItem({
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof Select.Item>, 'className'> & {
  className?: string
}) {
  return (
    <Select.Item
      className={cx(
        'flex cursor-default items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-sm outline-none',
        'data-[highlighted]:bg-[var(--surface-muted)] data-[disabled]:opacity-50',
        className,
      )}
      {...props}
    >
      <Select.ItemText>{children}</Select.ItemText>
      <Select.ItemIndicator className="text-[var(--accent)]">
        <Check aria-hidden="true" className="size-4" />
      </Select.ItemIndicator>
    </Select.Item>
  )
}

export function SelectLabel({
  className,
  ...props
}: Omit<ComponentProps<typeof Select.Label>, 'className'> & {
  className?: string
}) {
  return (
    <Select.Label
      className={cx(
        'px-2 py-1.5 text-xs font-medium text-[var(--muted)]',
        className,
      )}
      {...props}
    />
  )
}

export function SelectGroup(props: ComponentProps<typeof Select.Group>) {
  return <Select.Group {...props} />
}

export const SelectPrimitive = Select
export default SelectRoot
