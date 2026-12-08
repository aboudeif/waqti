import { useTranslation } from 'react-i18next';
import { Volume2, VolumeX, X } from 'lucide-react';
import { audioEngine } from '../audio/audioEngine';
import type { AudioCategory } from '../audio/sounds';
import {
  BREAK_DURATION_OPTIONS,
  WORK_DURATION_OPTIONS,
} from './pomodoroLogic';

export interface PomodoroSettingsValues {
  workMinutes: number;
  breakMinutes: 5 | 10;
  autoTransition: boolean;
  pomodoroWorkVolume: number; // 0..1
  pomodoroBreakVolume: number; // 0..1
  muted: boolean;
}

interface PomodoroSettingsProps {
  values: PomodoroSettingsValues;
  onChange: (patch: Partial<PomodoroSettingsValues>) => void;
  onClose: () => void;
}

/**
 * Pomodoro settings panel (doc 02 FR-B4): work duration, break 5/10,
 * auto-transition, per-category sound volumes with preview, global mute.
 * Rendered as a small popover by PomodoroTimer; all labels are icon + text
 * so the panel stays usable before the shell wires i18n (defaultValue).
 */
export default function PomodoroSettings({
  values,
  onChange,
  onClose,
}: PomodoroSettingsProps) {
  const { t } = useTranslation('pomodoro');

  const volumeRow = (
    label: string,
    value: number,
    category: AudioCategory,
    key: 'pomodoroWorkVolume' | 'pomodoroBreakVolume',
  ) => (
    <label className="flex items-center gap-2 text-xs">
      <span className="w-24 shrink-0 text-neutral-600 dark:text-neutral-300">
        {label}
      </span>
      <input
        type="range"
        min={0}
        max={100}
        value={Math.round(value * 100)}
        onChange={(e) =>
          onChange({ [key]: Number(e.target.value) / 100 } as Partial<PomodoroSettingsValues>)
        }
        className="h-1 w-full cursor-pointer accent-orange-500"
        aria-label={label}
      />
      <button
        type="button"
        onClick={() => void audioEngine.play(category)}
        className="rounded-full p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
        title={t('previewSound', { defaultValue: 'Preview sound' })}
        aria-label={`${t('previewSound', { defaultValue: 'Preview sound' })}: ${label}`}
      >
        <Volume2 className="h-3.5 w-3.5" aria-hidden />
      </button>
    </label>
  );

  return (
    <div
      role="dialog"
      aria-label={t('settingsTitle', { defaultValue: 'Pomodoro settings' })}
      className="absolute start-0 top-full z-20 mt-2 w-72 rounded-xl border border-neutral-200 bg-white/90 p-3 shadow-lg backdrop-blur-md dark:border-neutral-700 dark:bg-neutral-900/90"
    >
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
          {t('settingsTitle', { defaultValue: 'Pomodoro settings' })}
        </h3>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full px-2 py-0.5 text-xs text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          aria-label={t('close', { defaultValue: 'Close' })}
        >
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      </div>

      <div className="space-y-3 text-neutral-900 dark:text-neutral-100">
        <label className="flex items-center justify-between gap-2 text-xs">
          <span>{t('workDuration', { defaultValue: 'Work duration' })}</span>
          <select
            value={values.workMinutes}
            onChange={(e) => onChange({ workMinutes: Number(e.target.value) })}
            className="rounded-md border border-neutral-300 bg-white px-1.5 py-1 text-xs dark:border-neutral-600 dark:bg-neutral-800"
            aria-label={t('workDuration', { defaultValue: 'Work duration' })}
          >
            {WORK_DURATION_OPTIONS.map((m) => (
              <option key={m} value={m}>
                {t('minutes', { defaultValue: '{{count}} min', count: m })}
              </option>
            ))}
          </select>
        </label>

        <fieldset>
          <legend className="mb-1 text-xs">
            {t('breakDuration', { defaultValue: 'Break duration' })}
          </legend>
          <div className="flex gap-2">
            {BREAK_DURATION_OPTIONS.map((m) => (
              <label
                key={m}
                className="flex cursor-pointer items-center gap-1 rounded-md border border-neutral-300 px-2 py-1 text-xs has-checked:border-orange-500 has-checked:bg-orange-50 dark:border-neutral-600 dark:has-checked:bg-orange-950"
              >
                <input
                  type="radio"
                  name="breakMinutes"
                  value={m}
                  checked={values.breakMinutes === m}
                  onChange={() => onChange({ breakMinutes: m })}
                  className="accent-orange-500"
                />
                {t('minutes', { defaultValue: '{{count}} min', count: m })}
              </label>
            ))}
          </div>
        </fieldset>

        <label className="flex cursor-pointer items-center justify-between gap-2 text-xs">
          <span>{t('autoTransition', { defaultValue: 'Auto-start next session' })}</span>
          <input
            type="checkbox"
            checked={values.autoTransition}
            onChange={(e) => onChange({ autoTransition: e.target.checked })}
            className="h-4 w-4 accent-orange-500"
          />
        </label>

        <div className="space-y-2 border-t border-neutral-200 pt-2 dark:border-neutral-700">
          {volumeRow(
            t('workSoundVolume', { defaultValue: 'Work sound' }),
            values.pomodoroWorkVolume,
            'pomodoroWorkStart',
            'pomodoroWorkVolume',
          )}
          {volumeRow(
            t('breakSoundVolume', { defaultValue: 'Break sound' }),
            values.pomodoroBreakVolume,
            'pomodoroWorkComplete',
            'pomodoroBreakVolume',
          )}
          <label className="flex cursor-pointer items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={values.muted}
              onChange={(e) => onChange({ muted: e.target.checked })}
              className="h-4 w-4 accent-orange-500"
            />
            <VolumeX className="h-3.5 w-3.5 text-neutral-500" aria-hidden />
            {t('muteAllSounds', { defaultValue: 'Mute all sounds' })}
          </label>
        </div>
      </div>
    </div>
  );
}
