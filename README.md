# Reel Maker

Turn your own song plus your own videos and photos into aesthetic, beat-synced 9:16 reels. Runs
entirely on your machine with free tooling: no paid APIs, no hosted servers.

You pick a pacing style, drop in media, and get an edit you can fine-tune clip by clip on a
layered timeline, then export an MP4. See [DESIGN.md](DESIGN.md) for how it works.

## The flow

0. **Reels.** The home screen lists your saved reels. Resume one (it opens at the editor if it
   was already planned), rename or delete it, or create a new one by giving it a name first.
   Everything for a reel lives in `projects/<id>/` and autosaves.
1. **Song.** Upload a track you own. Drag the region on the waveform to choose the start and end
   (snaps to beats). The song's hits (onsets) and intensity are analysed locally.
2. **Style.** Pick a pacing style before choosing clips:
   - **Follow the music:** reads your song and sets the speed from it: quick cuts where the song is
     dense and loud, long relaxed takes where it is calm. No fixed pattern.
   - **Wave:** a fixed pattern that speeds up and slows down twice over the reel, whatever the song.
   - **Build:** starts slow and keeps accelerating to a climax.
   - **Bookend:** quick, punchy middle framed by a calm opening and a long closing shot.
3. **Media.** Add videos and photos (photos are always animated). Click any clip to open its
   editor: mark the parts of a video the reel may use (✂). Split a video to get several clips from one source, each with its own framing; delete the bits you don't want and zoom/drag the 9:16 frame so faces and
   the subject stay in view (⤢). The planner only picks moments from the marked part, and the
   framing applies everywhere the clip is used. Set how many photos to mix in (and whether photos may repeat: off by default, so each photo
   is used once) and press **Generate reel**.
   **Order:** *Auto* lets the planner choose which clip goes where. *My order* uses the order of your
   tiles (drag them, or use ◀ ▶): the first tile opens the reel, the last closes it, and the ones in
   between repeat in that order if the song has more cuts than clips. Cuts still land on the music.
4. **Edit.** Layer timeline with one row per clip, a song-intensity row with hit ticks, zoom, and
   a live Remotion preview.

## The editor

- **Reorder:** drag the ⠿ grip of a row up or down. The clip takes the time slot at its new place, so the
  cuts stay on the music, and the clips in between shift by one. Each clip keeps its framing and
  source start; its length and effects come from the slot, and a clip that is too short for the
  slot is moved back in its source or slowed (down to half speed). Undo with ⌘Z.
- **Timeline:** drag a clip to move it, drag its edges to trim, **Alt+drag** to slide which part of
  the source clip is used. Edges snap to hits, other clips and the playhead. Zoom with the slider,
  **+/-**, **Fit**, or **Ctrl/⌘ + wheel**.
- **Inspector:** exact start/length, source clip start and end (with a range picker; a green band
  shows the part marked usable), speed, zoom and drift, per-clip framing override, plus effects:
  - **In** (zoom, pop, slide, whip, glitch, fade), **Out**, **Beat** (bounce, shake, punch,
    flash, wobble on the song's hits) and **Join** transitions between clips (crossfade, whip,
    zoom, flash).
  - **Pin** a clip as opener or finale so Shuffle/Regenerate keep it. The finale gets the music
    fade-out.
- **Loop selected clip** (top bar, on by default): clicking a clip plays just that clip, repeating, so you can judge its effects and trim. `Esc` or the toggle goes back to the full reel.
- **Top bar:** undo/redo, shortcuts button, save status, Loop switch, **Export**. The Export dialog shows
  Bundling → Rendering → Done with a progress ring, then the video and a Download MP4 button.
- **Right-click a clip** for Split, Duplicate, Replace media, Pin as opener/finale and Delete.
- **Shortcuts** (press `?` for the full sheet): `Space` play/pause, `S` split at playhead, `D` duplicate,
  `Delete` remove, `Esc` deselect, `⌘Z` / `⇧⌘Z` undo/redo.
- **Feedback:** short toasts confirm actions and offer **Undo** (moves, deletes) or **Retry** (failed save).
  Hover any control for a tooltip; hovering a timeline clip shows its timing. Fields show an inline
  message when a value is invalid (empty reel name, unreadable time), and failed uploads appear in a
  dismissable error box.
- **Reel settings** (first inspector section): pacing style, photo mix, repeat photos, Shuffle, Regenerate,
  colour grade, vignette, grain. Shuffle/Regenerate ask for confirmation, then replace manual edits (undoable).

Preview and export use the same Remotion composition and pure effect functions, so what you see
is what you export.

## Prerequisites

