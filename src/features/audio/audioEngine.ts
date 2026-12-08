import { DEFAULT_VOLUMES, getSettings, healVolumes, type Volumes } from '../../lib/db/db';
import {
  AUDIO_CATEGORIES,
  CATEGORY_FILES,
  CATEGORY_VOLUME_KEY,
  SYNTH_ARPEGGIOS,
  SYNTH_NOTE_SECONDS,
  type AudioCategory,
} from './sounds';

/**
 * Centralized Audio Notification Engine (doc 02 NFR-A1, doc 03 §6).
 *
 * Singleton, plain Web Audio API (ADR-4 — no Howler/Tone.js). Lazy
 * AudioContext created/resumed on the first user gesture; one GainNode per
 * category (volume from settings) plus one master GainNode (mute).
 *
 * `play()` never throws and never claims success it did not achieve: it
 * resolves to a PlayResult describing what actually happened.
 */
export type PlayResult =
  | 'played' // bundled file was decoded and playback started
  | 'synthesized' // file unavailable; oscillator fallback was played
  | 'locked' // AudioContext still suspended (no user gesture yet)
  | 'muted' // global mute on, or this category's volume is 0
  | 'disabled' // sounds disabled in settings
  | 'failed'; // playback threw; notification is "shown, sound failed"

export interface AudioSettings {
  volumes: Volumes;
  muted: boolean;
  soundsEnabled: boolean;
}

const MAX_CONCURRENT = 3;
const START_SPACING_MS = 150;

/** Synthesized-fallback envelope: near-silence floor, attack and tail. */
const SYNTH_FLOOR_GAIN = 0.0001;
const SYNTH_ATTACK_SECONDS = 0.02;
const SYNTH_PEAK_GAIN = 0.5;
const SYNTH_TAIL_SECONDS = 0.05;

/**
 * Complete a partial volumes object: every key ends up a finite number in
 * [0, 1]; missing/non-finite keys fall back to the default. The engine
 * reads settings through the raw Dexie row (getSettings), which carries
 * no validation, so an undefined volume here would set a gain to
 * undefined/NaN and break the `<= 0` mute check in play().
 *
 * Single implementation: `healVolumes` in `lib/db/db.ts` (Master
 * Instructions §6.2 — no duplicated business logic). The engine still
 * never depends on the settings store — only on `db`, which it already
 * imports for `getSettings`.
 */
