import { ARC_INFO, followLengths, type ArcId, type SongInfo } from "@reel/composition";

/** Sparkline of cut speed through the reel (higher = faster cuts). */
export function ArcCurve({ arc, width = 320, height = 64, song, range }: { arc: ArcId; width?: number; height?: number; song?: SongInfo; range?: { start: number; end: number } }) {
  const f = ARC_INFO[arc].shotLength;
  const lengths = arc === "follow" && song && range ? followLengths(song, range.start, range.end, 60) : null;
  const pts = Array.from({ length: 61 }, (_, i) => {
    const u = i / 60;
    const speed = 1 - ((lengths ? lengths[i] : f(u)) - 0.35) / 1.95; // 0 = slow, 1 = fast
    return `${(u * width).toFixed(1)},${(height - 6 - speed * (height - 12)).toFixed(1)}`;
  });
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} aria-label={`${ARC_INFO[arc].label} pacing curve`}>
      <line x1="0" x2={width} y1={height / 2} y2={height / 2} stroke="#2C3347" strokeDasharray="2 4" />
      <polyline points={pts.join(" ")} fill="none" stroke="#FFB454" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export const fmt = (s: number) => {
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r.toFixed(2).padStart(5, "0")}`;
};

/** "WhatsApp Video 2026-12-08 at 23.48.50.mp4" → "23.48.50.mp4" (other names are left alone). */
export const shortName = (n: string) => n.replace(/^WhatsApp (Video|Image) \d{4}-\d\d-\d\d at /, "");
