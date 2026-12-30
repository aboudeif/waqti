# Waqti (وقتي) — Your Day, Under Control

An open-source, personal, local-first daily time-management app. One screen shows the
whole day as an interactive 24-hour timeline, with a Pomodoro timer,
custom reminders, and prayer times — in English and Arabic (full RTL).

> Status: v0.2.0, 2026-12-30 — desktop release (Tauri) — MVP plus fix rounds from Abdullah's
> testing (readable activity labels, dialogs always on top, header date
> in the configured timezone, completed Technical Requirements
> compliance cleanup). Unit/component tests: 178/178 pass; lint and
> typecheck clean; production build succeeds. See `CHANGELOG.md`.

No accounts, no registration, no backend, no analytics. All data
(activities, reminders, Pomodoro state, settings, notification history)
lives in the browser: IndexedDB (Dexie.js) for data, `localStorage` for
small preferences. Nothing leaves the device.

## Screenshots

![Arabic RTL light mode — daily timeline with Pomodoro and prayer times](screenshots/screenshot-01-timeline-ar-light.png)

*Arabic (RTL) light mode: the 24-hour timeline, the Pomodoro timer, and the prayer times in the footer.*

![English dark mode — editing an activity](screenshots/screenshot-02-edit-activity-en-dark.png)

*English dark mode: editing an activity over the timeline, with a completed reminder chip and the Pomodoro timer.*

## Features

### Daily timeline

- A complete 24-hour timeline (00:00–23:59) for the current day, on one
  screen with no page scrolling.
- **Drag to create:** press on empty space and drag; a dialog offers name,
  start/end time (exact minutes, not just whole hours), duration, colour,
  and an optional description. A plain click creates a 30-minute activity.
  Dragging snaps to 5 minutes; exact minutes are entered in the dialog.
- **Edit, resize, move, delete:** drag an activity's edges to resize, its
  body to move, or use the keyboard (arrows move, Enter edits, Delete
  removes). Undo (Ctrl+Z / Cmd+Z, or the undo button) covers create,
  delete, move, resize and edit, depth 50.
- **Overlapping activities are allowed** and never rejected or moved.
  Overlaps lay out side by side (cluster → greedy column packing →
  right-expansion); every block stays clickable and editable. A 1-minute
  activity gets a 30-minute minimum visual height so it stays clickable.
- **Now-line + elapsed overlay:** a live current-time indicator and a blue
  translucent overlay over the part of the day already passed, both
  recomputed from the system clock (not by counting ticks) and refreshed
  on tab visibility/focus changes. Activities spanning midnight render on
  the day they started, clamped visually at 24:00.
- **Time-range selector:** full day, morning (00:00–12:00), afternoon
  (12:00–24:00), or around now — for small screens.
- **Colours:** 8 translucent colours (blue, green, amber, rose, violet,
  teal, orange, slate) with per-theme light/dark values, plus a random
  colour picker. The colour persists with the activity.
- **Completion sound:** when the time reaches the first minute after an
  activity ends, its completion sound plays once (deduped via a persisted
  fired-event log, so it never replays after a reload or a wake).

### Pomodoro timer

- Circular timer in the header, styled like a minimalist analog clock,
  with the countdown in the centre.
- Defaults: **25 minutes work, 5-minute break** (a 10-minute break is
  available in settings). Automatic work → break → work cycling, on by
  default; the session survives a page refresh and a closed browser
  (timestamp-based: the end instant is stored, never a ticking counter).
- Hover (or keyboard/touch) controls with a glass effect: play, pause,
  resume, skip, reset, settings — icons without text labels.
- Three distinct sounds: work started, work completed / break started,
  break completed / work started.

### Custom reminders

- A **+** control next to the Pomodoro timer creates reminders with a
  time, optional title and description, and a choice of notification
  sound. Multiple independent reminders are supported.
- Each reminder appears as a chip next to the Pomodoro timer showing its
  time, label, and status. When due it plays its melody, **flashes**, then
  keeps a visible "triggered" state; it can be dismissed while flashing
  and can be edited, disabled, or deleted.
- Reminders persist after refresh and never fire twice (persisted
  fired-event log). A reminder whose time passed while the app was closed
  fires once on next load if it is still the same day — old reminders are
  never replayed in bulk.

### Prayer times

- Footer with a live digital clock and the five daily prayer times:
  Fajr, Dhuhr, Asr, Maghrib, Isha, plus the next prayer.