function normalizeVolumes(
  volumes: Partial<Volumes> | null | undefined,
): Volumes {
  return healVolumes(volumes);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface QueuedPlay {
  category: AudioCategory;
  resolve: (r: PlayResult) => void;
}

type BufferStatus = 'pending' | 'ready' | 'synth' | 'failed';

class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private categoryGains = new Map<AudioCategory, GainNode>();
  private buffers = new Map<AudioCategory, AudioBuffer>();
  private bufferStatus = new Map<AudioCategory, BufferStatus>();
  private preloadPromise: Promise<void> | null = null;
  private listenersInstalled = false;
  private unlockHandlers: Array<() => void> = [];

  private volumes: Volumes = { ...DEFAULT_VOLUMES };
  private muted = false;
  private soundsEnabled = true;

  /** Last playback failure, for honest UI/diagnostics. Null when clean. */
  lastError: string | null = null;

  // --- playback queue (max 3 concurrent, 150 ms between starts) --------
  private queue: QueuedPlay[] = [];
  private pumping = false;
  private slots = MAX_CONCURRENT;
  private activePlays = 0;
  private slotWaiters: Array<() => void> = [];

  // --- unlock ------------------------------------------------------------

  /** True once a user gesture has created/resumed the AudioContext. */
  isUnlocked(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  /**
   * Install once-listeners that create/resume the AudioContext on the first
   * user gesture. Safe to call repeatedly; idempotent.
   */
  installUnlockListeners(): void {
    if (this.listenersInstalled) return;
    if (typeof window === 'undefined') return;
    this.listenersInstalled = true;
    const unlock = () => {
      void this.tryUnlock();
    };
    for (const evt of ['pointerdown', 'keydown', 'click'] as const) {
      window.addEventListener(evt, unlock, { once: true, passive: true });
    }
    this.unlockHandlers.push(unlock);
  }

  /** Create the context if needed and resume it if suspended. */
  async tryUnlock(): Promise<boolean> {
    try {
      this.ensureContext();
      if (this.ctx && this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }
      if (this.isUnlocked()) {
        void this.preload();
        return true;
      }
      return false;
    } catch (err) {
      this.lastError = `Audio unlock failed: ${String(err)}`;
      return false;
    }
  }

  private ensureContext(): void {
    if (this.ctx) return;
    const Ctor =
      typeof window !== 'undefined'
        ? window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext
        : undefined;
    if (!Ctor) {
      throw new Error('Web Audio API is not available in this browser');
    }
    this.ctx = new Ctor();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 1;
    this.masterGain.connect(this.ctx.destination);
    for (const category of AUDIO_CATEGORIES) {
      const gain = this.ctx.createGain();
      gain.gain.value = this.volumes[CATEGORY_VOLUME_KEY[category]];
      gain.connect(this.masterGain);
      this.categoryGains.set(category, gain);
    }
  }

  // --- settings ----------------------------------------------------------

  /** Apply already-loaded settings (volumes / mute / enabled). */
  applySettings(settings: AudioSettings): void {
    // Normalize: never trust the incoming volumes object to be complete —
    // every gain below reads this.volumes[key] and must get a number.
    this.volumes = normalizeVolumes(settings.volumes);
    this.muted = settings.muted;
    this.soundsEnabled = settings.soundsEnabled;
    if (this.masterGain) {
      this.masterGain.gain.value = this.muted ? 0 : 1;
    }
    for (const category of AUDIO_CATEGORIES) {
      const gain = this.categoryGains.get(category);
      if (gain) gain.gain.value = this.volumes[CATEGORY_VOLUME_KEY[category]];
    }
  }

  /** Read settings from Dexie and apply them. Never throws. */
  async syncSettings(): Promise<void> {
    try {
      const s = await getSettings();
      this.applySettings({
        volumes: s.volumes,
        muted: s.muted,
        soundsEnabled: s.soundsEnabled,
      });
    } catch {
      // Keep the previous (default) settings; audio must never crash the app.
    }
  }

  getSettingsSnapshot(): AudioSettings {
    return {
      volumes: { ...this.volumes },
      muted: this.muted,
      soundsEnabled: this.soundsEnabled,
    };
  }

  // --- preload / decode --------------------------------------------------

  /** Decode each bundled file once. Failures fall back to synthesis. */
  preload(): Promise<void> {
    if (!this.preloadPromise) {
      this.preloadPromise = (async () => {
        if (!this.ctx) return;
        await Promise.all(
          AUDIO_CATEGORIES.map(async (category) => {
            if (this.bufferStatus.get(category) === 'ready') return;
            this.bufferStatus.set(category, 'pending');
            try {
              const res = await fetch(CATEGORY_FILES[category]);
              if (!res.ok) throw new Error(`HTTP ${res.status}`);
              const data = await res.arrayBuffer();
              const buffer = await this.ctx!.decodeAudioData(data);
              this.buffers.set(category, buffer);
              this.bufferStatus.set(category, 'ready');
            } catch (err) {
              this.bufferStatus.set(category, 'synth');
              this.lastError =
                `Sound file for "${category}" could not be decoded ` +
                `(${String(err)}); synthesized fallback will be used.`;
            }
          }),
        );
      })();
    }
    return this.preloadPromise;
  }

  // --- playback ----------------------------------------------------------

  /**
   * Play a category's sound. Also used for the settings preview.
   * Never throws; the resolved PlayResult says what actually happened.
   */
  play(category: AudioCategory): Promise<PlayResult> {
    if (!this.soundsEnabled) return Promise.resolve('disabled');
    if (this.muted || this.volumes[CATEGORY_VOLUME_KEY[category]] <= 0) {
      return Promise.resolve('muted');
    }
    return new Promise((resolve) => {
      this.queue.push({ category, resolve });
      void this.pump();
    });
  }

  private async pump(): Promise<void> {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (this.queue.length > 0) {
        await this.acquireSlot();
        const req = this.queue.shift();
        if (!req) {
          this.releaseSlot();
          break;
        }
        this.activePlays++;
        void this.startPlayback(req.category)
          .then((result) => req.resolve(result))
          .catch(() => req.resolve('failed'))
          .finally(() => {
            this.activePlays--;
            this.releaseSlot();
          });
        if (this.queue.length > 0) await sleep(START_SPACING_MS);
      }
    } finally {
      this.pumping = false;
    }
  }

  private async acquireSlot(): Promise<void> {
    if (this.slots > 0) {
      this.slots--;
      return;
    }
    await new Promise<void>((resolve) => {
      this.slotWaiters.push(resolve);
    });
    this.slots--;
  }

  private releaseSlot(): void {
    this.slots++;
    const waiter = this.slotWaiters.shift();
    if (waiter) waiter();
  }

  private async startPlayback(category: AudioCategory): Promise<PlayResult> {
    try {
      if (!this.isUnlocked()) {
        const unlocked = await this.tryUnlock();
        if (!unlocked) return 'locked';
      }
      await this.preload();
      if (this.bufferStatus.get(category) === 'ready') {
        this.playBuffer(category);
        return 'played';
      }
      this.playSynth(category);
      return 'synthesized';
    } catch (err) {
      this.lastError = `Playback failed for "${category}": ${String(err)}`;
      return 'failed';
    }
  }

  private playBuffer(category: AudioCategory): void {
    const ctx = this.ctx;
    const buffer = this.buffers.get(category);
    const gain = this.categoryGains.get(category);
    if (!ctx || !buffer || !gain) {
      throw new Error(`missing audio graph for "${category}"`);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(gain);
    source.start();
  }

  /** Oscillator + gain fade-out fallback, distinct per category. */
  private playSynth(category: AudioCategory): void {
    const ctx = this.ctx;
    const gain = this.categoryGains.get(category);
    if (!ctx || !gain) {
      throw new Error(`missing audio graph for "${category}"`);
    }
    const notes = SYNTH_ARPEGGIOS[category];
    const now = ctx.currentTime;
    notes.forEach((freq, i) => {
      const t0 = now + i * SYNTH_NOTE_SECONDS;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      const noteGain = ctx.createGain();
      noteGain.gain.setValueAtTime(SYNTH_FLOOR_GAIN, t0);
      noteGain.gain.exponentialRampToValueAtTime(SYNTH_PEAK_GAIN, t0 + SYNTH_ATTACK_SECONDS);
      noteGain.gain.exponentialRampToValueAtTime(
        SYNTH_FLOOR_GAIN,
        t0 + SYNTH_NOTE_SECONDS,
      );
      osc.connect(noteGain);
      noteGain.connect(gain);
      osc.start(t0);
      osc.stop(t0 + SYNTH_NOTE_SECONDS + SYNTH_TAIL_SECONDS);
    });
  }
}

/** The single shared engine instance. */
export const audioEngine = new AudioEngine();

/** Test seam: fresh engine instances for unit tests. */
export function createAudioEngine(): AudioEngine {
  return new AudioEngine();
}

export type { AudioEngine };
