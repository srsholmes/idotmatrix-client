# iDotMatrix mobile app: plan

## Goal

A React Native app (Android first, iOS from the same code) that puts GIFs and pictures from the phone on an iDotMatrix LED display (16, 32 or 64 px) over Bluetooth. It should also cover everything the desktop app does, work on phone and tablet, search a free GIF library, scale art up and down well, and include a basic pixel editor.

Main job: share or pick a GIF, see it as it will look on the LEDs, tap Send. Target: under 15 s from opening the app to a small GIF playing.

## Decisions

| # | Decision | Why |
|---|---|---|
| 1 | Expo SDK 57 + prebuild, RN 0.86, TypeScript strict, Bun | Same stack as boost-control, where BLE builds already work on this Mac |
| 2 | Port the protocol to a pure TypeScript package, `packages/core`; don't bridge the Rust crate | The protocol is about 300 lines of byte building. Rust on mobile (uniffi + NDK + iOS targets) adds far more than it saves, and btleplug on Android needs its own Java glue |
| 3 | Share behaviour, not code: the Rust test vectors become core tests, plus golden files made by the Rust CLI | Stops the two implementations drifting |
| 4 | `react-native-ble-plx` for BLE, in one thin file | Proven in boost-control |
| 5 | Skia for decoding stills, rendering text, the LED preview and the editor | One native library for four jobs |
| 6 | GIF decode, resize, quantise and encode in core, in plain TypeScript | Testable with `bun test`, same output on Android and iOS |
| 7 | GIPHY for search behind a small provider interface; the key is entered in Settings or supplied at build time | Tenor closed on 2026-06-30. GIPHY beta keys are free, 100 calls an hour. KLIPY is a possible second provider; its terms are not checked yet |
| 8 | The app lives in this repo: `apps/mobile` + `packages/core`. The desktop app stays where it is | No risk to the desktop build |

## Protocol (from `rust-cli`, plus the markusressel protocol notes)

- Service `000000fa-...`, write `fa02`, notify `fa03`. Device names start with `IDM-`.
- Pictures and GIFs: GIF bytes with a 256-colour **global** table, 4096-byte chunks, 16-byte header (length, 01 00, first/continue 00/02, total length, CRC32, 05 00 0D).
- **Better than the Rust CLI:** it sleeps 1000 ms per chunk and never listens. The device answers each chunk on `fa03` with `05 00 01 00 <status>`: 01 = send the next one, 03 = finished, 00 = rejected. We subscribe and wait for that (5 s timeout), and fall back to the 1000 ms delay when a device never answers. Reported by a third party on a 64x64; to be confirmed on Simon's display.
- BLE writes: request MTU 512 on Android, then write (negotiated MTU - 3) bytes at a time, at most 509, with response for uploads.
- Commands ported one for one: on/off, brightness, flip, freeze, speed, time sync, password, reset, colour, pixel, effect, clock, time indicator, countdown, stopwatch, scoreboard, text, DIY mode.

## Picture pipeline (`packages/core`)

decode -> crop/fit -> resize -> adjust -> quantise -> encode -> chunk

- Fit: contain (desktop behaviour), cover, or manual crop.
- Resize: **area average** for photos, **nearest** for pixel art, and whole-number scaling for small art that is being enlarged. Auto picks from the source size and colour count, and the user can override.
- Adjust: brightness, contrast, saturation; optional dithering.
- Quantise: one shared 256-colour palette across all frames.
- GIFs: composite frames correctly (disposal, transparency), keep per-frame delays, drop frames evenly above a size budget, and show the estimated upload time.

## Screens

Phone: bottom tabs. Tablet / landscape: side rail, with the preview beside the controls.

1. **Create** (home): Photos, Files, GIF search, Draw, Text, Slideshow; recent items below.
2. **Adjust & send**: live LED preview, fit, scaling, adjustments, size and time estimate, Send with progress and cancel.
3. **GIF search**: trending, search, stickers, "Powered By GIPHY".
4. **Editor**: pencil, eraser, fill, colour picker, palette, undo/redo, grid, pinch zoom, mirror; frames with onion skin; import a picture to edit; optional live drawing on the display.
5. **Display**: clock, effects, colour, text, countdown, stopwatch, scoreboard.
6. **Device**: scan, connect, auto-reconnect, size, on/off, brightness, flip, freeze, speed, time sync, time indicator, password, reset (with confirmation).

Also: the Android share sheet ("Share to iDotMatrix"), and a demo mode with a virtual display so everything can be tried without hardware.

## Desktop parity

Screen, Color, Clock, Effect, Image, GIF, Carousel, Canvas, Text, Countdown, Chronograph, Scoreboard, Pixel (covered by live drawing), Speed, Password, Time indicator, Reset: all 17 panels. CLI-only streaming becomes live drawing; video streaming is out of scope.

## GIPHY rules that shape the design

Calls go straight from the phone, the attribution is always visible, results are not reordered, filtered or mixed with another provider, and no copies of their media are kept. Recents therefore store the GIPHY id and the adjust settings and fetch again; only the user's own pictures and drawings are saved on the phone.

## Phases

1. **Core**: protocol, pipeline, golden tests against the Rust CLI.
2. **Design**: design system and phone + tablet mockups, screenshots to Simon.
3. **First APK**: connect, pick a picture or GIF, adjust, send. Simon tests on the real display here, before the rest is built on top.
4. **GIF search and share sheet.**
5. **Editor and slideshow.**
6. **Display and Device panels** (full desktop parity).
7. **Polish**: tablet layouts, demo mode, in-app help, CI APK, iOS project builds.

## Tests

- Core: byte-level tests copied from the Rust tests; CRC; chunking; ack state machine (next, finished, rejected, timeout, no answers); GIF round trips; golden comparisons with `idm gif preview`.
- App: typecheck, pure state tests, emulator smoke test on phone and tablet AVDs with demo mode. BLE can only be tested on a real phone and display.

## Risks

- Acks may behave differently on Simon's display: the timed fallback covers it.
- Large GIFs decode slowly in JS: cap input size, use small GIPHY renditions, work in slices with progress.
- iOS cannot be installed without an Apple signing identity: keep it building, test later.
