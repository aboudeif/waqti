# Changelog

All notable changes to Waqti (وقتي) are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.0] — 2026-12-30

### Added

- **Desktop app (Tauri 2)** — Waqti now ships as a real desktop
  application with a single-file installer per platform (Windows
  setup .exe and MSI, macOS .dmg, Linux .deb/.rpm/.AppImage) from
  GitHub Releases. Same local-first app: no account, no backend, no
  tracking; data stays on the device. Installers are unsigned, so
  Windows SmartScreen / macOS Gatekeeper warn on first launch.
- Waqti clock icon (desktop + favicon), replacing the generic
  scaffold favicon.

## [0.1.3] — 2026-12-08

### Fixed

- **Header date ignored the configured timezone** — the header date was
  always rendered in the Africa/Cairo default, even after the user
  picked a different timezone in settings (the timeline already used
  the configured zone). The header now resolves the zone from stored
  settings the same way the timeline does, falling back to the default
  when storage is unavailable; tests cover both the configured zone
  and the fallback.

## [0.1.2] — 2026-12-08

Technical Requirements compliance cleanup (Master Instructions §6.2
Clean Code / §6.3 Configuration Management). No behaviour change:
every fix below is a move of a string, number or default to its single
authoritative home, with the same values as before.

### Fixed

- **Missing translations: reminder sound names** — the six sound-option
  labels (`Reminder jingle`, `Confirmation`, `Soft chime`, `Pizzicato
  chime`, `Steel drum chime`, `Long melody`) had locale keys that did
  not exist in either locale file, so Arabic users saw the hardcoded
  English fallback in the reminder sound dropdown. The keys
  (`reminders.sound*`) now exist in both `en.json` and `ar.json`, with
  real Arabic translations, and a test guards every option.
- **Hardcoded English colour names** — activity colour swatches used
  the palette's English `name` for `aria-label`/`title`, so Arabic
  users got English tooltips. Colour names now resolve from the locale
  files (`timeline.colors.*`, EN + AR); the palette carries an i18n
  key instead of an English string, and a test guards every colour.
- **Hardcoded English toggle text** — the reminder enable/disable
  toggle rendered raw `'disable'`/`'enable'` text. It now uses the
  existing `reminders.disable`/`reminders.enable` keys.

### Changed

- **One implementation of volume healing** — `healVolumes` (`lib/db`),
  `normalizeVolumes` (`settingsStore`) and the audio engine's local
  `normalizeVolumes` were three copies of the same logic (missing/
  non-finite/out-of-range keys → default, clamped to [0, 1]). The
  settings store and the audio engine now delegate to `healVolumes`;
  the exported names and behaviour are unchanged.
- **Centralised time constants** — new `src/lib/time/timeConstants.ts`
  (no imports, so any layer can use it): `MS_PER_SECOND`,
  `MS_PER_MINUTE`, `MS_PER_HOUR`, `MS_PER_DAY`, `MINUTES_PER_DAY`,
  `HALF_DAY_MINUTES`, `DEFAULT_TIME_ZONE`. The scattered `60_000`,
  `1000`, `86_400_000` and `1440` literals in the time engine,
  timeline, Pomodoro, reminders, prayer and persistence code now use
  them; `minuteBucket` is defined once (in `timeService`) instead of
  twice.
- **Centralised defaults** — `DEFAULT_SETTINGS` now uses the canonical
  `DEFAULT_TIME_ZONE` / `DEFAULT_CITY_ID` / `DEFAULT_METHOD_ID`
  instead of re-typing the literals; the Pomodoro defaults are named
  (`DEFAULT_WORK_MINUTES`, `DEFAULT_BREAK_MINUTES`,
  `DEFAULT_VOLUME`); the duplicated default-volumes literal in
  `PomodoroTimer` and the duplicated default time zone in `Reminders`
  are gone; `prayerTimes` uses `DEFAULT_METHOD_ID` instead of the
  `'egyptian'` literal.
