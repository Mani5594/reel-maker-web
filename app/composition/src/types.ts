export const FPS = 30;
export const WIDTH = 1080;
export const HEIGHT = 1920;

export type ArcId = "follow" | "wave" | "build" | "bookend";

/** Effects on the way in / out of a layer. */
export type InFx = "none" | "fade" | "zoom" | "pop" | "slide_up" | "slide_left" | "whip" | "glitch";
export type OutFx = "none" | "fade" | "zoom" | "pop" | "slide_down" | "slide_right";
/** Beat-synced effects that fire on the music's hits while the layer is on screen. */
export type LoopFx = "none" | "bounce" | "shake" | "punch" | "flash" | "wobble";
/** How a layer joins the previous one (centred on the cut). */
export type TransitionType = "cut" | "crossfade" | "whip" | "zoom" | "flash" | "glitch";

/** Framing of a clip inside the 9:16 frame: zoom >= 1, x/y in -1..1 pick which part stays in view. */
export interface Frame { zoom: number; x: number; y: number }

export interface Layer {
  id: number;
  kind: "video" | "photo";
  mediaId: string;
  name: string;
  /** small preview file (used by the editor) */
  src: string;
  /** full-quality file (used for export) */
  srcOriginal: string;
  /** seconds from the start of the reel */
  start: number;
  /** seconds on the timeline */
  dur: number;
  /** source in-point, seconds (videos) */
  in: number;
  /** playback speed (1 = normal) */
  speed: number;
  /** slow push-in: scale at start and at end of the layer */
  zoom: [number, number];
  /** photo drift: how far the image pans by the end, as a fraction of the frame [x, y] */
  pan: [number, number];
  fx: {
    in: { type: InFx; dur: number };
    out: { type: OutFx; dur: number };
    loop: { type: LoopFx; amp: number };
    transition: { type: TransitionType; dur: number };
  };
  /** the media's framing (set on the media screen; can be overridden per layer) */
  frame?: Frame;
  pin: "opener" | "finale" | null;
  /** planner note: why this moment was picked (shown in the editor) */
  note?: string;
}

export interface SongInfo {
  src: string;
  srcOriginal: string;
  name: string;
  duration: number;
  bpm: number;
  beats: number[];
  /** [time, strength 0..1+] */
  onsets: [number, number][];
  energy: number[];
  energyRate: number;
}

export interface Look {
  grade: boolean;
  vignette: number;
  grain: number;
}

export interface Project {
  version: 2;
  id: string;
  /** the name the user gave this reel project */
  title?: string;
  song: SongInfo;
  range: { start: number; end: number };
  arc: ArcId;
  /** share of slots that should be photos, 0..1 */
  photoMix: number;
  /** allow the same photo to appear more than once (default: each photo once) */
  repeatPhotos?: boolean;
  /** auto: the planner chooses the order of clips; manual: it follows the order of the media screen */
  orderMode?: "auto" | "manual";
  seed: number;
  look: Look;
  layers: Layer[];
}

/** A part of a source video (source seconds) that can be used as its own clip. */
export interface Segment { in: number; out: number; frame?: Frame }

export interface MediaItem {
  id: string;
  kind: "video" | "photo";
  name: string;
  duration: number; // seconds (photos: 0)
  width: number;
  height: number;
  src: string;
  srcOriginal: string;
  thumb: string;
  /** parts of a video the planner may use, each its own "clip" with optional framing; unset = whole video */
  segments?: Segment[];
  /** default framing in 9:16 (photos, and videos without segments); unset = centred, no zoom */
  frame?: Frame;
}

export interface BeatAnalysis {
  duration: number;
  bpm: number;
  beats: number[];
  onsets: [number, number][];
  energy: number[];
  energyRate: number;
}

export const DEFAULT_LOOK: Look = { grade: true, vignette: 0.35, grain: 0.05 };

export const reelDuration = (p: Pick<Project, "range">) => Math.max(0.1, p.range.end - p.range.start);
export const reelDurationInFrames = (p: Pick<Project, "range">) => Math.max(1, Math.round(reelDuration(p) * FPS));
