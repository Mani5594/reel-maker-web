import { ARC_INFO, followLengths, type ArcId, type SongInfo } from "@reel/composition";

/** Sparkline of cut speed through the reel (higher = faster cuts). */
export function ArcCurve({ arc, width = 260, height = 60, song, range }: { arc: ArcId; width?: number; height?: number; song?: SongInfo; range?: { start: number; end: number } }) {
  const f = ARC_INFO[arc].shotLength;
  const lengths = arc === "follow" && song && range ? followLengths(song, range.start, range.end, 60) : null;
  const pts = Array.from({ length: 61 }, (_, i) => {
    const u = i / 60;
    const speed = 1 - ((lengths ? lengths[i] : f(u)) - 0.35) / 1.95; // 0 = slow, 1 = fast
    return `${(u * width).toFixed(1)},${(height - 6 - speed * (height - 12)).toFixed(1)}`;
  });
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} aria-label={`${ARC_INFO[arc].label} pacing curve`}>
      <line x1="0" x2={width} y1={height - 6} y2={height - 6} stroke="#343a4a" />
      <polyline points={pts.join(" ")} fill="none" stroke="#8fb4ff" strokeWidth="2.5" strokeLinejoin="round" />
      <text x="2" y="10" fontSize="9" fill="#8b93a7">fast</text>
      <text x="2" y={height - 9} fontSize="9" fill="#8b93a7">slow</text>
    </svg>
  );
}

export const fmt = (s: number) => {
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r.toFixed(2).padStart(5, "0")}`;
};
