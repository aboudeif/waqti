import { useEffect, useRef } from 'react'
import { useReducedMotion } from '../../lib/theme/useReducedMotion'
import type { ToastKind } from './toastStore'

export const TOAST_CANVAS_SIZE = 48

/** One muted, category-coloured hue per notification kind. */
const KIND_COLORS: Record<ToastKind, string> = {
  activity: '#16a34a',
  pomodoroWork: '#ea580c',
  pomodoroBreak: '#0284c7',
  reminder: '#d97706',
  prayer: '#7c3aed',
}

export interface ToastCanvasProps {
  kind: ToastKind
  firedAtMs: number
  dismissAtMs: number
}

/**
 * Small canvas visual for a notification toast (issue 5): a progress ring
 * that sweeps over the 15 s auto-dismiss window, with a checkmark in the
 * kind colour. Dependency-free 2D canvas, ~48px, in the app's minimalist
 * style. Under `prefers-reduced-motion` it renders a single static frame
 * (full ring + checkmark) instead of animating.
 *
 * The canvas is decorative — the toast text carries the message — so it is
 * hidden from assistive tech. When no 2D context exists (e.g. jsdom in
 * tests) the element still renders and drawing is skipped.
 */
export default function ToastCanvas({
  kind,
  firedAtMs,
  dismissAtMs,
}: ToastCanvasProps) {
  const ref = useRef<HTMLCanvasElement | null>(null)
  const reducedMotion = useReducedMotion()
  const color = KIND_COLORS[kind]

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
    const size = TOAST_CANVAS_SIZE
    canvas.width = size * dpr
    canvas.height = size * dpr
    ctx.scale(dpr, dpr)

    const draw = (progress: number) => {
      const cx = size / 2
      const cy = size / 2
      const r = 19
      ctx.clearRect(0, 0, size, size)
      // Track ring.
      ctx.beginPath()
      ctx.arc(cx, cy, r, 0, Math.PI * 2)
      ctx.strokeStyle = 'rgba(128, 128, 128, 0.35)'
      ctx.lineWidth = 2.5
      ctx.stroke()
      // Progress arc, sweeping as the auto-dismiss window elapses.
      ctx.beginPath()
      ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress)
      ctx.strokeStyle = color
      ctx.lineWidth = 2.5
      ctx.lineCap = 'round'
      ctx.stroke()
      // Checkmark.
      ctx.beginPath()
      ctx.moveTo(cx - 8, cy + 0.5)
      ctx.lineTo(cx - 2.5, cy + 6)
      ctx.lineTo(cx + 9, cy - 6)
      ctx.strokeStyle = color
      ctx.lineWidth = 3
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.stroke()
    }

    if (reducedMotion) {
      draw(1)
      return
    }
    let raf = 0
    const tick = () => {
      const total = Math.max(1, dismissAtMs - firedAtMs)
      const progress = Math.min(
        1,
        Math.max(0, (Date.now() - firedAtMs) / total),
      )
      draw(progress)
      if (progress < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [color, firedAtMs, dismissAtMs, reducedMotion])

  return (
    <canvas
      ref={ref}
      width={TOAST_CANVAS_SIZE}
      height={TOAST_CANVAS_SIZE}
      className="h-12 w-12 shrink-0"
      aria-hidden="true"
      data-testid="notification-toast-canvas"
    />
  )
}