- Times are computed **locally** with [adhan-js](https://github.com/batoulapps/adhan-js)
  (MIT) — never hardcoded, never fetched from an API. Default method:
  Egyptian General Authority of Survey (Fajr 19.5°, Isha 17.5°); 13
  methods are selectable.
- Default location: **Alexandria, Egypt** (31.1975°N, 29.8925°E,
  `Africa/Cairo`). 14 cities are built in, plus a custom location and a
  "use my location" option (browser geolocation, with manual fallback).
  Times are cached per city + method + date and handle DST via the IANA
  zone — no hardcoded UTC offset.
- The prayer whose minute is now is highlighted (for that minute only)
  and plays its own distinct sound. No Hijri date yet (deferred — see
  `CHANGELOG.md`).

### Interface, languages, themes

- English (default) and Arabic, fully translated (125 keys per language,
  identical key sets) with full RTL layout for Arabic and Eastern Arabic
  numerals (`ar-EG`). Language is switched in Settings; the layout flips
  live without losing state.
- Light mode (default), dark mode, and system theme, in Settings.
- Responsive: the header/footer reorganise on small screens and the
  timeline stays usable at 390 px width (verified in E2E).
- Respects `prefers-reduced-motion`. Keyboard-accessible (all primary
  actions reachable by keyboard; dialogs follow WAI-ARIA patterns via
  Base UI primitives).

### Settings

The gear button opens Settings: language, theme, timezone, prayer city
and method, "use my location", per-category sound volumes (activity,
Pomodoro work, Pomodoro break, reminder, prayer) with a preview button
per category, global mute, and sounds on/off.

### Audio

Six bundled CC0 sounds (Kenney Interface Sounds + Music Jingles) in
`public/sounds/` (MP3 + OGG each, ~188 KB total), one per notification
category. See [`public/sounds/SOUNDS_CREDITS.md`](public/sounds/SOUNDS_CREDITS.md)
for sources, durations, and processing (trimmed to 0.5–3 s,
loudness-normalised to −16 LUFS). If a file fails to decode, the engine
synthesises a distinct fallback tone per category instead of crashing.
Audio unlocks on the first user gesture (browser autoplay rules); until
then the app never claims a sound played. Every notification is also
shown as a small toast with a message and an animated canvas visual,
auto-dismissing after 15 seconds (deduped by the same fired-event log
as the sounds, so one event never shows twice).

## Download

Desktop app (single installer, no account, no backend):

- **Windows:** [Waqti_0.2.0_x64-setup.exe](https://github.com/aboudeif/waqti/releases/download/v0.2.0/Waqti_0.2.0_x64-setup.exe)
  (MSI also attached to the release)
- All platforms (macOS .dmg, Linux .deb/.rpm/.AppImage) and
  SHA256SUMS: https://github.com/aboudeif/waqti/releases/tag/v0.2.0

Installers are unsigned, so Windows SmartScreen and macOS Gatekeeper
warn on first launch (Windows: "More info" → "Run anyway"; macOS:
right-click → Open). Verify your download against `SHA256SUMS`.

## Getting started

Requires **Node.js 22+** (Vitest 5 needs Node ≥ 22.12; Playwright 1.65
dropped Node 20 — do not use Node 20).

```sh
npm install          # or: npm ci
npm run dev          # dev server on http://127.0.0.1:5173
npm run build        # typecheck + production build (dist/)
npm run preview      # serve the production build on http://127.0.0.1:4173
```

No environment variables, no API keys, no backend to configure.

## Testing

```sh
npm test             # Vitest unit + component tests (21 files, 178 tests)
npm run test:watch   # Vitest in watch mode
npm run test:coverage  # Vitest with v8 coverage (text + lcov + html in coverage/)
npm run test:e2e       # Playwright E2E, Chromium, against the production build (23 tests)
npm run lint         # ESLint (clean: 0 problems)
npm run typecheck    # tsc --noEmit equivalent (tsc -b; clean)
```

E2E runs against `vite preview`, so it builds first; it needs a Chromium
binary (`npx playwright install --with-deps chromium` — CI does this
itself). Tests use fake clocks (`vi.setSystemTime`, `page.clock`) for
time-dependent behaviour; audio is asserted at the trigger level, not by
audible output.

Known verification limits (see the project docs in the Drive folder,
doc 07): the production build emits a chunk-size warning (single
639 kB JS chunk — no code-splitting yet); `npm audit` could not run in
the sandbox (registry policy); the sounds have not had a by-ear human
confirmation yet; iOS Safari audio is untested on a real device.

## Project structure

```
src/
  App.tsx                 # 100dvh shell: header / timeline / prayer footer
  main.tsx                # providers (theme, i18n direction), Dexie boot
  components/ui/          # Base UI primitives (Button, Dialog, Select, …)
  features/
    timeline/             # 24h grid, drag/create/resize/move, overlap layout
    pomodoro/             # timestamp-based Pomodoro state machine + circle UI
    reminders/            # reminder CRUD, due-check, flash/trigger UI
    prayer/               # adhan-js wrapper, city table, method list, footer
    audio/                # Web Audio engine, 6-category sound contract
    settings/             # Settings dialog + settings store
  lib/
    time/                 # timeBus (single tick source), completions/dedup
    i18n/                 # react-i18next setup, locales/en.json, locales/ar.json
    db/                   # Dexie schema v1 + migrations, validation
    theme/                # theme provider, reduced-motion hook
e2e/                      # Playwright specs (app, timeline, pomodoro-reminders,
                          #   prayer-i18n)
public/sounds/            # bundled CC0 sounds + SOUNDS_CREDITS.md
.github/workflows/ci.yml # GitHub Actions: Node 22, lint → typecheck →
                          #   tests+coverage → build, then Playwright e2e
```

Design decisions (ADRs) and the full requirements live in the project
docs (Drive folder PROJECT-002-Waqti, docs 00–07).

## What this app does not do (yet)

No cloud sync, no accounts, no calendar integrations, no import/export,
no weekly/monthly views, no analytics or reports, no custom sound
uploads, no recurring activities, no smart scheduling, no AI planning,
no desktop notifications, no installable PWA, no Hijri date. These are
recorded as future proposals (project doc 06), not missing features.

## License

MIT — see [LICENSE](LICENSE). The bundled sounds are CC0 (see
[`public/sounds/SOUNDS_CREDITS.md`](public/sounds/SOUNDS_CREDITS.md));
the adhan-js prayer library is MIT; Dexie.js is Apache-2.0.
