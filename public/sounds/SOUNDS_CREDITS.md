# Sound Credits

All sound files bundled in this folder are **CC0 1.0 Universal (public domain
dedication)** by Kenney (https://kenney.nl). No attribution is required, but
credit is given here as a courtesy. No Mixkit, Pixabay, or Freesound files are
bundled.

Source packs (downloaded 2026-12-06 from the official Kenney asset pages;
the CC0 `License.txt` inside each zip was verified):

- Interface Sounds — https://kenney.nl/assets/interface-sounds
  (`interface-sounds.zip`, 834,536 bytes)
- Music Jingles — https://kenney.nl/assets/music-jingles
  (`music-jingles.zip`, 1,239,525 bytes)

Author: Kenney Vleugels (Kenney, https://kenney.nl)
License: CC0 1.0 — http://creativecommons.org/publicdomain/zero/1.0/

## Processing

Every file below was trimmed to 0.5–3 s (all were already within that range,
so no trimming was needed) and loudness-normalized to −16 LUFS (two-pass
`ffmpeg loudnorm`, true peak ≤ −1.5 dBTP), then converted from the shipped
OGG to MP3 (LAME VBR q3) for iOS/WebKit compatibility. The normalized OGG is
kept alongside the MP3. Distinctness was verified by spectral analysis
(dominant frequency / spectral centroid / time envelope differ per file);
see the table.

## Files

| File | Category | Source file in Kenney pack | Duration | Character (measured) |
|---|---|---|---|---|
| `activity.mp3` / `activity.ogg` | activity completed | Interface Sounds `Audio/confirmation_002.ogg` | 0.54 s | Bright two-note confirmation; centroid ≈ 3.3 kHz, fast decay |
| `pomodoro-work-start.mp3` / `.ogg` | Pomodoro work started | Interface Sounds `Audio/glass_004.ogg` | 0.69 s | High glassy ping; centroid ≈ 7.2 kHz, very fast decay |
| `pomodoro-work-complete.mp3` / `.ogg` | Pomodoro work completed / break started | Music Jingles `Audio/Pizzicato jingles/jingles_PIZZI05.ogg` | 0.54 s | Pizzicato plucks; dominant ≈ 220 Hz, centroid ≈ 1.0 kHz |
| `pomodoro-break-complete.mp3` / `.ogg` | Pomodoro break completed / work started | Music Jingles `Audio/Steel jingles/jingles_STEEL00.ogg` | 0.93 s | Steel-drum chime; dominant ≈ 315 Hz, centroid ≈ 1.1 kHz |
| `reminder.mp3` / `reminder.ogg` | custom reminder | Music Jingles `Audio/Sax jingles/jingles_SAX03.ogg` | 1.12 s | Sustained sax melody; dominant ≈ 522 Hz, centroid ≈ 1.2 kHz |
| `prayer.mp3` / `prayer.ogg` | prayer time | Music Jingles `Audio/8-Bit jingles/jingles_NES00.ogg` | 1.76 s | Longest, sustained 8-bit melody across the whole file; centroid ≈ 3.1 kHz |

Total bundled size: ≈ 160 KB (MP3 + OGG).

## Fallback

If a bundled file fails to decode at runtime, the audio engine synthesizes
a distinct oscillator arpeggio per category (Web Audio API, no files needed)
and records the failure — playback never crashes the app. See
`src/features/audio/audioEngine.ts` (`SYNTH_ARPEGGIOS`).
