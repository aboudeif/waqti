import { Slider } from '@base-ui/react/slider'
import type { ComponentProps } from 'react'
import { cx } from './cx'

/**
 * Single-value slider (Base UI). Base UI's value is an array; this wrapper
 * exposes a plain number API. Values are always finite: a non-finite
 * `value` falls back to `min` (or 0), and non-finite values coming back
 * from the slider are never forwarded — so the slider can neither hold
 * nor emit NaN (Base UI derives NaN from an undefined value and reports
 * it back through onValueChange/onValueCommitted).
 */

export interface SliderFieldProps extends Omit<
  ComponentProps<typeof Slider.Root>,
  'value' | 'defaultValue' | 'onValueChange' | 'onValueCommitted' | 'className'
> {
  value: number
  onValueChange?: (value: number) => void
  /** Called when the user releases the thumb / commits a keyboard change. */
  onValueCommitted?: (value: number) => void
  className?: string
}

/** The value if finite, otherwise `fallback`. */
function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback
}

export function SliderField({
  value,
  onValueChange,
  onValueCommitted,
  className,
  ...props
}: SliderFieldProps) {
  const min =
    typeof props.min === 'number' && Number.isFinite(props.min)
      ? props.min
      : 0
  const safeValue = finiteOr(value, min)
  return (
    <span className={cx('flex items-center gap-3', className)}>
      <Slider.Root
        value={[safeValue]}
        onValueChange={(values) => {
          const next = values[0]
          if (Number.isFinite(next)) onValueChange?.(next)
        }}
        onValueCommitted={(values) => {
          const next = values[0]
          if (Number.isFinite(next)) onValueCommitted?.(next)
        }}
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
    </span>
  )
}

export const SliderPrimitive = Slider
export default SliderField
