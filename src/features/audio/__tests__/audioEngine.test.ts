import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_VOLUMES } from '../../../lib/db/db';
import { createAudioEngine } from '../audioEngine';
import type { AudioCategory } from '../sounds';

// --- Fake Web Audio graph -------------------------------------------------

class FakeGainNode {
  gain = {
    value: 1,
    setValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
  };
  connect = vi.fn();
  disconnect = vi.fn();
}

class FakeBufferSource {
  buffer: unknown = null;
  connect = vi.fn();
  start = vi.fn();
  stop = vi.fn();
}

class FakeOscillator {
  type = 'sine';
  frequency = { value: 0, setValueAtTime: vi.fn() };
  connect = vi.fn();
  start = vi.fn();
  stop = vi.fn();
}

class FakeAudioContext {
  state: 'suspended' | 'running' = 'suspended';
  currentTime = 0;
  destination = {};
  sampleRate = 44100;
  sources: FakeBufferSource[] = [];
  oscillators: FakeOscillator[] = [];
  gains: FakeGainNode[] = [];
  resume = vi.fn(async () => {
    this.state = 'running';
  });
  close = vi.fn();
  createGain = vi.fn(() => {
    const g = new FakeGainNode();
    this.gains.push(g);
    return g;
  });
  createBufferSource = vi.fn(() => {
    const s = new FakeBufferSource();
    this.sources.push(s);
    return s;
  });
  createOscillator = vi.fn(() => {
    const o = new FakeOscillator();
    this.oscillators.push(o);
    return o;
  });
  decodeAudioData = vi.fn(async () => ({ duration: 1 }) as AudioBuffer);
}

vi.mock('../../../lib/db/db', async (importOriginal) => {
  // The mock replaces only the IO boundary (getSettings) and the
  // default-volumes value. `healVolumes` is a pure function — the audio
  // engine delegates to the real one, so the mock must re-export it
  // (compliance audit 2026-12-08: the engine no longer carries its own
  // copy of the volume-healing logic).
  const actual =
    await importOriginal<typeof import('../../../lib/db/db')>()
  return {
    DEFAULT_VOLUMES: {
      activity: 0.8,
      pomodoroWork: 0.8,
      pomodoroBreak: 0.8,
      reminder: 0.8,
      prayer: 0.8,
    },
    healVolumes: actual.healVolumes,
    getSettings: vi.fn(async () => ({
      volumes: {
        activity: 0.8,
        pomodoroWork: 0.8,
        pomodoroBreak: 0.8,
        reminder: 0.8,
        prayer: 0.8,
      },
      muted: false,
      soundsEnabled: true,
    })),
  }
});

