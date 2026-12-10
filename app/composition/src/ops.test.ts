import { describe, expect, it } from "vitest";
import { setSourceRange, duplicateLayer, layerFromMedia, moveLayer, pinsFor, replaceMedia, slip, snapTime, splitLayer, timelineIssues, trimLeft, trimRight } from "./ops";
import type { Layer, MediaItem } from "./types";

const base = (over: Partial<Layer> = {}): Layer => ({
  id: 1, kind: "video", mediaId: "m", name: "a", src: "a", srcOriginal: "a",
  start: 2, dur: 1, in: 3, speed: 1, zoom: [1, 1.06], pan: [0, 0],
  fx: { in: { type: "zoom", dur: 0.2 }, out: { type: "fade", dur: 0.3 }, loop: { type: "bounce", amp: 0.06 }, transition: { type: "whip", dur: 0.2 } },
  pin: null, ...over,
});
const media = (over: Partial<MediaItem> = {}): MediaItem => ({
  id: "x", kind: "video", name: "x.mp4", duration: 10, width: 540, height: 960, src: "p", srcOriginal: "o", thumb: "t", ...over,
});

describe("trimLeft", () => {
  it("keeps the picture anchored: the in-point moves with the edge", () => {
    const l = trimLeft(base(), 2.4);
    expect(l.start).toBeCloseTo(2.4);
    expect(l.dur).toBeCloseTo(0.6);
    expect(l.in).toBeCloseTo(3.4);
    expect(l.start + l.dur).toBeCloseTo(3); // right edge unchanged
  });
  it("cannot reveal footage before the start of the source", () => {
    const l = trimLeft(base({ in: 0.2 }), 1.0);
    expect(l.in).toBe(0);
    expect(l.start).toBeCloseTo(1.8);
  });
  it("cannot go below the minimum length or before time zero", () => {
    expect(trimLeft(base(), 5).dur).toBeCloseTo(0.1);
    expect(trimLeft(base({ start: 0.3, in: 9 }), -5).start).toBe(0);
  });
  it("leaves a photo's in-point alone", () => {
    expect(trimLeft(base({ kind: "photo", in: 0 }), 2.5).in).toBe(0);
  });
});

describe("trimRight", () => {
  it("is limited by the end of the source clip", () => {
    expect(trimRight(base({ in: 8 }), 9, 20, 10).dur).toBeCloseTo(2);
  });
  it("respects speed when limiting by the source", () => {
    expect(trimRight(base({ in: 8, speed: 2 }), 9, 20, 10).dur).toBeCloseTo(1);
  });
  it("is limited by the end of the reel and a minimum length", () => {
    expect(trimRight(base(), 99, 5, 100).dur).toBeCloseTo(3);
    expect(trimRight(base(), 0, 5, 100).dur).toBeCloseTo(0.1);
  });
});

describe("slip / move", () => {
  it("slip changes the in-point only, clamped to the source", () => {
    expect(slip(base(), 20, 10).in).toBeCloseTo(9);
    expect(slip(base(), -3, 10).in).toBe(0);
    expect(slip(base(), 5, 10).start).toBe(2);
  });
  it("move keeps the layer inside the reel", () => {
    expect(moveLayer(base(), -1, 20).start).toBe(0);
    expect(moveLayer(base(), 50, 20).start).toBe(19);
  });
});

describe("setSourceRange", () => {
  it("sets the in-point and length from a source range, keeping the timeline start", () => {
    const l = setSourceRange(base(), 4, 6.5, 20, 10);
    expect(l.in).toBe(4);
    expect(l.dur).toBeCloseTo(2.5);
    expect(l.start).toBe(2);
  });
  it("divides by speed", () => {
    expect(setSourceRange(base({ speed: 2 }), 4, 8, 20, 10).dur).toBeCloseTo(2);
  });
  it("stays inside the source and keeps a minimum length", () => {
    const l = setSourceRange(base(), 9.99, 50, 20, 10);
    expect(l.in + l.dur).toBeLessThanOrEqual(10 + 1e-6);
    expect(l.dur).toBeGreaterThanOrEqual(0.1 - 1e-9);
  });
  it("is limited by the end of the reel", () => {
    expect(setSourceRange(base({ start: 18 }), 0, 9, 20, 10).dur).toBeCloseTo(2);
  });
});

describe("split / duplicate", () => {
  it("split produces two contiguous layers that together use the same source", () => {
    const out = splitLayer([base()], 1, 2.4)!;
    expect(out).toHaveLength(2);
    const [a, b] = out;
    expect(a.start + a.dur).toBeCloseTo(b.start);
    expect(b.in).toBeCloseTo(3.4);
    expect(a.dur + b.dur).toBeCloseTo(1);
    expect(a.fx.out.type).toBe("none");
    expect(b.fx.in.type).toBe("none");
    expect(b.fx.transition.type).toBe("cut");
    expect(b.id).not.toBe(a.id);
  });
  it("refuses to split too close to an edge", () => {
    expect(splitLayer([base()], 1, 2.05)).toBeNull();
    expect(splitLayer([base()], 1, 5)).toBeNull();
  });
  it("duplicate adds a copy after the original, unpinned", () => {
    const r = duplicateLayer([base({ pin: "finale" })], 1, 20)!;
    expect(r.layers).toHaveLength(2);
    expect(r.layers[1].start).toBeCloseTo(3);
    expect(r.layers[1].pin).toBeNull();
  });
});

describe("media", () => {
  it("builds sensible layers from media", () => {
    expect(layerFromMedia(media(), 1, 5, 20).dur).toBe(2);
    expect(layerFromMedia(media({ duration: 0.8 }), 1, 5, 20).dur).toBeCloseTo(0.8);
    const p = layerFromMedia(media({ kind: "photo", duration: 0 }), 19.5, 5, 20);
    expect(p.dur).toBe(1.5);
    expect(p.start).toBeCloseTo(18.5);
  });
  it("replacing media keeps timing and pulls the in-point inside the new source", () => {
    const r = replaceMedia(base({ in: 8 }), media({ id: "y", duration: 5 }));
    expect(r.mediaId).toBe("y");
    expect(r.in).toBeCloseTo(4);
    expect(r.start).toBe(2);
  });
});

describe("snap / pins / issues", () => {
  it("snaps within tolerance only", () => {
    expect(snapTime(1.02, [0, 1, 2], 0.05)).toBe(1);
    expect(snapTime(1.3, [0, 1, 2], 0.05)).toBe(1.3);
  });
  it("pins carry the source moment of pinned videos", () => {
    expect(pinsFor([base({ pin: "finale", in: 1.13, dur: 1.47 }), base({ id: 2 })])).toEqual([
      { mediaId: "m", start: 1.13, end: 2.6, role: "finale" },
    ]);
  });
  it("finds gaps", () => {
    const issues = timelineIssues([base({ start: 1, dur: 1 }), base({ id: 2, start: 3, dur: 1 })], 5);
    expect(issues.gaps).toEqual([[0, 1], [2, 3], [4, 5]]);
  });

  it("carries the media framing onto new and replaced layers", () => {
    const frame = { zoom: 1.4, x: 0.3, y: -0.2 };
    expect(layerFromMedia(media({ frame }), 1, 5, 20).frame).toEqual(frame);
    expect(replaceMedia(base({}), media({ id: "z", frame })).frame).toEqual(frame);
    expect(layerFromMedia(media(), 1, 5, 20).frame).toBeUndefined();
  });
});
