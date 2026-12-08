import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Pause,
  Play,
  RotateCcw,
  Settings as SettingsIcon,
  SkipForward,
  VolumeX,
} from 'lucide-react';
import {
  db,
  DEFAULT_POMODORO,
  DEFAULT_VOLUMES,
  ensureDefaults,
  firedEventId,
  getSettings,
  hasFired,
  markFired,
  saveSettings,
  type PomodoroState,
  type Settings,
} from '../../lib/db/db';
import { MS_PER_MINUTE, MS_PER_SECOND } from '../../lib/time/timeConstants';
import { audioEngine } from '../audio/audioEngine';
import type { AudioCategory } from '../audio/sounds';
import { showToast } from '../notifications/toastStore';
import {
  advanceTimer,
  formatCountdown,
  isRunning,
  pauseTimer,
  phaseDurationMs,
  progressFraction,
  remainingMs,
  resetTimer,
  resumeTimer,
} from './pomodoroLogic';
import PomodoroSettings, {
  type PomodoroSettingsValues,
} from './PomodoroSettings';

/** A transition that happened long ago plays no sound (stale recovery). */
const FRESH_TRANSITION_MS = MS_PER_MINUTE;

const SIZE = 120;
const CENTER = SIZE / 2;
const RADIUS = 52;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** Minimalist analog-clock face: ticks, 12/3/6/9 numerals, orange hand. */
function ClockFace({ progress }: { progress: number }) {
  const angle = progress * 360 - 90;
  const rad = (angle * Math.PI) / 180;
  const dotX = CENTER + (RADIUS - 4) * Math.cos(rad);
  const dotY = CENTER + (RADIUS - 4) * Math.sin(rad);
  const ticks = Array.from({ length: 60 }, (_, i) => {
    const a = (i * 6 * Math.PI) / 180;
    const major = i % 5 === 0;
    const r1 = RADIUS + (major ? 6 : 8);
    const r2 = RADIUS + 10;
    return (
      <line
        key={i}
        x1={CENTER + r1 * Math.cos(a)}
        y1={CENTER + r1 * Math.sin(a)}
        x2={CENTER + r2 * Math.cos(a)}
        y2={CENTER + r2 * Math.sin(a)}
        className="stroke-neutral-400 dark:stroke-neutral-500"
        strokeWidth={major ? 1.4 : 0.8}
      />
    );
  });
  const numerals: Array<[string, number, number]> = [
    ['12', CENTER, 18],
    ['3', SIZE - 12, CENTER + 4],
    ['6', CENTER, SIZE - 8],
    ['9', 12, CENTER + 4],
  ];
  return (
    <svg
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      className="h-full w-full"
      aria-hidden="true"
    >
      <circle
        cx={CENTER}
        cy={CENTER}
        r={RADIUS}
        className="fill-transparent stroke-neutral-200 dark:stroke-neutral-700"
        strokeWidth={1}
      />
      {ticks}
      {numerals.map(([n, x, y]) => (
        <text
          key={n}
          x={x}
          y={y}
          textAnchor="middle"
          fontSize={10}
          fontWeight={600}
          className="fill-neutral-900 dark:fill-neutral-100"
        >
          {n}
        </text>
      ))}
      <circle
        cx={CENTER}
        cy={CENTER}
        r={RADIUS}
        className="fill-transparent stroke-orange-500"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeDasharray={CIRCUMFERENCE}
        strokeDashoffset={CIRCUMFERENCE * (1 - progress)}
        transform={`rotate(-90 ${CENTER} ${CENTER})`}
      />
      <circle cx={dotX} cy={dotY} r={3.5} className="fill-orange-500" />
      <circle cx={CENTER} cy={CENTER} r={2} className="fill-orange-500" />
    </svg>
  );
}

/**
 * Pomodoro timer (doc 02 FR-B1..B6). Default export; no props required.
 * Header-ready and compact. Timestamp-based countdown; state persists in
 * Dexie and survives refresh/sleep; transitions dedup via firedEvents and
 * play the three distinct Pomodoro sounds.
 */
