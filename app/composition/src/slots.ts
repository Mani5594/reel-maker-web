/** Nearest beat/onset time to t. Returns t unchanged if the list is empty. */
export function snapToBeat(t: number, beats: number[]): number {
  if (beats.length === 0) return t;
  let best = beats[0];
  for (const b of beats) if (Math.abs(b - t) < Math.abs(best - t)) best = b;
  return best;
}
