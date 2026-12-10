import { describe, expect, it } from "vitest";
import { snapToBeat } from "./slots";

describe("snapToBeat", () => {
  const beats = [0, 0.5, 1, 1.5];
  it("snaps to the nearest beat", () => {
    expect(snapToBeat(1.3, beats)).toBe(1.5);
    expect(snapToBeat(1.2, beats)).toBe(1);
  });
  it("returns t when there are no beats", () => expect(snapToBeat(3.3, [])).toBe(3.3));
});
