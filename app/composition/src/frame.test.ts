import { describe, expect, it } from "vitest";
import { frameFor, frameStyle, isDefaultFrame, normalizeFrame } from "./frame";

describe("frame", () => {
  it("default framing adds no styles", () => {
    expect(frameStyle(undefined)).toEqual({});
    expect(frameStyle({ zoom: 1, x: 0, y: 0 })).toEqual({});
    expect(isDefaultFrame(undefined)).toBe(true);
  });
  it("zoom scales around the same point the crop is panned to", () => {
    const s = frameStyle({ zoom: 2, x: -1, y: 1 });
    expect(s.objectPosition).toBe("0.00% 100.00%");
    expect(s.transformOrigin).toBe(s.objectPosition);
    expect(s.transform).toBe("scale(2)");
  });
  it("clamps out-of-range values so edges never show", () => {
    expect(normalizeFrame({ zoom: 0.5, x: 5, y: -5 })).toEqual({ zoom: 1, x: 1, y: -1 });
    expect(normalizeFrame({ zoom: 9 }).zoom).toBe(3);
    expect(normalizeFrame(null)).toEqual({ zoom: 1, x: 0, y: 0 });
  });
  it("frameFor uses the framing of the part a layer plays, else the media default", () => {
    const a = { zoom: 2, x: 0.5, y: 0 };
    const b = { zoom: 1.5, x: -0.5, y: 0.2 };
    const m = { segments: [{ in: 1, out: 3, frame: a }, { in: 5, out: 8, frame: b }, { in: 9, out: 10 }], frame: { zoom: 1.2, x: 0, y: 0 } };
    expect(frameFor(m, 1.2, 2.5)).toEqual(a);
    expect(frameFor(m, 5, 7.9)).toEqual(b);
    expect(frameFor(m, 9.1, 9.8)).toEqual({ zoom: 1.2, x: 0, y: 0 }); // part without its own framing -> media default
    expect(frameFor({ segments: [{ in: 0, out: 2 }] }, 0, 1)).toBeUndefined();
  });
});
