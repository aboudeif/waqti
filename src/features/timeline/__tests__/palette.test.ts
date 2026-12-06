import { describe, expect, it } from 'vitest'
import { getPaletteColor, PALETTE } from '../palette'

/**
 * Contrast regression test (doc 02 FR-A5): every palette text colour must
 * stay readable against its translucent background in both themes, even
 * where the block sits over the elapsed-time overlay and the highlighted
 * current-hour row. The backgrounds are translucent, so the effective
 * background is the composite of all layers underneath.
 */

type RGB = [number, number, number]

function parseColor(color: string): [number, number, number, number] {
  if (color.startsWith('#')) {
    const h = color.slice(1)
    return [
      parseInt(h.slice(0, 2), 16),
      parseInt(h.slice(2, 4), 16),
      parseInt(h.slice(4, 6), 16),
      1,
    ]
  }
  const m = color.match(/rgba?\(([^)]+)\)/)
  if (!m) throw new Error(`unparsable color: ${color}`)
  const parts = m[1].split(',').map(Number)
  return [parts[0], parts[1], parts[2], parts.length > 3 ? parts[3] : 1]
}

/** Composite a (possibly translucent) foreground over an opaque background. */
function composite(fg: string, bg: RGB): RGB {
  const [r, g, b, a] = parseColor(fg)
  return [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)]
}

function luminance(rgb: RGB): number {
  const f = (v: number): number => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2])
}

function contrastRatio(a: RGB, b: RGB): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

// Timeline grid backgrounds (TimelineView): white / neutral-900.
const GRID_LIGHT: RGB = [255, 255, 255]
const GRID_DARK: RGB = [23, 23, 23]

describe('palette contrast', () => {
  for (const entry of PALETTE) {
    it(`${entry.id} text passes WCAG AA (4.5:1) in both themes`, () => {
      for (const dark of [false, true]) {
        const c = getPaletteColor(entry.id, dark)
        const grid = dark ? GRID_DARK : GRID_LIGHT
        const text = parseColor(c.text).slice(0, 3) as RGB
        // Layers under a block: the grid itself, the current-hour row
        // tint, and the elapsed-time overlay (bg-blue-500/10 light,
        // bg-blue-400/10 dark). Worst case stacks all three.
        const hourTint = dark
          ? composite('rgba(23, 37, 84, 0.4)', grid) // blue-950/40
          : composite('rgba(239, 246, 255, 0.6)', grid) // blue-50/60
        const elapsed = dark
          ? composite('rgba(96, 165, 250, 0.1)', hourTint)
          : composite('rgba(59, 130, 246, 0.1)', hourTint)
        for (const under of [grid, hourTint, elapsed]) {
          const effectiveBg = composite(c.background, under)
          expect(contrastRatio(text, effectiveBg)).toBeGreaterThanOrEqual(
            4.5,
          )
        }
      }
    })
  }
})
