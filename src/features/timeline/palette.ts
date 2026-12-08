/**
 * Activity color palette (doc 02 FR-A5).
 *
 * 8 harmonious, deliberately non-saturated hues. Backgrounds are
 * translucent; each entry carries a per-theme background, border and text
 * color so text stays readable in both light and dark mode.
 */

export interface PaletteColor {
  id: string
  /**
   * i18n key for the colour name under the `timeline` namespace
   * (`timeline.colors.<id>`) — the name is user-facing (swatch tooltip /
   * aria-label), so it must resolve from the locale files, never from a
   * hardcoded English string.
   */
  nameKey: string
  light: { background: string; border: string; text: string }
  dark: { background: string; border: string; text: string }
}

export const PALETTE: PaletteColor[] = [
  {
    id: 'blue',
    nameKey: 'colors.blue',
    light: { background: 'rgba(37, 99, 235, 0.16)', border: 'rgba(37, 99, 235, 0.55)', text: '#1e40af' },
    dark: { background: 'rgba(59, 130, 246, 0.30)', border: 'rgba(96, 165, 250, 0.65)', text: '#bfdbfe' },
  },
  {
    id: 'green',
    nameKey: 'colors.green',
    light: { background: 'rgba(5, 150, 105, 0.16)', border: 'rgba(5, 150, 105, 0.55)', text: '#065f46' },
    dark: { background: 'rgba(16, 185, 129, 0.30)', border: 'rgba(52, 211, 153, 0.65)', text: '#a7f3d0' },
  },
  {
    id: 'amber',
    nameKey: 'colors.amber',
    light: { background: 'rgba(217, 119, 6, 0.18)', border: 'rgba(217, 119, 6, 0.55)', text: '#92400e' },
    dark: { background: 'rgba(245, 158, 11, 0.30)', border: 'rgba(251, 191, 36, 0.65)', text: '#fde68a' },
  },
  {
    id: 'rose',
    nameKey: 'colors.rose',
    light: { background: 'rgba(225, 29, 72, 0.14)', border: 'rgba(225, 29, 72, 0.5)', text: '#9f1239' },
    dark: { background: 'rgba(244, 63, 94, 0.30)', border: 'rgba(251, 113, 133, 0.65)', text: '#fecdd3' },
  },
  {
    id: 'violet',
    nameKey: 'colors.violet',
    light: { background: 'rgba(124, 58, 237, 0.15)', border: 'rgba(124, 58, 237, 0.5)', text: '#5b21b6' },
    dark: { background: 'rgba(139, 92, 246, 0.32)', border: 'rgba(167, 139, 250, 0.65)', text: '#ddd6fe' },
  },
  {
    id: 'teal',
    nameKey: 'colors.teal',
    light: { background: 'rgba(13, 148, 136, 0.16)', border: 'rgba(13, 148, 136, 0.55)', text: '#115e59' },
    dark: { background: 'rgba(20, 184, 166, 0.30)', border: 'rgba(45, 212, 191, 0.65)', text: '#99f6e4' },
  },
  {
    id: 'orange',
    nameKey: 'colors.orange',
    light: { background: 'rgba(234, 88, 12, 0.16)', border: 'rgba(234, 88, 12, 0.55)', text: '#9a3412' },
    dark: { background: 'rgba(249, 115, 22, 0.30)', border: 'rgba(251, 146, 60, 0.65)', text: '#fed7aa' },
  },
  {
    id: 'slate',
    nameKey: 'colors.slate',
    light: { background: 'rgba(71, 85, 105, 0.16)', border: 'rgba(71, 85, 105, 0.55)', text: '#334155' },
    dark: { background: 'rgba(100, 116, 139, 0.35)', border: 'rgba(148, 163, 184, 0.65)', text: '#e2e8f0' },
  },
]

export const DEFAULT_COLOR_ID = 'blue'

export function getPaletteColor(
  colorId: string,
  dark: boolean,
): { background: string; border: string; text: string } {
  const found = PALETTE.find((c) => c.id === colorId) ?? PALETTE[0]
  return dark ? found.dark : found.light
}

export function randomColorId(excludeId?: string): string {
  const pool = excludeId ? PALETTE.filter((c) => c.id !== excludeId) : PALETTE
  const pick = pool[Math.floor(Math.random() * pool.length)]
  return pick?.id ?? DEFAULT_COLOR_ID
}
