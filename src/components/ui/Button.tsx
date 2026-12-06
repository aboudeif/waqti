import { Button as BaseButton } from '@base-ui/react/button'
import type { ComponentProps } from 'react'
import { cx } from './cx'

export type ButtonVariant =
  'default' | 'secondary' | 'outline' | 'ghost' | 'destructive'
export type ButtonSize = 'sm' | 'default' | 'lg' | 'icon'

const VARIANTS: Record<ButtonVariant, string> = {
  default:
    'bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-90',
  secondary:
    'bg-[var(--surface-muted)] text-[var(--foreground)] hover:opacity-90',
  outline:
    'border border-[var(--border)] bg-transparent text-[var(--foreground)] hover:bg-[var(--surface-muted)]',
  ghost:
    'bg-transparent text-[var(--foreground)] hover:bg-[var(--surface-muted)]',
  destructive:
    'bg-red-600 text-white hover:bg-red-700 dark:bg-red-700 dark:hover:bg-red-600',
}

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs',
  default: 'h-9 px-4 text-sm',
  lg: 'h-11 px-5 text-base',
  icon: 'size-9',
}

export interface ButtonProps extends ComponentProps<typeof BaseButton> {
  variant?: ButtonVariant
  size?: ButtonSize
}

export function Button({
  variant = 'default',
  size = 'default',
  className,
  ...props
}: Omit<ButtonProps, 'className'> & { className?: string }) {
  return (
    <BaseButton
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]',
        'disabled:pointer-events-none disabled:opacity-50',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...props}
    />
  )
}

export default Button
