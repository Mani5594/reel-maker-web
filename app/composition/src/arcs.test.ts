import { describe, expect, it } from "vitest";
import { ARC_INFO, followLengths } from "./arcs";
import type { SongInfo } from "./types";

describe("arcs", () => {
  it("build gets steadily faster (shots get shorter)", () => {
    const len = [0, 0.25, 0.5, 0.75, 1].map((u) => ARC_INFO.build.shotLength(u));
    for (let i = 1; i < len.length; i++) expect(len[i]).toBeLessThan(len[i - 1]);
  });
  it("bookend is fast at both ends and slowest in the middle", () => {
    const f = ARC_INFO.bookend.shotLength;
    expect(f(0)).toBeLessThan(f(0.5));
    expect(f(1)).toBeLessThan(f(0.5));
  });
  it("wave has two fast peaks (shot-length minima) and starts slow", () => {
    const f = ARC_INFO.wave.shotLength;
    expect(f(0)).toBeGreaterThan(2);
    expect(f(1 / 3)).toBeLessThan(0.5);
    expect(f(1)).toBeLessThan(0.5);
    expect(f(2 / 3)).toBeGreaterThan(2);
  });
  it("follow: short shots where the song is busy, long where it is calm", () => {
    const onsets: [number, number][] = [];
    for (let i = 0; i < 30; i++) onsets.push([i, 0.3]);
    for (let i = 0; i < 150; i++) onsets.push([30 + i * 0.2, 1]);
    const song = { duration: 60, bpm: 100, beats: [], onsets, energy: [...Array(300).fill(0.15), ...Array(300).fill(0.9)], energyRate: 10 } as unknown as SongInfo;
    const len = followLengths(song, 0, 60, 60); // index 15 ≈ 15 s (calm), 45 ≈ 45 s (busy)
    expect(len[15]).toBeGreaterThan(1.8);
    expect(len[45]).toBeLessThan(0.6);
  });
});
