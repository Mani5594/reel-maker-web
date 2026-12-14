# Reel Maker: Design (POC)

Status: working POC. Wizard, planner, layered editor, Remotion preview and export are built.
See [README.md](README.md) for setup and usage.

## 1. Goal

Turn the user's **own song** and **own videos/photos** into aesthetic, beat-synced 9:16 reels
(several variants), then let the user fine-tune each clip.

### Non-goals
- No vlogging, scripts, voiceover or generated content or video.
- No "replicate a reference reel". A reference is only ever a style hint; its footage is never reused.
- No auto-posting. Export an MP4 and upload manually.
- No paid APIs, subscriptions or hosted servers. Everything runs locally for free.

### Constraints
- Own music only, with a user-chosen start and end.
- Runs on a developer Mac. Node 22, Python 3.13 (uv), FFmpeg.

## 2. Pipeline

```
song ──► analyze (librosa) ──► hits, intensity
media ─► ingest (ffprobe/FFmpeg: proxy, thumb) ─► analyze (OpenCV: motion, peaks, faces, scenes)
                         │
pacing style (wave/build/bookend) + photo mix + pins
                         ▼
                 planner (Python) ──► Project JSON (layers + effects)
                         ▼
          Editor (React) ⇄ Remotion Player (preview)
                         ▼
                 Remotion render ──► MP4 (h264/aac, 1080x1920, 30 fps)
```

**The Project JSON is the product.** The planner writes it, the editor mutates it, and the
same Remotion composition renders it for preview and export.

## 3. Key ideas

- **Cut on hits, not the BPM grid.** Cuts land on detected onsets, so pacing follows the music
  rather than a fixed "every 2 beats".
- **Pacing styles.** *Follow the music* is driven by the song; the other three are fixed shapes
  over the reel's progress (shot-length functions mirrored in `app/composition/src/arcs.ts` and
  `engine/reel_engine/plan.py`, kept equal by tests):
  - *Follow the music:* activity = 60% intensity + 40% hit density in a ±1 s window, stretched
    between the reel's own 10th and 90th percentile, so even an evenly loud song gets fast/slow
    contrast. Shot length runs from about 0.35 s (busiest) to 2.2 s (calmest). The planner
    (`follow_curve`) is authoritative; `followLengths` in `arcs.ts` only draws the style card.
  - *Wave:* a fixed pattern, two fast peaks (not tied to the song).
  - *Build:* long to short, accelerating to a climax.
  - *Bookend:* calm open, fast middle, long closing shot.
- **Clip choice:** action peaks in a clip are aligned to hits; no cuts mid-action; clips from the
  same scene run together (story runs); clip mood is matched to song intensity; clips may be reused.
- **Finale:** the last shot is at least 1.8 s with the music fading out. The user can **pin** a
  clip as opener or finale; pins survive Shuffle/Regenerate.
- **Trim and framing per clip.** `segments` are the parts of a video the planner may pick (a video can hold several, each acting as its own clip with its own `frame`); `frame`
  (zoom + focus point) is applied as CSS (`object-position` + `scale` around the same point) by one
  shared function, `frameStyle`, so the framer, the editor preview and the export match. The
  editor's source picker can still go outside the segments (it shows them as green bands).
- **Photos** are mixed in by `photoMix`, never first or last, always animated. Each photo is used once
  unless `repeatPhotos` is on; with too few photos the planner caps photo moments (mixed reels) or merges
  the shortest neighbouring shots (photos only) and returns a `notice` explaining it.
- **Effects are pure functions of time.** `effects.ts` computes transform/opacity from the frame,
  layer and song hits, so preview equals export and everything is unit-testable.

## 4. Data model (`app/composition/src/types.ts`)

```
Project  { id, song: SongInfo, range:{start,end}, arc, seed, photoMix, look, layers[] }
Layer    { id, kind: video|photo, mediaId, name, start, dur,   // timeline
           in, speed,                                           // source in-point, speed
           frame?,                                              // copied from the media; overridable
           zoom:[a,b], pan:[x,y], pin: opener|finale|null,
           fx: { in, out, loop, transition } }                  // each {type, dur|amp}
SongInfo { duration, bpm, onsets[[t,strength]], energy[], energyRate }
MediaItem{ id, kind, name, duration, thumb, proxy, ..., segments?:[{in,out,frame?}], frame?:Frame }
Frame    { zoom>=1, x, y in -1..1 }   // 9:16 framing, set on the media screen
Look     { grade, vignette, grain }
```

