import { Switch } from '@base-ui/react/switch'
import type { ComponentProps } from 'react'
import { cx } from './cx'

/**
 * Switch (Base UI). The thumb is moved with justify-content instead of a
 * physical translate, so it lands on the correct side in both LTR and RTL.
 */

export function SwitchField({
  className,
  ...props
}: Omit<ComponentProps<typeof Switch.Root>, 'className'> & {
  className?: string
}) {
  return (
    <Switch.Root
      className={cx(
        'inline-flex h-6 w-11 shrink-0 items-center rounded-full bg-[var(--border)] px-0.5 transition-colors',
        'data-[checked]:justify-end data-[checked]:bg-[var(--accent)]',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]',
        'disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <Switch.Thumb className="block size-5 rounded-full bg-white shadow" />
    </Switch.Root>
  )
}

export const SwitchPrimitive = Switch
export default SwitchField
