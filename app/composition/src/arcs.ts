import type { ArcId, SongInfo } from "./types";

/**
 * Pacing arcs. `shotLength(u)` mirrors the Python planner (engine/reel_engine/plan.py ARCS):
 * the target length in seconds of a shot at progress u (0..1) through the reel.
 */
export interface ArcInfo {
  id: ArcId;
  label: string;
  tagline: string;
  description: string;
  differs: string;
  bestFor: string;
  shotLength: (u: number) => number;
}

export const ARC_INFO: Record<ArcId, ArcInfo> = {
  follow: {
    id: "follow",
    label: "Follow the music",
    tagline: "Fast where the song is busy, slow where it's calm",
    description:
      "Reads your song and sets the speed from it: dense, loud passages get quick cuts, calm passages get long relaxed takes. No fixed pattern: the shape of the edit is the shape of the music.",
    differs: "The only style that adapts to your song. The other three are fixed patterns laid over any track.",
    bestFor: "Songs with clear verses, builds and drops; when you want the edit to feel like the music.",
    // Not a function of progress: it depends on the song. See followLengths(). This is only a flat fallback.
    shotLength: () => 1.1,
  },
  wave: {
    id: "wave",
    label: "Wave",
    tagline: "Slow, fast, slow, fast",
    description:
      "The pace rises and falls like breathing: long, calm takes give way to a burst of quick cuts, ease off, then surge again before a closing shot.",
    differs: "Two energy peaks. Never settles into one speed, so it holds attention the longest.",
    bestFor: "Songs with verse and chorus shifts, mixed footage, longer reels.",
    shotLength: (u) => 0.35 + 1.9 * (0.5 + 0.5 * Math.cos(2 * Math.PI * 1.5 * u)),
  },
  build: {
    id: "build",
    label: "Build",
    tagline: "Starts calm, ends in a flurry",
    description:
      "Opens with long, relaxed takes that keep getting shorter, speeding up until the cuts land rapid-fire on the song's hits.",
    differs: "One steady ramp up. The biggest energy comes last, so the ending feels like a payoff.",
    bestFor: "Songs that build toward a drop or chorus, reveal-style reels.",
    shotLength: (u) => 2.3 - 1.95 * u ** 1.3,
  },
  bookend: {
    id: "bookend",
    label: "Bookend",
    tagline: "Fast, relaxed middle, fast",
    description:
      "Hits hard with quick cuts to hook the viewer, relaxes into longer takes in the middle, then speeds up again to finish strong.",
    differs: "Fast at both ends, calm in the middle. The most room to let a moment breathe.",
    bestFor: "Short hooks, story moments in the middle, strong first and last seconds.",
    shotLength: (u) => 0.35 + 1.9 * Math.sin(Math.PI * u) ** 1.5,
  },
};

export const ARC_ORDER: ArcId[] = ["follow", "wave", "build", "bookend"];

/**
 * Preview of the "follow" style: target shot length (s) at `n` evenly spaced points through the range.
 * Mirrors follow_curve() in engine/reel_engine/plan.py (the planner is authoritative; this only draws
 * the style card). Activity = 60% intensity + 40% hit density in a +/-1 s window, stretched between the range's own
 * 10th and 90th percentile.
 */
export function followLengths(song: SongInfo, start: number, end: number, n = 60): number[] {
  const times = song.onsets.map(([t]) => t);
  const strengths = song.onsets.map(([, s]) => s);
  const inside = strengths.filter((_, i) => times[i] >= start && times[i] <= end).sort((a, b) => a - b);
  const top = inside.length ? inside[Math.floor(0.9 * (inside.length - 1))] || 1 : 1;
  const norm = strengths.map((s) => Math.min(1, s / top));
  const density = (t: number) => {
    let sum = 0;
    for (let i = 0; i < times.length; i++) if (times[i] >= t - 1 && times[i] <= t + 1) sum += norm[i];
    return sum / 2;
  };
  const e = song.energy.filter((x) => x > 0.05).sort((a, b) => a - b);
  const pct = (q: number) => (e.length ? e[Math.floor(q * (e.length - 1))] : q);
  const p10 = pct(0.1);
  const p90 = pct(0.9);
  const intensity = (a: number, b: number) => {
    const i0 = Math.floor(a * song.energyRate);
    const i1 = Math.max(i0 + 1, Math.floor(b * song.energyRate));
    const seg = song.energy.slice(i0, i1);
    const m = seg.length ? seg.reduce((x, y) => x + y, 0) / seg.length : p10;
    return Math.min(1, Math.max(0, (m - p10) / (p90 - p10 || 1)));
  };
  const q = (arr: number[], f: number) => [...arr].sort((x, y) => x - y)[Math.floor(f * (arr.length - 1))];
  const dens: number[] = [];
  for (let t = start; t < end; t += 0.25) dens.push(density(t));
  const d90 = (dens.length ? q(dens, 0.9) : 1) || 1;
  const activity = (t: number) => 0.6 * intensity(Math.max(0, t - 1), t + 1) + 0.4 * Math.min(1, density(t) / d90);
  const acts: number[] = [];
  for (let t = start; t < end; t += 0.25) acts.push(activity(t));
  const lo = acts.length ? q(acts, 0.1) : 0;
  const hi = Math.max(acts.length ? q(acts, 0.9) : 1, lo + 0.12);
  return Array.from({ length: n + 1 }, (_, k) => {
    const t = start + ((end - start) * k) / n;
    const act = Math.min(1, Math.max(0, (activity(t) - lo) / (hi - lo)));
    return 2.2 - 1.85 * act ** 1.2;
  });
}