- **Named timeline/pomodoro policies** — the around-now window
  (±3 h, min 6 h), morning/afternoon ranges, click-create default
  (30 min), keyboard steps (5/15 min), compact-label threshold
  (120 min), undo depth (50), ghost minimum height and refresh
  intervals are named constants instead of inline numbers; the
  Pomodoro work/break option lists and the settings time-zone list
  moved out of their components into their feature modules.
- **Dead duplicated data removed** — the unused `prayer.methods.*`
  locale keys (a second copy of the method names already in
  `methods.ts`) are deleted from both locale files. Translation keys
  are now 138 per language (was 125), with identical key sets.

### Tests

- Two new i18n regression tests: every reminder sound option and
  every palette colour name resolves to a real translation in both
  languages. Two new defaults tests: `DEFAULT_SETTINGS` uses the
  canonical constants and `DEFAULT_POMODORO` derives from the named
  work default.

## [0.1.1] — 2026-12-06

Patch release fixing the five issues Abdullah reported after testing
the 0.1.0 MVP.

### Fixed

- **Activity text invisible in shaded blocks** — short blocks clipped
  their labels (`overflow-hidden` on a ~10 px tall 30-minute block hid
  a 20 px title line). Labels now spill below the box calendar-style
  (compact `Title · 09:00–10:00` line under 120 minutes), the now-line
  time chip moved into the hour-label gutter so it no longer covers the
  title of the activity spanning "now", and a dark-mode boot race that
  left light palette colours on a dark background is fixed. Spilled
  labels are `pointer-events-none`, so drag-to-create still works on the
  space below a block (a regression from the spill was caught by the
  overlap e2e test and fixed in the same release).
- **Timeline layers painting above dialogs** — the dialog backdrop and
  popup had no z-index while timeline layers use z-10…z-40; both now
  use z-50, so SettingsDialog and ActivityDialog always render on top.
- **Time-range option renamed** — "حول الآن" / "Around now" is now
  "الوقت الحالي" / "Current time".
- **Settings percentages removed; NaN% fixed** — the volume percentage
  display is gone. Root cause: a volume key missing from the persisted
  `volumes` object reached the slider as `undefined`
  (`Math.round(undefined * 100)` → NaN), and the NaN was then persisted
  back to Dexie. Missing/non-finite/out-of-range volume keys are now
  defaulted (0.8) and clamped to [0, 1] at every boundary: settings
  store, dialog, audio engine, and `getSettings`/`saveSettings` in
  `db.ts` (which now heal partial rows on read and write).
- **Notification toasts (new)** — every notification (activity
  completed, Pomodoro transitions, reminder due, prayer time) now also
  shows a small toast with a message and an animated canvas visual
  (progress ring + checkmark, per-category colour; static frame under
  `prefers-reduced-motion`), auto-dismissing after 15 seconds, with a
  manual dismiss button. Toasts are deduped by the same fired-event id
  as the sounds, so one event never shows twice and old notifications
  never replay on reopen.

### Tests

- Vitest: 172 tests passing (21 files), up from 127. Playwright E2E:
  23 tests passing, up from 19. The overlap e2e test caught a real
  regression from the label-spill fix (spilled labels intercepted
  drag-create below a block) and now guards it.

## [0.1.0] — 2026-12-06

The first MVP release: the complete single-screen daily time manager,
implemented and verified in one day (Phases 3–5). Not yet pushed to
GitHub at the time of writing.

### Added

- **Daily timeline** — 24-hour grid (00:00–23:59) on one screen with no
  page scrolling; drag-to-create with 5-minute snap (plain click creates
  a 30-minute activity); create/edit dialog with name, exact start/end
  minutes, duration, colour and optional description; edge resize, body
  drag, delete, and undo (Ctrl+Z / Cmd+Z or the undo button, depth 50);
  overlapping activities allowed and laid out side by side (cluster →
  greedy column packing → right-expansion, half-open intervals, 30-minute
  minimum visual height, 1-minute minimum duration); live now-line and
  blue elapsed-time overlay recomputed from the system clock; midnight-
  spanning activities render on the day they started; time-range selector
  (full day / morning / afternoon / around now); 8 translucent colours
  with per-theme values plus a random colour picker; activity completion
  sound at end + 1 minute, deduped via a persisted fired-event log.
