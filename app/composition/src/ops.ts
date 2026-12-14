import { frameFor } from "./frame";
/** Pure timeline editing operations. The editor UI is a thin layer over these. */
import type { Layer, MediaItem } from "./types";
import type { Segment } from "./types";

export const MIN_DUR = 0.1;
const round = (n: number) => Math.round(n * 1000) / 1000;

export const layerEnd = (l: Layer) => l.start + l.dur;
export const nextLayerId = (layers: Layer[]) => layers.reduce((m, l) => Math.max(m, l.id), 0) + 1;
/** Back-to-front order: later start = on top. */
export const sortedLayers = (layers: Layer[]) => [...layers].sort((a, b) => a.start - b.start || a.id - b.id);

/** Seconds of source a layer uses. */
export const sourceSpan = (l: Layer) => l.dur * l.speed;

/** Longest the layer may run, given the source length (videos only). */
const maxDurFromSource = (l: Layer, clipDur?: number) =>
  l.kind === "video" && clipDur ? Math.max(MIN_DUR, (clipDur - l.in) / Math.max(0.01, l.speed)) : Infinity;

export function moveLayer(l: Layer, newStart: number, reelDur: number): Layer {
  return { ...l, start: round(Math.min(Math.max(0, newStart), Math.max(0, reelDur - l.dur))) };
}

/** Drag the left edge: the picture stays anchored in time, so the source in-point moves with it. */
export function trimLeft(l: Layer, newStart: number): Layer {
  let delta = newStart - l.start;
  if (l.start + delta < 0) delta = -l.start;
  if (l.kind === "video" && l.in + delta * l.speed < 0) delta = -l.in / l.speed;
  if (l.dur - delta < MIN_DUR) delta = l.dur - MIN_DUR;
  return {
    ...l,
    start: round(l.start + delta),
    dur: round(l.dur - delta),
    in: l.kind === "video" ? round(l.in + delta * l.speed) : l.in,
  };
}

export function trimRight(l: Layer, newEnd: number, reelDur: number, clipDur?: number): Layer {
  const dur = Math.min(Math.max(MIN_DUR, newEnd - l.start), Math.max(MIN_DUR, reelDur - l.start), maxDurFromSource(l, clipDur));
  return { ...l, dur: round(dur) };
}

/** Slide the source under a fixed window (changes which part of the clip plays). */
export function slip(l: Layer, newIn: number, clipDur?: number): Layer {
  if (l.kind !== "video") return l;
  const max = clipDur ? Math.max(0, clipDur - sourceSpan(l)) : Infinity;
  return { ...l, in: round(Math.min(Math.max(0, newIn), max)) };
}

/** Set the layer's length (used by number fields). */
export function setDuration(l: Layer, dur: number, reelDur: number, clipDur?: number): Layer {
  return trimRight(l, l.start + dur, reelDur, clipDur);
}

/**
 * Choose which part of the source clip plays: [srcIn, srcOut] in source seconds. The layer's start on
 * the timeline stays put and its length follows (length = span / speed).
 */
export function setSourceRange(l: Layer, srcIn: number, srcOut: number, reelDur: number, clipDur?: number): Layer {
  if (l.kind !== "video") return l;
  const total = clipDur ?? Infinity;
  const minSpan = MIN_DUR * l.speed;
  const inPt = Math.min(Math.max(0, srcIn), Math.max(0, total - minSpan));
  const outPt = Math.min(Math.max(inPt + minSpan, srcOut), total);
  const dur = Math.min((outPt - inPt) / l.speed, Math.max(MIN_DUR, reelDur - l.start));
  return { ...l, in: round(inPt), dur: round(dur) };
}

export function splitLayer(layers: Layer[], id: number, t: number): Layer[] | null {
  const l = layers.find((x) => x.id === id);
  if (!l || t <= l.start + MIN_DUR || t >= layerEnd(l) - MIN_DUR) return null;
  const first: Layer = { ...l, dur: round(t - l.start), fx: { ...l.fx, out: { ...l.fx.out, type: "none" } } };
  const second: Layer = {
    ...l,
    id: nextLayerId(layers),
    start: round(t),
    dur: round(layerEnd(l) - t),
    in: l.kind === "video" ? round(l.in + (t - l.start) * l.speed) : l.in,
    zoom: [1, 1],
    fx: { ...l.fx, in: { ...l.fx.in, type: "none" }, transition: { ...l.fx.transition, type: "cut" } },
    pin: l.pin === "finale" ? "finale" : null,
  };
  if (l.pin === "finale") first.pin = null;
  return layers.map((x) => (x.id === id ? first : x)).concat(second);
}

export function duplicateLayer(layers: Layer[], id: number, reelDur: number): { layers: Layer[]; newId: number } | null {
  const l = layers.find((x) => x.id === id);
  if (!l) return null;
  const newId = nextLayerId(layers);
  const start = Math.max(0, Math.min(layerEnd(l), reelDur - l.dur));
  return { layers: [...layers, { ...l, id: newId, start: round(start), pin: null }], newId };
}

