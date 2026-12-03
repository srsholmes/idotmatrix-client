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
| 8 | The app lives in `mobile/`, a separate Bun workspace (`mobile/apps/mobile`, `mobile/packages/core`) with its own lockfile. Root `package.json` and `bun.lock` stay untouched | Root is the desktop app on a different React version; a shared install risks two Reacts. Vite and Tailwind get told to ignore `mobile/` |
| 9 | GIF decode with omggif, our own frame compositor, encode with gifenc. Stills go through expo-image-manipulator first (rotation, HEIC, memory) | Small, plain JS, testable |
| 10 | Share sheet through expo-sharing | expo-share-intent 9 needs SDK 58 |

## Protocol (from `rust-cli`, plus the markusressel protocol notes)

- Service `000000fa-...`, write `fa02`, notify `fa03`. Device names start with `IDM-`.
- Pictures and GIFs: GIF bytes with a 256-colour **global** table, 4096-byte chunks, 16-byte header (length, 01 00, first/continue 00/02, total length, CRC32, 05 00 0D).
- **Better than the Rust CLI:** it sleeps 1000 ms per chunk and never listens. The device is reported to answer each chunk on `fa03`. See the upload state machine. To be confirmed on the real display in phase 0.
- BLE writes: request MTU 512 on Android, then write (negotiated MTU - 3) bytes at a time, at most 509, with response for uploads.
- Commands ported one for one: on/off, brightness, flip, freeze, speed, time sync, password, reset, colour, pixel, effect, clock, time indicator, countdown, stopwatch, scoreboard, text, DIY mode.

### Upload state machine

```
subscribe to fa03, then for each chunk: arm the ack waiter, write, wait up to 5 s
  05 00 01 00 01, more chunks left  -> next chunk
  05 00 01 00 01, last chunk        -> keep waiting
  05 00 01 00 03, any chunk         -> done
  05 00 01 00 00                    -> one full restart after 1 s, then "refused"
  05 00 01 00 02                    -> no space
  timeout, no ack on this link yet  -> timed mode (1000 ms per chunk, never resend), ends "sent, not confirmed"
  timeout after any ack             -> failed
  disconnect or write error         -> link lost
  cancel                            -> finish the current BLE write, disconnect, reconnect
```

One serial queue per display: commands wait during an upload, sliders keep only the newest value. Auto-reconnect must not hog the display, so the link is dropped when the app is backgrounded or idle and comes back on Send.

## Picture pipeline (`packages/core`)

decode -> crop/fit -> resize -> adjust -> quantise -> encode -> chunk

- Fit: contain (desktop behaviour), cover, or manual crop.
- Resize: **area average** for photos, **nearest** for pixel art, and whole-number scaling for small art that is being enlarged. Auto picks from the source size and colour count, and the user can override.
- Adjust: brightness, contrast, saturation; optional dithering.
- Quantise: one shared 256-colour palette across all frames.
- Limits: 10 MB input, 1 megapixel canvas, 300 frames. One frame at a time in memory, yielding between frames. Default send budget 48 KB, to be reset from phase 0 measurements.
- Dithering is ordered only, and off by default for GIFs.
- GIFs: composite frames correctly (disposal, transparency), keep per-frame delays, drop frames evenly above a size budget, and show the estimated upload time.

## Screens

