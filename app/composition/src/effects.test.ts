import { describe, expect, it } from "vitest";
import { buildHits, identity, inFx, lastHit, layerXf, loopFx, transitionPad } from "./effects";
import type { Layer } from "./types";

const layer = (over: Partial<Layer> = {}): Layer => ({
  id: 1, kind: "video", mediaId: "m", name: "a", src: "a", srcOriginal: "a",
  start: 2, dur: 1, in: 3, speed: 1, zoom: [1, 1], pan: [0, 0],
  fx: { in: { type: "none", dur: 0.2 }, out: { type: "none", dur: 0.2 }, loop: { type: "none", amp: 0.1 }, transition: { type: "cut", dur: 0.2 } },
  pin: null, ...over,
});
const ctx = { absT: 2.5, hits: [], pre: 0, post: 0 };

describe("layerXf", () => {
  it("is identity with no effects", () => {
    expect(layerXf(layer(), { ...ctx, t: 0.5 })).toEqual(identity());
  });
  it("pushes in over the layer's duration", () => {
    const l = layer({ zoom: [1, 1.1] });
    expect(layerXf(l, { ...ctx, t: 0 }).scale).toBeCloseTo(1);
    expect(layerXf(l, { ...ctx, t: 1 }).scale).toBeCloseTo(1.1);
  });
  it("fade in runs 0 -> 1 then holds", () => {
    const l = layer({ fx: { ...layer().fx, in: { type: "fade", dur: 0.2 } } });
    expect(layerXf(l, { ...ctx, t: 0 }).opacity).toBe(0);
    expect(layerXf(l, { ...ctx, t: 0.1 }).opacity).toBeCloseTo(0.5);
    expect(layerXf(l, { ...ctx, t: 0.5 }).opacity).toBe(1);
  });
  it("fade out reaches 0 at the visible end", () => {
    const l = layer({ fx: { ...layer().fx, out: { type: "fade", dur: 0.2 } } });
    expect(layerXf(l, { ...ctx, t: 0.5 }).opacity).toBe(1);
    expect(layerXf(l, { ...ctx, t: 1 }).opacity).toBeCloseTo(0);
  });
  it("crossfade brings the layer in around the cut", () => {
    const l = layer({ fx: { ...layer().fx, transition: { type: "crossfade", dur: 0.2 } } });
    expect(layerXf(l, { ...ctx, t: -0.1, pre: 0.1 }).opacity).toBe(0);
    expect(layerXf(l, { ...ctx, t: 0.1, pre: 0.1 }).opacity).toBe(1);
  });
});

describe("in-effects never dip to black", () => {
  it.each(["zoom", "pop", "slide_up", "slide_left", "whip", "glitch"] as const)("%s keeps full opacity from the first frame", (type) => {
    for (const t of [0, 0.03, 0.1, 0.2]) {
      const l = layer({ fx: { ...layer().fx, in: { type, dur: 0.2 } } });
      expect(layerXf(l, { ...ctx, t }).opacity).toBe(1);
    }
  });
  it("keeps the frame covered while sliding", () => {
    const l = layer({ fx: { ...layer().fx, in: { type: "slide_up", dur: 0.2 } } });
    const xf = layerXf(l, { ...ctx, t: 0 });
    expect(xf.scale).toBeGreaterThanOrEqual(1 + (2 * xf.y) / 1920 - 1e-9);
  });
});

describe("beat effects", () => {
  const hits = [{ t: 1, s: 1 }, { t: 2, s: 0.5 }];
  it("finds the most recent hit", () => {
    expect(lastHit(hits, 0.5)).toBeNull();
    expect(lastHit(hits, 1.1)?.age).toBeCloseTo(0.1);
    expect(lastHit(hits, 2.2)?.s).toBe(0.5);
    expect(lastHit(hits, 3)).toBeNull(); // too old
  });
  it("bounce peaks on the hit and decays", () => {
    const on = loopFx("bounce", 0.1, 1, hits, 0).scale!;
    const later = loopFx("bounce", 0.1, 1.3, hits, 0).scale!;
    expect(on).toBeCloseTo(1.1);
    expect(later).toBeLessThan(on);
    expect(later).toBeGreaterThanOrEqual(1);
  });
  it("shake is deterministic", () => {
    expect(loopFx("shake", 0.1, 1.05, hits, 0)).toEqual(loopFx("shake", 0.1, 1.05, hits, 0));
  });
  it("buildHits keeps strong onsets inside the range, relative to its start", () => {
    const h = buildHits([[1, 0.9], [2, 0.2], [3, 0.8], [9, 1]], 0.5, 5);
    expect(h).toEqual([{ t: 0.5, s: 0.9 }, { t: 2.5, s: 0.8 }]);
  });
});

describe("transitionPad", () => {
  it("pads by half the transition on each side", () => {
    const a = layer({ in: 5 });
    const b = layer({ id: 2, fx: { ...layer().fx, transition: { type: "whip", dur: 0.3 } } });
    expect(transitionPad(a, b)).toEqual({ pre: 0, post: 0.15 });
  });
  it("cannot pre-roll before the start of a video's source", () => {
    const l = layer({ in: 0.05, fx: { ...layer().fx, transition: { type: "crossfade", dur: 0.4 } } });
    expect(transitionPad(l, undefined).pre).toBeCloseTo(0.05);
  });
});