export function layerFromMedia(m: MediaItem, start: number, id: number, reelDur: number): Layer {
  const dur = m.kind === "video" ? Math.min(2, Math.max(MIN_DUR, m.duration)) : 1.5;
  return {
    id, kind: m.kind, mediaId: m.id, name: m.name, src: m.src, srcOriginal: m.srcOriginal,
    start: round(Math.min(Math.max(0, start), Math.max(0, reelDur - dur))), dur, in: 0, speed: 1,
    zoom: [1, m.kind === "photo" ? 1.1 : 1.06], pan: [0, 0], frame: frameFor(m, 0, dur),
    fx: {
      in: { type: "none", dur: 0.2 }, out: { type: "none", dur: 0.2 },
      loop: { type: "none", amp: 0.06 }, transition: { type: "cut", dur: 0.2 },
    },
    pin: null,
  };
}

/** Replace the media behind a layer; keeps timing, resets the in-point if it would run past the new source. */
export function replaceMedia(l: Layer, m: MediaItem): Layer {
  const maxIn = m.kind === "video" ? Math.max(0, m.duration - l.dur * l.speed) : 0;
  return {
    ...l, kind: m.kind, mediaId: m.id, name: m.name, src: m.src, srcOriginal: m.srcOriginal, frame: frameFor(m, l.in, l.in + l.dur * l.speed),
    in: m.kind === "video" ? Math.min(l.in, maxIn) : 0,
  };
}

/** Nearest target within `tol` seconds, else t unchanged. */
export function snapTime(t: number, targets: number[], tol: number): number {
  let best = t;
  let bd = tol;
  for (const x of targets) {
    const d = Math.abs(x - t);
    if (d <= bd) { best = x; bd = d; }
  }
  return best;
}

/** Layers that should be passed to the planner as fixed moments when regenerating. */
export function pinsFor(layers: Layer[]) {
  return layers
    .filter((l) => l.pin && l.kind === "video")
    .map((l) => ({ mediaId: l.mediaId, start: round(l.in), end: round(l.in + l.dur * l.speed), role: l.pin as "opener" | "finale" }));
}

/** Gaps (black frames) and overlaps in the timeline, for warnings. */
export function timelineIssues(layers: Layer[], reelDur: number) {
  const s = sortedLayers(layers);
  const gaps: [number, number][] = [];
  let cover = 0;
  for (const l of s) {
    if (l.start > cover + 0.034) gaps.push([cover, l.start]);
    cover = Math.max(cover, layerEnd(l));
  }
  if (cover < reelDur - 0.034) gaps.push([cover, reelDur]);
  return { gaps };
}

/** Keep a clip's source window inside its media (and, when possible, inside the part it was taken from). */
function fitSource(l: Layer, m: MediaItem | undefined): Layer {
  if (l.kind !== "video" || !m || !(m.duration > 0)) return l;
  const span = l.dur * l.speed;
  const seg: Segment | undefined = m.segments?.find((g) => l.in >= g.in - 0.05 && l.in < g.out);
  const lo = seg?.in ?? 0;
  const hi = seg?.out ?? m.duration;
  if (l.in + span <= hi + 0.01) return l;
  if (hi - lo >= span) return { ...l, in: round(hi - span) };
  if (m.duration >= span) return { ...l, in: round(Math.max(0, Math.min(l.in, m.duration - span))) };
  // the whole video is shorter than the slot: play it slower (down to half speed) rather than run out
  return { ...l, in: 0, speed: round(Math.max(0.5, m.duration / l.dur)) };
}

/**
 * Move a clip to another position in the order. The cut times (slots) stay where they are, so the edit
 * stays on the music: the clip takes the slot's start, length and effects, and the clips in between
 * shift by one place. A pin only stays if the clip is still at that end of the reel.
 */
export function reorderLayers(layers: Layer[], id: number, toIndex: number, mediaOf: (mediaId: string) => MediaItem | undefined): Layer[] {
  const order = sortedLayers(layers);
  const from = order.findIndex((l) => l.id === id);
  if (from < 0) return layers;
  const to = Math.min(Math.max(0, toIndex), order.length - 1);
  if (from === to) return layers;
  const seq = [...order];
  seq.splice(to, 0, seq.splice(from, 1)[0]);
  const byId = new Map<number, Layer>();
  seq.forEach((l, k) => {
    const slot = order[k];
    if (slot.id === l.id) { byId.set(l.id, l); return; }
    const placed = fitSource({ ...l, start: slot.start, dur: slot.dur, fx: slot.fx }, mediaOf(l.mediaId));
    byId.set(l.id, placed);
  });
  const n = seq.length;
  return layers.map((l) => {
    const x = byId.get(l.id) ?? l;
    const k = seq.findIndex((s) => s.id === l.id);
    const keep = (x.pin === "opener" && k === 0) || (x.pin === "finale" && k === n - 1);
    return x.pin && !keep ? { ...x, pin: null } : x;
  });
}