| Tool | Version | Notes |
|---|---|---|
| Node.js | 22+ | `.nvmrc` pins 22. With nvm: `nvm use` |
| pnpm | 10+ | `corepack enable` or `npm i -g pnpm` |
| uv | recent | Python env manager: `brew install uv` |
| Python | 3.13 | uv downloads it if missing |
| FFmpeg | 8 | `brew install ffmpeg` (probing, proxies, thumbnails) |

## Quick start

```bash
nvm use
pnpm install
cd engine && uv sync && cd ..
pnpm dev
```

Open **http://localhost:5173** (use `localhost`, not `127.0.0.1`).

| Service | URL |
|---|---|
| Web UI (Vite) | http://localhost:5173 |
| API server (Express) | http://127.0.0.1:4000 (proxied by Vite under `/api` and `/files`) |

The first export downloads a small headless Chrome (Remotion) into `.cache`/`node_modules`; later
exports are faster. Set `PORT` to change the API port (and update `app/web/vite.config.ts`).

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | API server + web UI |
| `pnpm typecheck` | Typecheck all packages |
| `pnpm test` | TypeScript unit tests (effects, arcs, timeline ops, slots) |
| `cd engine && uv run pytest` | Python planner tests |
| `cd engine && uv run python -m reel_engine <audio>` | Analyse a song, print JSON |
| `pnpm --filter @reel/web build` | Production build of the UI |

## Project layout

```
reel-maker/
├─ DESIGN.md
├─ engine/                Python (uv): analysis + planner
│  └─ reel_engine/        analyze.py, analyze_clips.py, plan.py, evaluate.py, cli.py
├─ app/
│  ├─ composition/        shared TS: types, effects, arcs, timeline ops, Remotion <Reel>
│  ├─ server/             Express: projects, media ingest, plan, Remotion export jobs
│  └─ web/                React + Vite: wizard, timeline editor, inspector, Player. UI theme: `src/styles.css` (tokens, base) and `src/theme.css` (shared components, dialogs, toasts, tooltips, menus); small UI parts live in `src/ui/` (Dialog, Toast, TooltipHost, ContextMenu, FieldError, Switch, TimeField); fonts and icons come from local npm packages, so the UI works offline
├─ projects/              per-project data: audio, media, proxies, exports (gitignored)
└─ test/                  sample clips for trying the app (media files are gitignored)
```

## API

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/projects` | List saved reels (title, song, length, media and clip counts, thumbnail, last change) |
| `POST` | `/api/projects` | Create a reel: `title` field plus the song (`file`); analyses it; returns the project |
| `PATCH` / `DELETE` | `/api/projects/:id` | Rename (`{title}`) / delete the whole project folder |
| `GET` / `PUT` | `/api/projects/:id` | Load `{project, media}` / save the project |
| `POST` | `/api/projects/:id/media` | Upload a video or photo; makes proxy and thumbnail |
| `PATCH` | `/api/projects/:id/media/:mediaId` | `{segments?, frame?}`: allowed parts (each `{in,out,frame?}`) and default 9:16 framing (null clears); framing is applied to existing layers |
| `PUT` | `/api/projects/:id/media-order` | `{ids}`: the order of the media tiles (used by "My order") |
| `DELETE` | `/api/projects/:id/media/:mediaId` | Remove media |
| `POST` | `/api/projects/:id/plan` | `{start,end,arc,seed,photoMix,repeatPhotos,orderMode,pins}` → planned layers |
| `POST` | `/api/projects/:id/render` | Start a Remotion export job |
| `GET` | `/api/jobs/:jobId` | Job status, progress, output URL |
| `GET` | `/files/<id>/...` | Static access to project files |

## Troubleshooting

- **Blank page at `127.0.0.1:5173`:** use `http://localhost:5173`.
- **Analysis or planning fails:** the server runs `uv run python -m reel_engine.cli` in `engine/`.
  Make sure `uv sync` was run and `uv` is on your PATH.
- **Edits to the composition don't show in exports:** the server caches the Remotion bundle for the
  life of the process. Restart `pnpm dev`.
- **Old Node errors:** you are on Node 18. Run `nvm use`.
- **Projects piling up:** each upload creates a folder in `projects/`. They are gitignored and safe
  to delete.

## Known limits

- The planner cuts on audio hits and clip motion; it cannot recognise story moments (e.g. "the
  baby laughs"). Use **Pin** for the moments that matter.
- No boomerang/reverse, text overlays or speed ramps yet.
- Preview is approximate on slow machines (dropped frames); the export is exact.

## Notes

- Everything is local. Your media never leaves your machine.
- Remotion is free for individuals and companies of up to 3 people; re-check the licence if this
  becomes commercial.
- Use only music you own or have rights to. Platforms may mute copyrighted tracks.