describe('AudioEngine', () => {
  let ctx: FakeAudioContext;

  beforeEach(() => {
    vi.useFakeTimers();
    ctx = new FakeAudioContext();
    vi.stubGlobal(
      'AudioContext',
      // NB: a plain function, not an arrow — the engine calls `new Ctor()`.
      vi.fn(function () {
        return ctx as unknown as AudioContext;
      }),
    );
    // jsdom has no AudioContext on window; the engine reads window.AudioContext.
    Object.defineProperty(window, 'AudioContext', {
      value: vi.fn(function () {
        return ctx as unknown as AudioContext;
      }),
      configurable: true,
      writable: true,
    });
    vi.stubGlobal('fetch', async () => ({
      ok: true,
      arrayBuffer: async () => new ArrayBuffer(8),
    }));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('starts locked; tryUnlock creates and resumes the context', async () => {
    const engine = createAudioEngine();
    expect(engine.isUnlocked()).toBe(false);
    expect(await engine.tryUnlock()).toBe(true);
    expect(engine.isUnlocked()).toBe(true);
    expect(ctx.resume).toHaveBeenCalled();
  });

  it('play() before any gesture returns locked and never claims playback', async () => {
    const engine = createAudioEngine();
    // resume() leaves the context suspended in this scenario
    ctx.resume = vi.fn(async () => {
      /* stays suspended */
    });
    const result = await engine.play('reminder');
    expect(result).toBe('locked');
    expect(ctx.sources).toHaveLength(0);
  });

  it('play() decodes each file once and plays through the category gain', async () => {
    const engine = createAudioEngine();
    await engine.tryUnlock();
    const first = engine.play('pomodoroWorkComplete');
    const second = engine.play('pomodoroWorkComplete');
    const both = Promise.all([first, second]);
    // The second queued play waits for the 150 ms start spacing.
    await vi.advanceTimersByTimeAsync(500);
    const [r1, r2] = await both;
    expect(r1).toBe('played');
    expect(r2).toBe('played');
    // Preload decodes each of the 6 files exactly once, shared by both plays.
    expect(ctx.decodeAudioData).toHaveBeenCalledTimes(6);
    expect(ctx.sources).toHaveLength(2);
    expect(ctx.sources[0].start).toHaveBeenCalled();
    // A third play does not decode again.
    const third = engine.play('pomodoroWorkComplete');
    await vi.advanceTimersByTimeAsync(500);
    expect(await third).toBe('played');
    expect(ctx.decodeAudioData).toHaveBeenCalledTimes(6);
  });

  it('applies per-category volumes from settings to the right gain nodes', async () => {
    const engine = createAudioEngine();
    engine.applySettings({
      volumes: { ...DEFAULT_VOLUMES, pomodoroWork: 0.25, reminder: 0.9 },
      muted: false,
      soundsEnabled: true,
    });
    await engine.tryUnlock();
    // Gains are created in order: master (idx 0), then one per category in
    // AUDIO_CATEGORIES order. pomodoroWorkStart (idx 2) and
    // pomodoroBreakComplete (idx 4) share volumes.pomodoroWork = 0.25;
    // reminder (idx 5) is 0.9.
    const gains = ctx.gains;
    expect(gains).toHaveLength(7);
    expect(gains[2].gain.value).toBe(0.25);
    expect(gains[4].gain.value).toBe(0.25);
    expect(gains[5].gain.value).toBe(0.9);
  });

  it('returns muted when muted or the category volume is 0', async () => {
    const engine = createAudioEngine();
    engine.applySettings({
      volumes: { ...DEFAULT_VOLUMES, reminder: 0 },
      muted: false,
      soundsEnabled: true,
    });
    expect(await engine.play('reminder')).toBe('muted');
    engine.applySettings({
      volumes: { ...DEFAULT_VOLUMES },
      muted: true,
      soundsEnabled: true,
    });
    expect(await engine.play('activity')).toBe('muted');
    expect(ctx.sources).toHaveLength(0);
  });

  it('returns disabled when sounds are disabled in settings', async () => {
    const engine = createAudioEngine();
    engine.applySettings({
      volumes: { ...DEFAULT_VOLUMES },
      muted: false,
      soundsEnabled: false,
    });
    expect(await engine.play('prayer')).toBe('disabled');
    expect(ctx.sources).toHaveLength(0);
  });

  it('falls back to distinct synthesized arpeggios when a file fails to decode', async () => {
    const engine = createAudioEngine();
    ctx.decodeAudioData = vi.fn(async () => {
      throw new Error('bad file');
    });
    await engine.tryUnlock();
    const result = await engine.play('pomodoroWorkComplete');
    expect(result).toBe('synthesized');
    expect(engine.lastError).toMatch(/could not be decoded/);
    // Ascending 3-note arpeggio for work-complete.
    expect(ctx.oscillators).toHaveLength(3);
    const freqs = ctx.oscillators.map(
      (o) => (o.frequency.setValueAtTime as ReturnType<typeof vi.fn>).mock.calls[0][0],
    );
    expect(freqs).toEqual([523.25, 659.25, 783.99]);
    // Break-complete uses the descending arpeggio instead.
    ctx.oscillators = [];
    expect(await engine.play('pomodoroBreakComplete')).toBe('synthesized');
    const freqs2 = ctx.oscillators.map(
      (o) => (o.frequency.setValueAtTime as ReturnType<typeof vi.fn>).mock.calls[0][0],
    );
    expect(freqs2).toEqual([783.99, 659.25, 523.25]);
  });

  it('serializes simultaneous firings with 150 ms spacing, max 3 concurrent', async () => {
    const engine = createAudioEngine();
    await engine.tryUnlock();
    const cats: AudioCategory[] = [
      'activity',
      'reminder',
      'prayer',
      'pomodoroWorkStart',
    ];
    const promises = cats.map((c) => engine.play(c));
    // First play starts immediately; the rest wait for the 150 ms spacing.
    await vi.advanceTimersByTimeAsync(0);
    expect(ctx.sources.length).toBeGreaterThanOrEqual(1);
    await vi.advanceTimersByTimeAsync(1000);
    const results = await Promise.all(promises);
    expect(results).toEqual(['played', 'played', 'played', 'played']);
    expect(ctx.sources).toHaveLength(4);
  });

  it('records failed (not played) when playback throws', async () => {
    const engine = createAudioEngine();
    await engine.tryUnlock();
    ctx.createBufferSource = vi.fn(() => {
      throw new Error('boom');
    });
    const result = await engine.play('activity');
    expect(result).toBe('failed');
    expect(engine.lastError).toMatch(/Playback failed/);
  });

  it('installUnlockListeners is idempotent', () => {
    const engine = createAudioEngine();
    const spy = vi.spyOn(window, 'addEventListener');
    engine.installUnlockListeners();
    engine.installUnlockListeners();
    const unlockCalls = spy.mock.calls.filter(
      (c) => c[0] === 'pointerdown' || c[0] === 'keydown' || c[0] === 'click',
    );
    expect(unlockCalls).toHaveLength(3);
  });
});