export default function PomodoroTimer() {
  const { t } = useTranslation('pomodoro');
  const [pomo, setPomo] = useState<PomodoroState | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [showSettings, setShowSettings] = useState(false);
  const [audioUnlocked, setAudioUnlocked] = useState(() =>
    audioEngine.isUnlocked(),
  );
  const pomoRef = useRef<PomodoroState | null>(null);
  const processingRef = useRef(false);

  const saveState = useCallback(async (next: PomodoroState) => {
    pomoRef.current = next;
    setPomo(next);
    try {
      await db.pomodoro.put(next);
    } catch {
      // Persistence failure must not crash the timer; in-memory state stays.
    }
  }, []);

  /** Walk past phase boundaries; dedup + sound each fresh transition. */
  const checkTransitions = useCallback(
    async (atNow: number) => {
      const current = pomoRef.current;
      if (!current || current.endAtMs === null || atNow < current.endAtMs) return;
      if (processingRef.current) return;
      processingRef.current = true;
      try {
        const { state, transitions } = advanceTimer(current, atNow);
        if (transitions.length === 0) return;
        await saveState(state);
        for (const tr of transitions) {
          try {
            const id = firedEventId('pomodoro', 'singleton', tr.endedAtMs);
            if (await hasFired(id)) continue;
            await markFired('pomodoro', 'singleton', tr.endedAtMs);
            if (atNow - tr.endedAtMs > FRESH_TRANSITION_MS) continue;
            // Toast alongside the sound, for fresh transitions only —
            // stale recoveries stay silent, as before.
            showToast({
              id,
              kind:
                tr.type === 'workComplete' ? 'pomodoroWork' : 'pomodoroBreak',
            });
            const category: AudioCategory =
              tr.type === 'workComplete'
                ? 'pomodoroWorkComplete'
                : 'pomodoroBreakComplete';
            const result = await audioEngine.play(category);
            if (result === 'failed' || result === 'locked') {
              // "Shown, sound failed" — the phase still changed; never crash.
              console.warn(`Pomodoro sound ${result} for ${category}`);
            }
          } catch (err) {
            console.warn(`Pomodoro transition handling failed:`, err);
          }
        }
      } catch (err) {
        console.warn(`Pomodoro transition handling failed:`, err);
      } finally {
        processingRef.current = false;
      }
    },
    [saveState],
  );

  // Boot: defaults, load persisted state, unlock listeners, recover.
  useEffect(() => {
    let cancelled = false;
    audioEngine.installUnlockListeners();
    void audioEngine.syncSettings();
    (async () => {
      try {
        await ensureDefaults();
        const [p, s] = await Promise.all([
          db.pomodoro.get('singleton'),
          getSettings(),
        ]);
        if (cancelled) return;
        const loaded = p ?? { ...DEFAULT_POMODORO };
        pomoRef.current = loaded;
        setPomo(loaded);
        setSettings(s);
        setAudioUnlocked(audioEngine.isUnlocked());
        await checkTransitions(Date.now());
      } catch {
        if (!cancelled) {
          pomoRef.current = { ...DEFAULT_POMODORO };
          setPomo({ ...DEFAULT_POMODORO });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [checkTransitions]);

  // 1 s tick + recompute on visibility/focus (sleep/wake, clock changes).
  useEffect(() => {
    const tick = () => {
      const atNow = Date.now();
      setNow(atNow);
      setAudioUnlocked(audioEngine.isUnlocked());
      void checkTransitions(atNow);
    };
    tick();
    const id = setInterval(tick, MS_PER_SECOND);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', tick);
    };
  }, [checkTransitions]);

  const handlePlayPause = () => {
    const current = pomoRef.current;
    if (!current) return;
    void audioEngine.tryUnlock();
    if (isRunning(current)) {
      void saveState(pauseTimer(current, Date.now()));
      return;
    }
    const remaining = remainingMs(current, Date.now());
    if (remaining > 0 && remaining < phaseDurationMs(current)) {
      void saveState(resumeTimer(current, Date.now()));
    } else {
      const next: PomodoroState = {
        ...current,
        endAtMs: Date.now() + phaseDurationMs(current),
        remainingMs: phaseDurationMs(current),
      };
      void saveState(next);
      void audioEngine.play(
        next.phase === 'work' ? 'pomodoroWorkStart' : 'pomodoroWorkComplete',
      );
    }
  };

  const handleSkip = () => {
    const current = pomoRef.current;
    if (!current) return;
    const atNow = Date.now();
    if (current.endAtMs !== null) {
      // Force the current phase to complete now.
      void (async () => {
        const { state, transitions } = advanceTimer(
          { ...current, endAtMs: atNow },
          atNow,
        );
        await saveState(state);
        for (const tr of transitions) {
          const id = firedEventId('pomodoro', 'singleton', tr.endedAtMs);
          await markFired('pomodoro', 'singleton', tr.endedAtMs);
          showToast({
            id,
            kind:
              tr.type === 'workComplete' ? 'pomodoroWork' : 'pomodoroBreak',
          });
          void audioEngine.play(
            tr.type === 'workComplete'
              ? 'pomodoroWorkComplete'
              : 'pomodoroBreakComplete',
          );
        }
      })();
    } else {
      const nextPhase = current.phase === 'work' ? 'break' : 'work';
      const duration =
        (nextPhase === 'work' ? current.workMinutes : current.breakMinutes) *
        MS_PER_MINUTE;
      void saveState({
        ...current,
        phase: nextPhase,
        endAtMs: null,
        remainingMs: duration,
      });
    }
  };

  const handleReset = () => {
    const current = pomoRef.current;
    if (!current) return;
    void saveState(resetTimer(current));
  };

  const handleSettingsChange = async (
    patch: Partial<PomodoroSettingsValues>,
  ) => {
    const current = pomoRef.current;
    const s = settings;
    if (!current) return;
    const next: PomodoroState = { ...current };
    if (patch.workMinutes !== undefined) {
      next.workMinutes = patch.workMinutes;
      if (!isRunning(next) && next.phase === 'work') {
        next.remainingMs = patch.workMinutes * MS_PER_MINUTE;
      }
    }
    if (patch.breakMinutes !== undefined) {
      next.breakMinutes = patch.breakMinutes;
      if (!isRunning(next) && next.phase === 'break') {
        next.remainingMs = patch.breakMinutes * MS_PER_MINUTE;
      }
    }
    if (patch.autoTransition !== undefined) {
      next.autoTransition = patch.autoTransition;
    }
    await saveState(next);
    if (
      patch.pomodoroWorkVolume !== undefined ||
      patch.pomodoroBreakVolume !== undefined ||
      patch.muted !== undefined
    ) {
      const volumes = {
        ...DEFAULT_VOLUMES,
        ...(s?.volumes ?? {}),
        ...(patch.pomodoroWorkVolume !== undefined
          ? { pomodoroWork: patch.pomodoroWorkVolume }
          : {}),
        ...(patch.pomodoroBreakVolume !== undefined
          ? { pomodoroBreak: patch.pomodoroBreakVolume }
          : {}),
      };
      const updated = await saveSettings({
        volumes,
        ...(patch.muted !== undefined ? { muted: patch.muted } : {}),
      });
      setSettings(updated);
      await audioEngine.syncSettings();
    }
  };

  if (!pomo) {
    return (
      <div
        className="flex h-[120px] w-[120px] items-center justify-center"
        aria-busy="true"
        aria-label={t('loading', { defaultValue: 'Loading timer' })}
      >
        <span className="text-xs text-neutral-400">
          {t('loading', { defaultValue: 'Loading timer' })}
        </span>
      </div>
    );
  }

  const running = isRunning(pomo);
  const remaining = remainingMs(pomo, now);
  const progress = progressFraction(pomo, now);
  const countdown = formatCountdown(remaining);
  const phaseLabel =
    pomo.phase === 'work'
      ? t('work', { defaultValue: 'Work' })
      : t('break', { defaultValue: 'Break' });
  const settingsValues: PomodoroSettingsValues = {
    workMinutes: pomo.workMinutes,
    breakMinutes: pomo.breakMinutes,
    autoTransition: pomo.autoTransition,
    pomodoroWorkVolume: settings?.volumes.pomodoroWork ?? DEFAULT_VOLUMES.pomodoroWork,
    pomodoroBreakVolume: settings?.volumes.pomodoroBreak ?? DEFAULT_VOLUMES.pomodoroBreak,
    muted: settings?.muted ?? false,
  };

  const controlBtn =
    'rounded-full p-1.5 text-neutral-700 transition hover:bg-white/80 hover:text-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-700/70 dark:hover:text-white';

  return (
    <div className="group relative flex shrink-0 flex-col items-center">
      <div
        role="timer"
        aria-label={`${phaseLabel} ${countdown}`}
        aria-live="off"
        className="relative h-[120px] w-[120px]"
        data-testid="pomodoro-timer"
        data-phase={pomo.phase}
        data-running={running}
      >
        <ClockFace progress={progress} />
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[26px] font-semibold leading-none tabular-nums text-neutral-900 dark:text-neutral-100">
            {countdown}
          </span>
          <span className="mt-1 text-[11px] font-medium uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
            {phaseLabel}
          </span>
          <span className="mt-0.5 text-[10px] text-neutral-400 dark:text-neutral-500">
            {t('sessions', {
              defaultValue: '{{count}} done',
              count: pomo.completedWorkSessions,
            })}
          </span>
        </div>
        {/* Hover glass controls — also visible when paused / on focus. */}
        <div
          className={`absolute -bottom-1 left-1/2 flex -translate-x-1/2 gap-0.5 rounded-full border border-white/50 bg-white/40 px-1 py-0.5 shadow-sm backdrop-blur-md transition-opacity duration-200 dark:border-neutral-600/50 dark:bg-neutral-800/50 ${
            running && !showSettings
              ? 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
              : 'opacity-100'
          }`}
        >
          <button
            type="button"
            onClick={handlePlayPause}
            className={controlBtn}
            aria-label={
              running
                ? t('pause', { defaultValue: 'Pause' })
                : t('start', { defaultValue: 'Start' })
            }
            title={
              running
                ? t('pause', { defaultValue: 'Pause' })
                : t('start', { defaultValue: 'Start' })
            }
          >
            {running ? (
              <Pause className="h-4 w-4" aria-hidden />
            ) : (
              <Play className="h-4 w-4" aria-hidden />
            )}
          </button>
          <button
            type="button"
            onClick={handleSkip}
            className={controlBtn}
            aria-label={t('skip', { defaultValue: 'Skip to next session' })}
            title={t('skip', { defaultValue: 'Skip to next session' })}
          >
            <SkipForward className="h-4 w-4" aria-hidden />
          </button>
          <button
            type="button"
            onClick={handleReset}
            className={controlBtn}
            aria-label={t('reset', { defaultValue: 'Reset timer' })}
            title={t('reset', { defaultValue: 'Reset timer' })}
          >
            <RotateCcw className="h-4 w-4" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => setShowSettings((v) => !v)}
            className={controlBtn}
            aria-label={t('settings', { defaultValue: 'Timer settings' })}
            aria-expanded={showSettings}
            title={t('settings', { defaultValue: 'Timer settings' })}
          >
            <SettingsIcon className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </div>
      {!audioUnlocked && (
        <p className="mt-2 flex max-w-[140px] items-center gap-1 text-center text-[10px] leading-tight text-neutral-500 dark:text-neutral-400">
          <VolumeX className="h-3 w-3 shrink-0" aria-hidden />
          {t('tapToEnableSound', {
            defaultValue: 'Tap anywhere to enable sound',
          })}
        </p>
      )}
      {showSettings && (
        <PomodoroSettings
          values={settingsValues}
          onChange={(patch) => void handleSettingsChange(patch)}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