- **Pomodoro timer** — circular analog-style timer in the header; 25-minute
  work / 5-minute break defaults (10-minute break available in settings);
  automatic work/break cycling; timestamp-based countdown that survives
  refresh and suspension; glass hover controls (play, pause, resume, skip,
  reset, settings); three distinct sounds (work started, work completed /
  break started, break completed / work started).
- **Custom reminders** — "+" control next to the Pomodoro timer; reminders
  with time, optional title/description and sound selection; chips showing
  time, label and status (`upcoming` / `flashing` / `triggered`); flash on
  trigger, persistent triggered state, dismiss while flashing; edit,
  disable and delete; persistence and duplicate prevention via the
  fired-event log; same-day overdue handling.
- **Prayer times** — footer with a live digital clock and Fajr, Dhuhr,
  Asr, Maghrib, Isha computed locally with adhan-js (Egyptian method
  default); 13 selectable calculation methods; 14 built-in cities
  (Alexandria default, 31.1975°N, 29.8925°E, `Africa/Cairo`) plus custom
  location and "use my location" geolocation; per city+method+date caching;
  active-prayer highlight for its minute only; distinct prayer sound.
- **Interface** — English (default) and Arabic with full RTL and Eastern
  Arabic numerals (`ar-EG`); 125 translation keys per language across 6
  namespaces, identical key sets; light (default), dark and system themes;
  responsive layout verified at 390 px width; `prefers-reduced-motion`
  respected; keyboard-accessible throughout (arrows move blocks, Enter
  edits, Delete removes; Base UI dialogs follow WAI-ARIA patterns).
- **Settings** — language, theme, timezone, prayer city/method, per-category
  sound volumes with preview, global mute, sounds on/off.
- **Audio engine** — plain Web Audio API; six bundled CC0 sounds (Kenney
  Interface Sounds + Music Jingles, MP3 + OGG, ~188 KB total, normalised
  to −16 LUFS; see `public/sounds/SOUNDS_CREDITS.md`); lazy AudioContext
  unlocked on first gesture; per-category gains + master gain; distinct
  synthesized fallback arpeggios if a file fails to decode.
- **Persistence** — Dexie.js (IndexedDB) schema v1: activities, reminders,
  Pomodoro singleton, fired-event dedup log (pruned after 48 h), settings
  singleton, quarantine store for malformed rows; small preferences mirrored
  in `localStorage`; persistent storage requested at boot.
- **Tests & CI** — Vitest 5 + Testing Library + jsdom (15 files, 126 tests,
  all passing; v8 coverage 75.71% statements / 64.55% branch / 70.76%
  functions / 78.81% lines); Playwright E2E (4 specs, 18 tests, Chromium,
  all passing); ESLint + Prettier; `tsc --noEmit` typecheck; GitHub Actions
  CI on Node 22 / ubuntu-latest (lint → typecheck → tests + coverage →
  build, then a separate Playwright e2e job).
- **Documentation** — project docs 00–07, this changelog, CONTRIBUTING.md,
  MIT LICENSE (on the GitHub remote).

### Known issues (0.1.0)

- The production build emits a Vite chunk-size warning: the main JS chunk
  is 639.00 kB (gzip 205.10 kB). No code-splitting yet.
- `npm audit` could not run in the sandbox (registry policy denies the
  audit endpoint); no dependency advisory check has completed.
- Sounds were verified by spectral analysis and durations, not by ear;
  final by-ear confirmation and real-device iOS Safari audio behaviour
  are still open.
- Arabic plural forms use the base form (`{{count}} دقيقة`) for all counts;
  counts 3–10 are grammatically imperfect.
- The Playwright reminder test "a due reminder flashes, then keeps a
  triggered state" is flaky under the fake clock (failed once in three
  runs: 17/18, then 8/8 isolated, then 18/18 full).
- No Hijri date in the footer (deferred by design).
- The automated axe gate is not wired into any test (axe packages are
  installed; no axe assertion runs in CI yet).

[0.1.0]: https://github.com/aboudeif/waqti/releases/tag/v0.1.0
