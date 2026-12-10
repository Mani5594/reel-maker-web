/**
 * Effects library. Every function is a pure function of time, so the editor preview and the
 * exported video are guaranteed to look identical.
 */
import { HEIGHT, WIDTH, type InFx, type Layer, type LoopFx, type OutFx, type TransitionType } from "./types";

export interface Xf {
  scale: number;
  x: number; // px
  y: number; // px
  rot: number; // degrees
  opacity: number;
  blur: number; // px
  bright: number; // 1 = unchanged
  flash: number; // 0..1 white overlay
}

export const identity = (): Xf => ({ scale: 1, x: 0, y: 0, rot: 0, opacity: 1, blur: 0, bright: 1, flash: 0 });

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const easeInCubic = (t: number) => t ** 3;
const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));
const easeInExpo = (t: number) => (t <= 0 ? 0 : 2 ** (10 * t - 10));
const easeOutBack = (t: number, s = 1.70158) => 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2;

/** Combine: scale/opacity/bright multiply; position, rotation, blur, flash add. */
export function mix(a: Xf, b: Partial<Xf>): Xf {
  return {
    scale: a.scale * (b.scale ?? 1),
    x: a.x + (b.x ?? 0),
    y: a.y + (b.y ?? 0),
    rot: a.rot + (b.rot ?? 0),
    opacity: a.opacity * (b.opacity ?? 1),
    blur: a.blur + (b.blur ?? 0),
    bright: a.bright * (b.bright ?? 1),
    flash: Math.min(1, a.flash + (b.flash ?? 0)),
  };
}

// ---- in / out effects: p goes 0 -> 1 over the effect's duration ----------------------------

/**
 * In-effects never fade from black (except "fade", used on the opening shot): on a hard cut
 * there is nothing underneath, so they only move/scale the shot, keeping the frame covered.
 */
export function inFx(type: InFx, p: number): Partial<Xf> {
  const e = easeOutCubic(p);
  switch (type) {
    case "fade": return { opacity: p };
    case "zoom": return { scale: lerp(1.25, 1, e) };
    case "pop": return { scale: 1 + 0.16 * (1 - easeOutBack(p, 2.2)) };
    case "slide_up": return { scale: lerp(1.07, 1, e), y: lerp(HEIGHT * 0.03, 0, e) };
    case "slide_left": return { scale: lerp(1.07, 1, e), x: lerp(WIDTH * 0.03, 0, e) };
    case "whip": return { scale: lerp(1.15, 1, e), x: lerp(WIDTH * 0.12, 0, easeOutExpo(p)), blur: (1 - p) * 16 };
    case "glitch": return { scale: 1.04, x: Math.sin(p * 90) * (1 - p) * 34, rot: Math.sin(p * 55) * (1 - p) * 1.5, bright: 1 + (1 - p) * 0.35 };
    default: return {};
  }
}

export function outFx(type: OutFx, q: number): Partial<Xf> {
  switch (type) {
    case "fade": return { opacity: 1 - q };
    case "zoom": return { scale: lerp(1, 1.2, easeInCubic(q)), opacity: 1 - q * q };
    case "pop": return { scale: lerp(1, 0.8, easeInCubic(q)), opacity: 1 - q * q };
    case "slide_down": return { y: lerp(0, HEIGHT * 0.1, easeInCubic(q)), opacity: 1 - q };
    case "slide_right": return { x: lerp(0, WIDTH * 0.12, easeInCubic(q)), opacity: 1 - q };
    default: return {};
  }
}

// ---- beat-synced loop effects ---------------------------------------------------------------

export interface Hit {
  t: number; // seconds from the start of the reel
  s: number; // strength 0..1
}

/** Most recent hit at or before t (hits sorted by time). */
export function lastHit(hits: Hit[], t: number): { age: number; s: number } | null {
  let lo = 0;
  let hi = hits.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (hits[mid].t <= t) { found = mid; lo = mid + 1; } else hi = mid - 1;
  }
  if (found < 0) return null;
  const age = t - hits[found].t;
  return age > 0.6 ? null : { age, s: hits[found].s };
}

const noise = (t: number, k: number) => Math.sin(t * 37.1 + k * 12.9) * 0.6 + Math.sin(t * 91.7 + k * 4.1) * 0.4;