- In: none, fade, zoom, pop, slide_up, slide_left, whip, glitch. Out: none, fade, zoom, pop,
  slide_down, slide_right.
- Beat (loop): bounce, shake, punch, flash, wobble, driven by the song's hits.
- Join (transition): cut, crossfade, whip, zoom, flash. Layers overlap by half the transition
  on each side.
- In-effects never fade opacity (except `fade`), so hard cuts never dip to black.

## 5. Components

| Package | Role |
|---|---|
| `engine/` (Python, uv) | `analyze.py` song analysis; `analyze_clips.py` per-clip motion, sharpness, faces, scene clusters (cached); `plan.py` arcs, assignment, effects; `evaluate.py` quality metrics; `cli.py` JSON in/out |
| `app/composition/` | Types, effects, arcs, pure timeline ops (`ops.ts`), Remotion `<Reel>` |
| `app/server/` | Express: projects, ingest (ffprobe, proxies, thumbs), calls the engine, Remotion export jobs with progress polling |
| `app/web/` | Home (create/resume), wizard (Song, Style, Media), editor (Player, Transport, Timeline, Inspector, Media bin), undo/redo, autosave, shared UI kit in `src/ui/` |

Timeline editing logic (move, trim, slip, split, duplicate, snap, validate) lives in `ops.ts` as
pure, tested functions; the UI only wires pointer events to them.

## 6. Editor

One row per clip (After Effects style), ruler, song-intensity row with hit ticks, zoom
(slider, buttons, Fit, Ctrl/⌘ + wheel), playhead synced to the Player, snapping to hits, edges
and playhead, gap highlighting, drag-to-reorder rows. The inspector has collapsible sections
(Reel settings, Selected clip, Effects & transitions) with timing, source start/end, speed,
motion, framing and effects. Preview uses proxies; export uses full-quality media.

### UI system ("Studio Console")

The look follows the Stitch designs in `stitch_reel_maker_studio/`: dark glass panels, Space Grotesk
headings, Inter UI text, Red Hat Mono for numbers, amber reserved for music, coral for errors.
Tokens and base styles are in `styles.css`; shared components and screens in `theme.css`. Fonts and
icons are local npm packages, so the app works offline.

Feedback layers, from lightest to heaviest: tooltips (every `title` is restyled by `TooltipHost`),
toasts (`useToast`, max three, pause on hover, optional Undo/Retry), inline field errors
(`FieldError` with `aria-invalid`), dismissable error boxes (`ErrorBox`), notice strip under the top
bar, and confirm dialogs (`ConfirmDialog`: Rebuild, Delete). The editor also has a clip context
menu and a shortcuts sheet (`?`). Phone and tablet layouts are not designed yet.

## 7. Verification

- TypeScript: vitest (effects, arcs, ops, slots).
- Python: pytest on synthetic data (contiguity, determinism, finale, photos, pins, fx validity).
- Planner metrics (`evaluate.py`): peak-on-hit %, mood correlation, mid-move cuts, scene switches.
- Browser smoke tests (headless Chrome via Playwright) for the wizard, timeline drag/trim/slip/
  split/undo, pins, and export. Exports checked with ffprobe and black-frame detection.
- Not verifiable by tooling: how the reel looks and sounds. Review exports by eye and ear.

## 8. Risks and known limits

- **Story moments:** motion/face signals can't tell "baby laughs" from noise. Pins are the answer.
  A local vision model could suggest moments later; hosted APIs only with explicit consent.
- **Remotion licence:** free for individuals and teams up to 3; re-check if commercialised.
- **Copyright:** platforms may mute copyrighted music. Use music you own.
- **Export speed:** a 20 s reel takes about a minute (plus a one-time browser download).
- **Bundle cache:** the server caches the Remotion bundle per process; restart after composition changes.

## 9. Roadmap

1. Boomerang/reverse (needs pre-reversed assets).
2. Text/hook overlay, speed ramps.
3. Pin-by-marking a moment inside a clip's source range.
4. Optional local vision model for moment suggestions.
5. Multiple variants side by side from one click.
