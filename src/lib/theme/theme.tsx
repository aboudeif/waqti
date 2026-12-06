import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

export type ThemePreference = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

const THEME_STORAGE_KEY = 'waqti:theme'

export const THEME_PREFERENCES: ThemePreference[] = ['light', 'dark', 'system']

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system'
}

export function resolveTheme(
  preference: ThemePreference,
  prefersDark: boolean,
): ResolvedTheme {
  if (preference === 'system') return prefersDark ? 'dark' : 'light'
  return preference
}

function readStoredTheme(): ThemePreference {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY)
    if (isThemePreference(stored)) return stored
  } catch {
    // Storage unavailable — fall through to the default.
  }
  return 'light'
}

function prefersDarkScheme(): boolean {
  if (
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function'
  ) {
    return false
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

export interface ThemeContextValue {
  /** The user's preference: light, dark, or follow the OS. */
  theme: ThemePreference
  /** The theme actually applied after resolving 'system'. */
  resolvedTheme: ResolvedTheme
  setTheme: (theme: ThemePreference) => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

export interface ThemeProviderProps {
  children: ReactNode
  /** Optional initial preference (e.g. from persisted settings). Defaults to localStorage / 'light'. */
  initialTheme?: ThemePreference
  /** Called whenever the preference changes (e.g. so App can persist it via saveSettings). */
  onThemeChange?: (theme: ThemePreference) => void
}

/**
 * Owns the `.dark` class on <html> (Tailwind v4 class strategy, see
 * index.css) and the `waqti:theme` localStorage mirror. The Dexie settings
 * row is the source of truth after boot (doc 03 §3); this provider only
 * mirrors the small preference so the theme applies before Dexie loads.
 */
export function ThemeProvider({
  children,
  initialTheme,
  onThemeChange,
}: ThemeProviderProps) {
  const [theme, setThemeState] = useState<ThemePreference>(
    () => initialTheme ?? readStoredTheme(),
  )
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    prefersDarkScheme(),
  )

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function'
    )
      return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (event: MediaQueryListEvent) =>
      setSystemDark(event.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const resolvedTheme = resolveTheme(theme, systemDark)

  useEffect(() => {
    if (typeof document === 'undefined') return
    document.documentElement.classList.toggle('dark', resolvedTheme === 'dark')
    document.documentElement.dataset.theme = resolvedTheme
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme)
    } catch {
      // Storage unavailable — the class still applies for this session.
    }
  }, [theme, resolvedTheme])

  const setTheme = useCallback(
    (next: ThemePreference) => {
      setThemeState(next)
      onThemeChange?.(next)
    },
    [onThemeChange],
  )

  const value = useMemo<ThemeContextValue>(
    () => ({ theme, resolvedTheme, setTheme }),
    [theme, resolvedTheme, setTheme],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext)
  if (!ctx) {
    throw new Error('useTheme must be used inside <ThemeProvider>')
  }
  return ctx
}
