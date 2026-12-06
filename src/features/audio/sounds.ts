import type { Volumes } from '../../lib/db/db';

// The six independent sound categories (doc 02 NFR-A1, doc 03 §6).
// These exact strings are the shared contract used by every stream.
export type AudioCategory =
  | 'activity'
  | 'pomodoroWorkStart'
  | 'pomodoroWorkComplete'
  | 'pomodoroBreakComplete'
  | 'reminder'
  | 'prayer';

export const AUDIO_CATEGORIES: AudioCategory[] = [
  'activity',
  'pomodoroWorkStart',
  'pomodoroWorkComplete',
  'pomodoroBreakComplete',
  'reminder',
  'prayer',
];

// Bundled CC0 files (see public/sounds/SOUNDS_CREDITS.md). MP3 is the
// primary format (iOS WebKit compatible); the OGG twin is kept alongside.
export const CATEGORY_FILES: Record<AudioCategory, string> = {
  activity: '/sounds/activity.mp3',
  pomodoroWorkStart: '/sounds/pomodoro-work-start.mp3',
  pomodoroWorkComplete: '/sounds/pomodoro-work-complete.mp3',
  pomodoroBreakComplete: '/sounds/pomodoro-break-complete.mp3',
  reminder: '/sounds/reminder.mp3',
  prayer: '/sounds/prayer.mp3',
};

// Volume mapping to Settings.volumes (shared contract):
//  - pomodoroWorkStart and pomodoroBreakComplete (a work session starts)
//    share volumes.pomodoroWork
//  - pomodoroWorkComplete (a break starts) uses volumes.pomodoroBreak
export const CATEGORY_VOLUME_KEY: Record<AudioCategory, keyof Volumes> = {
  activity: 'activity',
  pomodoroWorkStart: 'pomodoroWork',
  pomodoroWorkComplete: 'pomodoroBreak',
  pomodoroBreakComplete: 'pomodoroWork',
  reminder: 'reminder',
  prayer: 'prayer',
};

// Distinct synthesized fallback arpeggios (Hz), used when a bundled file
// fails to decode. Ascending for work-complete, descending for
// break-complete, so the three Pomodoro events stay distinguishable.
export const SYNTH_ARPEGGIOS: Record<AudioCategory, number[]> = {
  activity: [880, 1174.66],
  pomodoroWorkStart: [523.25, 659.25],
  pomodoroWorkComplete: [523.25, 659.25, 783.99],
  pomodoroBreakComplete: [783.99, 659.25, 523.25],
  reminder: [659.25, 523.25, 659.25, 783.99],
  prayer: [392, 523.25, 659.25, 783.99],
};

/** Duration of one synthesized note, seconds. */
export const SYNTH_NOTE_SECONDS = 0.22;

// ---- Reminder sound selection -------------------------------------------
// Reminders store a `soundId`; it is one of the audio categories (the
// reminder category itself is the default). Unknown ids fall back to
// 'reminder' — never to the browser default sound.

export interface ReminderSoundOption {
  id: AudioCategory;
  /** i18n key suffix under the `reminders` namespace (label.<id>). */
  labelKey: string;
  /** English label used as defaultValue. */
  labelEn: string;
}

export const REMINDER_SOUND_OPTIONS: ReminderSoundOption[] = [
  { id: 'reminder', labelKey: 'soundReminder', labelEn: 'Reminder jingle' },
  { id: 'activity', labelKey: 'soundActivity', labelEn: 'Confirmation' },
  { id: 'pomodoroWorkStart', labelKey: 'soundWorkStart', labelEn: 'Soft chime' },
  { id: 'pomodoroWorkComplete', labelKey: 'soundWorkComplete', labelEn: 'Pizzicato chime' },
  { id: 'pomodoroBreakComplete', labelKey: 'soundBreakComplete', labelEn: 'Steel drum chime' },
  { id: 'prayer', labelKey: 'soundPrayer', labelEn: 'Long melody' },
];

export function categoryForSoundId(soundId: string | undefined): AudioCategory {
  if (soundId && (AUDIO_CATEGORIES as string[]).includes(soundId)) {
    return soundId as AudioCategory;
  }
  return 'reminder';
}
