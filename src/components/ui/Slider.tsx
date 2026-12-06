import { Slider } from '@base-ui/react/slider'
import type { ComponentProps } from 'react'
import { cx } from './cx'

/**
 * Single-value slider (Base UI). Base UI's value is an array; this wrapper
 * exposes a plain number API. Value is shown as a percentage when
 * `showValue` is set.
 */

export interface SliderFieldProps extends Omit<
  ComponentProps<typeof Slider.Root>,
  'value' | 'defaultValue' | 'onValueChange' | 'onValueCommitted' | 'className'
> {
  value: number
  onValueChange?: (value: number) => void
  /** Called when the user releases the thumb / commits a keyboard change. */
  onValueCommitted?: (value: number) => void
  showValue?: boolean
  className?: string
}

export function SliderField({
  value,
  onValueChange,
  onValueCommitted,
  showValue,
  className,
  ...props
}: SliderFieldProps) {
  return (
    <span className={cx('flex items-center gap-3', className)}>
      <Slider.Root
        value={[value]}
        onValueChange={(values) => onValueChange?.(values[0] ?? 0)}
        onValueCommitted={(values) => onValueCommitted?.(values[0] ?? 0)}
        {...props}
      >
        <Slider.Control className="flex w-full touch-none items-center py-2 select-none">
          <Slider.Track className="relative h-2 w-full rounded-full bg-[var(--border)]">
            <Slider.Indicator className="absolute h-full rounded-full bg-[var(--accent)]" />
            <Slider.Thumb
              aria-label={props['aria-label'] ?? 'Value'}
              className="block size-5 rounded-full border border-[var(--border)] bg-[var(--surface)] shadow outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            />
          </Slider.Track>
        </Slider.Control>
      </Slider.Root>
      {showValue ? (
        <span className="w-10 shrink-0 text-end text-sm tabular-nums text-[var(--muted)]">
          {Math.round(value * 100)}%
        </span>
      ) : null}
    </span>
  )
}

export const SliderPrimitive = Slider
export default SliderField
