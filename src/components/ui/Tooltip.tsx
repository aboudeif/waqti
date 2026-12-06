import { Tooltip } from '@base-ui/react/tooltip'
import type { ComponentProps, ReactNode } from 'react'
import { cx } from './cx'

/**
 * Tooltip primitives (Base UI). The popup uses inverted theme colours so it
 * reads in both light and dark mode.
 */

export function TooltipProvider(
  props: ComponentProps<typeof Tooltip.Provider>,
) {
  return <Tooltip.Provider {...props} />
}

export function TooltipRoot(props: ComponentProps<typeof Tooltip.Root>) {
  return <Tooltip.Root {...props} />
}

export function TooltipTrigger(props: ComponentProps<typeof Tooltip.Trigger>) {
  return <Tooltip.Trigger {...props} />
}

/** Convenience: Portal + Positioner + Popup in one. */
export function TooltipContent({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <Tooltip.Portal>
      <Tooltip.Positioner className="z-50" sideOffset={6}>
        <Tooltip.Popup
          className={cx(
            'max-w-xs rounded-md bg-[var(--foreground)] px-2.5 py-1.5 text-xs text-[var(--background)] shadow-lg',
            className,
          )}
        >
          {children}
        </Tooltip.Popup>
      </Tooltip.Positioner>
    </Tooltip.Portal>
  )
}

export const TooltipPrimitive = Tooltip
export default TooltipRoot
