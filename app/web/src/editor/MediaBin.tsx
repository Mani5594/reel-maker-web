import type { MediaItem } from "@reel/composition";

export function MediaBin({ media, onPick, title = "Media", hint }: { media: MediaItem[]; onPick: (m: MediaItem) => void; title?: string; hint?: string }) {
  return (
    <div className="bin">
      <h3>{title}</h3>
      {hint && <p className="muted">{hint}</p>}
      <div className="tiles small">
        {media.map((m) => (
          <button key={m.id} className="tile" title={m.name} onClick={() => onPick(m)}>
            <img src={m.thumb} alt={m.name} />
            <span className="badge">{m.kind === "video" ? `▶ ${m.duration.toFixed(1)}s` : "photo"}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
