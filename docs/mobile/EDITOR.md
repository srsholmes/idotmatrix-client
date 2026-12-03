# Pixel editor

Draw a picture or a short animation for the display, on a phone or a tablet, with a finger. Android first.
The look is Afterglow (`mobile/apps/mobile/src/theme.ts`, `ui.tsx`). It should need no manual.

## Facts

- Panels are 16, 32 or 64 pixels square. Most of this was designed for 64. On a phone about 380 dp wide, one pixel of a 64 drawing is about 6 dp: smaller than a fingertip.
- The display shows up to 12 saved pictures. A picture is sent as a GIF: about 3 s for 40 KB. Frames have a delay each.
- Already in the app: LED preview (`Panel`) with a glow, Adjust and send, saved slideshows with a list that autosaves, Recent.

## Design

**Order of importance on screen**: the drawing, the colour in hand, the tool in hand. Everything else is quieter.

```
Create ── Draw ── Drawings (list) ── Editor ── Sending
                   │ New drawing       │ Start from a picture
                   └ saved drawings    └ Name, delete: in the "more" menu

Phone editor                     Tablet editor
┌──────────────────────────┐     ┌────┬──────────────┬──────────┐
│ ‹  Name    ↶ ↷  ⋮  Send  │     │tool│              │ colours  │
│ ┌──────────────────────┐ │     │rail│    canvas    │ mirror   │
│ │        canvas        │ │     │    │              │ grid     │
│ └──────────────────────┘ │     │    ├──────────────┤ Send     │
│ tools                    │     │    │ frames, play │          │
│ 2 rows of colours        │     └────┴──────────────┴──────────┘
│ frames, play             │
└──────────────────────────┘
```

1. **Way in**: Create gets a "Draw" row, which opens a list like Slideshows: New drawing, then saved ones with a thumbnail.
2. **Pixel size**: a new drawing asks "Big pixels" (16), "Medium" (32) or "Fine" (64), each shown as a small sample, never larger than the panel. Medium is preselected on a 64 panel. It is sent doubled or quadrupled, so it fills the panel exactly. On a phone a pixel is then about 22, 11 or 6 dp.
3. **Seeing under the finger**: while a finger is down and a pixel is smaller than 16 dp, a magnifier in the canvas corner away from the finger shows the pixels around it. One finger draws, two fingers zoom (until 8 pixels fill the canvas) and pan. A second finger landing within a quarter of a second cancels the stroke. Fill and picker act when the finger lifts, so they can be aimed. When zoomed, "Show the whole drawing" sits under the frames: on the canvas it would cover pixels.
4. **Canvas**: LED dots on black with a faint grid. Black means LED off. The canvas edge stays 28 dp from the screen edge, clear of Android's back swipe.
5. **Tools**: pencil, eraser, fill, colour picker, then mirror and grid as on/off. Picking a colour goes back to the pencil. Strokes are joined up, so a fast finger leaves no gaps. Undo and redo sit in the header: 50 steps, one per stroke, and they also bring back a cleared or deleted frame.
6. **Colours**: 12 in two rows; the last one is your own. Each has a name for screen readers.
7. **Frames**: one frame shows only "Add frame", which copies it. From two frames on there is a strip with thumbnails, play and one speed (0.1 to 1 s). Tapping the current frame offers clear and delete. At most 24 frames.
8. **Send**: straight to the display through the usual sending screen. Saved as you draw.
9. **Start from a picture**: photo or file, squared and reduced to the drawing's pixel size. Longer animations are thinned out evenly to 24 frames.
10. **Slideshows**: a drawing can be added to one, as a copy.

## States

| Part | Empty | Busy | Error | Success | Partial |
|---|---|---|---|---|---|
| Drawings | "Draw your own picture or animation" and New drawing | none, read from the phone | a broken drawing is left out of the list | thumbnails | none |
| Editor | dark canvas, faint dots, "Draw with one finger, zoom with two" until the first stroke | "Reading the picture" on import | "That picture can't be read"; drawing unchanged | none needed | closed halfway: the last finished stroke is kept |
| Send | off when every frame is black | sending screen | existing retry screen; drawing kept | existing "On the display" | too big: frames dropped evenly, and it says so |
| No display | Send opens Find, then returns here | | | | |

## Journey

| Step | Does | Feels | Supported by |
|---|---|---|---|
| 1 | taps Draw, New drawing | "can I do this?" | three samples, one already chosen |
| 2 | first stroke | it glows like the display | LED dots, colour already in hand |
| 3 | slips | no harm done | undo always in the same place |
| 4 | adds a frame, presses play | delight | new frame is a copy, so small changes move |
| 5 | Send | proud | about 3 s to the wall |
| Later | reopens it | "still mine" | autosave, names, slideshows |

## Layout and accessibility

- Phones and upright tablets: the phone column, colours and tools always visible without scrolling on a 360 × 740 screen. From 700 dp in landscape: tool rail, canvas, palette.
- Buttons are at least 48 dp; colours at least 44 dp, with a ring and a tick on the chosen one, not colour alone.
- Tools have labels for screen readers with their on/off state. Drawing by screen reader is not offered; naming, sending and deleting are.
- Reduced motion: play only starts when pressed.

## What already exists

`theme.ts` and `ui.tsx` (header, rows, buttons, slider, swatches), `Panel` (LED shader), `slides.ts` (autosave with a spare file), `job.ts` (sending), core `encodeGif` and `encodeWithin`. The desktop editor has pencil, eraser, fill, clear and grid: all covered. New parts: canvas, frame strip, magnifier.

## Not in scope

- Onion skin, layers, selection and move: too much for a first editor.
- Live drawing on the display: needs its own Bluetooth tests.
- Text: planned as its own feature.

## Implementation tasks

- [x] **T1 (P1)** core: strokes, fill, mirror, scaling, with tests
- [x] **T2 (P1)** saved drawings: list, autosave, names, delete
- [x] **T3 (P1)** canvas: draw, pinch and pan, magnifier
- [x] **T4 (P1)** phone and tablet editor with tools, colours, undo
- [x] **T5 (P1)** frames, play, speed, send
- [x] **T6 (P2)** start from a picture; add a drawing to a slideshow