export function loopFx(type: LoopFx, amp: number, absT: number, hits: Hit[], tLocal: number): Partial<Xf> {
  if (type === "none") return {};
  if (type === "punch") {
    // one zoom punch at the start of the layer, decaying
    const env = Math.exp(-Math.max(0, tLocal) * 9);
    return { scale: 1 + amp * env };
  }
  const h = lastHit(hits, absT);
  if (!h) return {};
  const env = h.s * Math.exp(-h.age * 9);
  switch (type) {
    case "bounce": return { scale: 1 + amp * env, y: -amp * 120 * env * Math.abs(Math.cos(h.age * 20)) };
    case "shake": return { x: noise(absT * 60, 1) * amp * 260 * env, y: noise(absT * 60, 2) * amp * 260 * env, rot: noise(absT * 60, 3) * amp * 12 * env };
    case "flash": return { flash: clamp(amp * 4 * env) };
    case "wobble": return { rot: amp * 60 * env * Math.sin(h.age * 38) };
    default: return {};
  }
}

// ---- transitions (centred on the cut), p goes 0 -> 1 across the transition -------------------

export function transitionIncoming(type: TransitionType, p: number): Partial<Xf> {
  switch (type) {
    case "crossfade": return { opacity: p };
    case "whip": return { x: lerp(WIDTH, 0, easeOutExpo(p)), blur: (1 - p) * 22 };
    case "zoom": return { scale: lerp(0.8, 1, easeOutCubic(p)), opacity: p };
    case "flash": return { opacity: p >= 0.5 ? 1 : 0, flash: Math.sin(Math.PI * p) };
    case "glitch": return { opacity: p >= 0.45 ? 1 : 0, x: Math.sin(p * 110) * (1 - p) * 40, bright: 1 + Math.sin(p * 60) * 0.25 };
    default: return {};
  }
}

export function transitionOutgoing(type: TransitionType, p: number): Partial<Xf> {
  switch (type) {
    case "whip": return { x: lerp(0, -WIDTH, easeInExpo(p)), blur: p * 22 };
    case "zoom": return { scale: lerp(1, 1.4, easeInCubic(p)), opacity: 1 - p };
    case "flash": return { flash: Math.sin(Math.PI * p) };
    case "glitch": return { x: Math.sin(p * 90) * p * 40 };
    default: return {};
  }
}

// ---- putting a layer's effects together ----------------------------------------------------

/** Extra seconds a layer stays on screen before its start / after its end to run transitions. */
export function transitionPad(layer: Layer, next: Layer | undefined) {
  const pre = layer.fx.transition.type === "cut" ? 0 : layer.fx.transition.dur / 2;
  const post = next && next.fx.transition.type !== "cut" ? next.fx.transition.dur / 2 : 0;
  // a video can't start before its source begins
  const preMax = layer.kind === "video" ? layer.in / Math.max(0.01, layer.speed) : pre;
  return { pre: Math.min(pre, preMax), post };
}

export interface LayerFxContext {
  /** seconds since layer.start (negative during the transition pre-roll) */
  t: number;
  /** seconds since the start of the reel */
  absT: number;
  hits: Hit[];
  pre: number;
  post: number;
  next?: Layer;
}

export function layerXf(layer: Layer, c: LayerFxContext): Xf {
  const { t, absT, hits, pre, post } = c;
  const prog = clamp(t / layer.dur);
  let xf = identity();
  // slow push-in and photo drift
  xf = mix(xf, {
    scale: lerp(layer.zoom[0], layer.zoom[1], prog),
    x: lerp(0, layer.pan[0] * WIDTH, prog),
    y: lerp(0, layer.pan[1] * HEIGHT, prog),
  });
  if (layer.fx.in.type !== "none") {
    xf = mix(xf, inFx(layer.fx.in.type, clamp((t + pre) / Math.max(0.01, layer.fx.in.dur))));
  }
  if (layer.fx.out.type !== "none") {
    const d = Math.max(0.01, layer.fx.out.dur);
    xf = mix(xf, outFx(layer.fx.out.type, clamp((t - (layer.dur + post - d)) / d)));
  }
  xf = mix(xf, loopFx(layer.fx.loop.type, layer.fx.loop.amp, absT, hits, t));
  const tr = layer.fx.transition;
  if (tr.type !== "cut") {
    xf = mix(xf, transitionIncoming(tr.type, clamp((t + tr.dur / 2) / Math.max(0.01, tr.dur))));
  }
  const nt = c.next?.fx.transition;
  if (nt && nt.type !== "cut") {
    const p = clamp((t - (layer.dur - nt.dur / 2)) / Math.max(0.01, nt.dur));
    xf = mix(xf, transitionOutgoing(nt.type, p));
  }
  return xf;
}

export function buildHits(onsets: [number, number][], rangeStart: number, rangeEnd: number, minStrength = 0.5): Hit[] {
  return onsets
    .filter(([t, s]) => t >= rangeStart && t <= rangeEnd && s >= minStrength)
    .map(([t, s]) => ({ t: t - rangeStart, s: Math.min(1, s) }));
}
