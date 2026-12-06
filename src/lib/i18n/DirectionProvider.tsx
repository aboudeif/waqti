import { DirectionProvider } from '@base-ui/react/direction-provider'
import { useTranslation } from 'react-i18next'
import type { ReactNode } from 'react'
import './i18n'

/**
 * Wraps the app in Base UI's DirectionProvider so portals, menus and
 * focus behaviour follow the active document direction (doc 03 §8).
 * The direction tracks i18n.language and updates live on language change.
 */
export function I18nDirectionProvider({ children }: { children: ReactNode }) {
  const { i18n } = useTranslation()
  const dir = i18n.dir()
  return (
    <DirectionProvider direction={dir === 'rtl' ? 'rtl' : 'ltr'}>
      {children}
    </DirectionProvider>
  )
}
