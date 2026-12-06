import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './lib/i18n/i18n'
import { ThemeProvider } from './lib/theme/theme'
import { I18nDirectionProvider } from './lib/i18n/DirectionProvider'
import App from './App.tsx'
import { ensureDefaults, pruneFiredEvents } from './lib/db/db'

// i18n is initialized by src/lib/i18n/i18n.ts (real en/ar resources,
// namespaces, document lang/dir sync). The minimal bootstrap that used to
// live here was replaced by Stream C per its own handoff comment.

// Seed Dexie singleton rows + prune the fired-event log; failures (e.g.
// storage unavailable) must never block boot.
void ensureDefaults().catch(() => undefined)
void pruneFiredEvents().catch(() => undefined)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <I18nDirectionProvider>
        <App />
      </I18nDirectionProvider>
    </ThemeProvider>
  </StrictMode>,
)
