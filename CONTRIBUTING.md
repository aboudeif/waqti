# Contributing to Waqti (وقتي)

Thanks for helping with Waqti. This guide covers the workflow for the
0.1.0 codebase: how to run it, test it, and submit changes that keep the
verified state green.

## Setup

Requires **Node.js 22+** (Vitest 5 needs Node ≥ 22.12; Playwright 1.65
dropped Node 20 — do not use Node 20).

```sh
npm install          # or: npm ci (CI uses npm ci)
npm run dev          # dev server on http://127.0.0.1:5173
```

No environment variables, API keys, or backend to configure. All data is
local (IndexedDB via Dexie.js + `localStorage` prefs); nothing leaves the
device.

## Running and testing

```sh
npm run dev            # dev server
npm run build          # typecheck + production build into dist/
npm run preview        # serve the production build on 127.0.0.1:4173
npm test               # Vitest unit + component tests (must be 126/126)
npm run test:watch     # Vitest in watch mode
npm run test:coverage  # Vitest with v8 coverage
npm run test:e2e       # Playwright E2E, Chromium, against the production build
npm run lint           # ESLint — must be clean (0 problems)
npm run typecheck      # tsc -b — must be clean
```

E2E needs a Chromium binary first: `npx playwright install --with-deps
chromium`. Note that Playwright's browser download can fail in restricted
sandboxes; CI installs the browser itself, so prefer verifying e2e there
if your local install fails.

Before opening a pull request, run the full gate exactly as CI does:

```sh
npm run lint && npm run typecheck && npm run test:coverage && npm run build && npm run test:e2e
```

All five must pass. A failing gate fails the PR — do not merge around it.

## Code style

- TypeScript `strict: true`. No implicit `any`, no unhandled promises
  (`void` them or `await` them).
- ESLint + Prettier are configured; run `npx prettier --write .` before
  committing if in doubt. The repo uses 2-space indent, single quotes,
  no semicolons (Prettier config in `.prettierrc`).
- Business logic lives in `lib/` and `features/*/logic` (pure, testable,
  framework-free where possible); React components only render and
  dispatch. No component imports Dexie or adhan-js directly — always go
  through a service module (`src/lib/db/db.ts`, `src/features/prayer/`,
  `src/features/audio/`).
- Times are UTC epoch milliseconds everywhere; wall-clock display is
  derived per the configured IANA zone at render time (`@date-fns/tz` +
  `Intl`). Never hardcode a UTC offset, never use `getHours()` on a local
  `Date` for zone math.
- Scheduling is timestamp-based: compare `Date.now()` against a stored
  end instant; never count `setInterval` ticks. Every notification type
  must go through the persisted fired-event log so it can never fire twice.
- Layout uses logical Tailwind classes (`ms-*`, `me-*`, `ps-*`, `pe-*`,
  `start-*`, `end-*`, `text-start`) — never physical `left`/`right`/
  `margin-left` in app CSS — so RTL keeps working.

## Commit style

- Small, focused commits with a conventional prefix: `feat:`, `fix:`,
  `docs:`, `test:`, `chore:`, `refactor:` — e.g.
  `fix: dedupe reminder firing across reloads`.
- One logical change per commit. Do not mix a feature with a reformat.
- Never commit secrets, tokens, or credentials. There is no `.env` file
  in this project and none is needed.
- Never commit `node_modules/`, `dist/`, `coverage/`, `playwright-report/`
  or `test-results/` (all gitignored).

## How to add a translation key

This is the one rule that has already bitten the project once: during
integration, the `timeline`, `pomodoro` and `reminders` namespaces were
left unfilled and those components silently fell back to their English
`defaultValue`s. Don't repeat it.

1. Add the key to **both** `src/lib/i18n/locales/en.json` **and**
   `src/lib/i18n/locales/ar.json`, under the same namespace, with the
   same key name. A key present in only one language is a bug.
2. Use the key from the component with `useTranslation('<namespace>')`
   and `t('<key>')` — do not rely on the English `defaultValue` as the
   real translation; it is a fallback for missing keys only.
3. For counts, prefer i18next plural forms over a single base string:
   Arabic needs `zero/one/two/few/many/other` categories — the current
   `{{count}} دقيقة` base form is grammatically imperfect for counts
   3–10 and is a known issue, not a pattern to copy.
4. After adding keys, run `npm test` — the i18n tests assert that both
   languages render and that `dir` flips to `rtl` in Arabic — and eyeball
   the Arabic UI once (layout, numerals, wrapping).

## How to add a sound

1. Only **CC0** sounds may be bundled (Kenney, Freesound CC0 with
   per-file verification). Never bundle Mixkit or Pixabay files — their
   licences prohibit standalone redistribution "with source files".
2. Trim to 0.5–3 s and loudness-normalise to −16 LUFS (two-pass
   `ffmpeg loudnorm`, true peak ≤ −1.5 dBTP); ship MP3 (primary, for iOS
   WebKit) + OGG.
3. Add the file(s) to `public/sounds/`, register the category in
   `src/features/audio/sounds.ts` (file path, volume key, fallback
   arpeggio), and record the source URL, author, licence, duration and
   measured character in `public/sounds/SOUNDS_CREDITS.md`.
4. Listen to it by ear and confirm it is audibly distinct from the other
   five categories — spectral analysis alone is not enough.

## Tests

- Every new feature needs tests at the right layer: pure logic → Vitest
  unit test with `vi.useFakeTimers()` / `vi.setSystemTime` for time;
  UI behaviour → Testing Library component test (jsdom); user flows →
  Playwright spec with `page.clock`.
- Component tests: `src/test/setup.ts` has **no RTL auto-cleanup**
  (it does not register under `globals: false`), so every component test
  file must call `cleanup()` in `afterEach` by hand.
- Time-dependent tests must use fake clocks — never `await sleep(...)`
  against real time, and never assert on a transient state (e.g. the
  ~60 s reminder `flashing` window) without accounting for fake-clock
  ordering; the reminder e2e spec is already flaky once for this reason.
- Never claim a test passed unless it was actually executed and passed.
  If a test is skipped or flaky, say so in the PR.
- Audio is asserted at the trigger level (notification shown, sound
  function called), not by audible output — jsdom and headless Chromium
  cannot prove a human hears the sound.

## What not to do

- Do not add a backend, accounts, cloud sync, or analytics — the app is
  local-first by design (see ADR-1 in the project docs). Propose such
  changes as a future proposal first.
- Do not add a feature that is in the deferred backlog (project doc 06)
  without discussion.
- Do not claim a feature works until its tests actually run green, and
  do not mark a doc 02 acceptance item verified without test evidence.
- Do not change the stack majors (Vite, React, Vitest, Playwright) or
  the CI Node version (22) casually — Vitest 5 needs Node ≥ 22.12 and
  Playwright 1.65 dropped Node 20.
