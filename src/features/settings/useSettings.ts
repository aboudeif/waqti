import { useCallback, useEffect, useState } from 'react'
import { DEFAULT_SETTINGS, type Settings } from '../../lib/db/db'
import { setLanguage } from '../../lib/i18n/i18n'
import {
  loadSettings,
  persistSettings,
  type SettingsPatch,
} from './settingsStore'

export interface UseSettingsResult {
  settings: Settings
  loading: boolean
  /** Persist a patch (Dexie + localStorage mirror) and update local state. */
  update: (patch: SettingsPatch) => Promise<Settings>
}

/**
 * React hook over the settings store. Language changes also switch
 * i18next immediately (document lang/dir follow via the i18n module).
 */
export function useSettings(): UseSettingsResult {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    loadSettings()
      .then((loaded) => {
        if (!alive) return
        setSettings(loaded)
        setLoading(false)
      })
      .catch(() => {
        if (!alive) return
        setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [])

  const update = useCallback(async (patch: SettingsPatch) => {
    const next = await persistSettings(patch)
    setSettings(next)
    if (patch.language) {
      await setLanguage(patch.language)
    }
    return next
  }, [])

  return { settings, loading, update }
}