Three places: **Create**, **Modes**, **Display**. Phone has bottom tabs, tablet a side rail with two panes. A strip at the top shows the display, its state and what was last sent (never "now showing": the device can't tell us). Mockups: `docs/mobile/mockups/`.

1. **Create**: GIF search, Photos, Files, Draw, Text, Slideshow; recent items and your drawings.
2. **Adjust & send**: live LED preview, Send with size and time, fit, scaling, colour. Send works while disconnected: it connects first. Share sheet opens here.
3. **GIF search**: trending, search, stickers, "Powered By GIPHY", rating G by default.
4. **Editor**: pencil, eraser, fill, colour picker, palette, undo/redo, grid, pinch zoom, mirror, frames, import a picture, autosave. Later: onion skin, live drawing on the display. A drawing keeps its own size.
5. **Modes**: clock, effects, colour, countdown, stopwatch, scoreboard.
6. **Display**: connection, size, on/off, brightness, orientation, freeze, speed, time, time indicator, GIPHY key, virtual display, reset. Password stays hidden until locking and unlocking are tested on hardware.

Visual direction: wall grey-green `#D9DFDB` / dark `#343D39`, ink `#171B19`, mustard `#F2B92B` for Send and progress only; Barlow Semi Condensed and Atkinson Hyperlegible Next; square LED cells with slightly rounded corners. Follows the system theme. 48dp targets, 200% text, reduced motion.

## Desktop parity

Screen, Color, Clock, Effect, Image, GIF, Carousel, Canvas, Text, Countdown, Chronograph, Scoreboard, Pixel (covered by live drawing), Speed, Password, Time indicator, Reset: all 17 panels. CLI-only streaming becomes live drawing; video streaming is out of scope.

## GIPHY rules that shape the design

Calls go straight from the phone, the attribution is always visible, results are not reordered, filtered or mixed with another provider, and no copies of their media are kept. Recents therefore store the GIPHY id and the adjust settings and fetch again; only the user's own pictures and drawings are saved on the phone.

## Phases

0. **Hardware test APK**: connect, send the Christmas tree GIF, log every `fa03` byte, time the GIF pipeline on the phone.
1. **Core**: chunking, ack machine, pipeline, golden tests.
2. **Design**: mockups (done, awaiting approval).
3. **First usable APK**: pick or share a picture/GIF, adjust, send, virtual display, errors, copyable Bluetooth log, phone and tablet shell.
4. **GIPHY search.** Then short MP4 to GIF: "GIFs" shared from chat apps are often MP4. Until then the app says so clearly.
5. **Modes and Display panels** (desktop parity).
6. **Editor, text, slideshow.**
7. **Polish**: CI APK under the tag `mobile-latest`, never marked latest (the CLI release owns that); path filters on both workflows; iOS builds.

## Tests

- Core: byte-level tests copied from the Rust tests; CRC; chunking; ack state machine (next, finished, rejected, timeout, no answers); GIF round trips; golden comparisons with `idm gif preview`.
- Goldens: packet bytes exact. GIFs from the two encoders are never byte-equal, so compare size, frames, delays, the 256-colour global table, and nearest-mode pixels within a tolerance.
- Desktop regression: frozen install and `bun run build` with an unchanged root lockfile.
- App: typecheck, pure state tests, emulator smoke test on phone and tablet AVDs with demo mode. BLE can only be tested on a real phone and display.

## Risks

- Acks may behave differently on the owner's display: the timed fallback covers it.
- Large GIFs decode slowly in JS: cap input size, use small GIPHY renditions, work in slices with progress.
- iOS cannot be installed without an Apple signing identity: keep it building, test later.
- GIPHY's terms on converting GIFs for an LED display are not confirmed (their terms page refused the fetch).
- The effect packet's length byte is 6 + colour count, not the packet length. Ported as is; check on hardware.

## Reviews

gstack CEO, design and eng reviews ran separately on 2026-12-02 (`autoplan` would not start outside a session opened in this repo). The CEO review condensed its sections, the eng review was partial in places, and no gstack review records were saved. No outside-model review ran. The plan above includes their changes; the main ones are the hardware test first, the separate `mobile/` workspace, the ack state machine and the three-place navigation.

## Status

- 2026-12-02: plan and Claude Design screens approved. Phase 0 done on a 64x64 display: acks work as described (01 next, 03 done, 03 after the first chunk when the display already has the same data), 40 KB takes about 3.2 s. The power-on picture came back after the 12 slots were cleared; no command to change it is known.
- 0.1.0: Create (Photos, Files, Christmas countdown, recents), Adjust and send, Modes, Display, Find, virtual display, phone and tablet, dark theme.
- 0.2.0: Slideshow. Up to 12 pictures or GIFs, one delay for all, sent to the display's slots (cycling confirmed on a real 64x64 display on 2026-12-03) or joined into one GIF.
- 0.3.0: in-app updates on Android, ported from the LEGO MOCs app. `mobile/scripts/release-apk.sh` builds and publishes; `mobile/apps/server` serves the newest APK on port 8792 (`install-launchd.sh` keeps it running). The app checks when it opens.
- 0.4.0: new look, "Afterglow" (warm black, amber, Outfit, rounded cards, the picture's colours glowing around the preview). Always dark. Same screens and steps as before. The older Claude Design screens show the previous look.
- 0.5.0: GIPHY search (`packages/core/src/giphy.ts`, `screens/Gifs.tsx`). Rated G, stickers, trending. A React Native SDK key works on the REST API. Nothing is stored, so no recents and no slideshow for GIPHY items; the optional view/click pingbacks are not sent. The credit is text; GIPHY has official marks if the key ever needs a production upgrade.
- 0.6.0: Search GIFs on the Slideshow page. Saved slideshows keep the GIPHY id and title and look the GIFs up again.
- 0.7.0: several named slideshows, saved on the phone as they are edited.
- Not built: share sheet, editor, text, password.
