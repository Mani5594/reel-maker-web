import { useEffect, useRef, useState } from "react";
import type { PlayerRef } from "@remotion/player";
import { FPS } from "@reel/composition";
import { fmt } from "../components";
import { Icon } from "../ui/Icon";

interface Props {
  player: PlayerRef | null;
  durationFrames: number;
  /** strong hits of the song, seconds from the start of the reel */
  hits: number[];
}

/** Play/pause, a scrub bar with the song's hits marked in amber, the time, and mute. */
export function Transport({ player, durationFrames, hits }: Props) {
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const dur = durationFrames / FPS;

  useEffect(() => {
    if (!player) return;
    const onFrame = (e: { detail: { frame: number } }) => setFrame(e.detail.frame);
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    player.addEventListener("frameupdate", onFrame);
    player.addEventListener("play", onPlay);
    player.addEventListener("pause", onPause);
    player.addEventListener("ended", onPause);
    setFrame(player.getCurrentFrame());
    setPlaying(player.isPlaying());
    setMuted(player.isMuted());
    return () => {
      player.removeEventListener("frameupdate", onFrame);
      player.removeEventListener("play", onPlay);
      player.removeEventListener("pause", onPause);
      player.removeEventListener("ended", onPause);
    };
  }, [player]);

  const seekAt = (clientX: number) => {
    const r = bar.current!.getBoundingClientRect();
    const u = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    player?.seekTo(Math.round(u * (durationFrames - 1)));
  };
  const scrub = (e: React.PointerEvent) => {
    e.preventDefault();
    seekAt(e.clientX);
    const mv = (ev: PointerEvent) => seekAt(ev.clientX);
    window.addEventListener("pointermove", mv);
    window.addEventListener("pointerup", () => window.removeEventListener("pointermove", mv), { once: true });
  };

  const u = durationFrames > 1 ? frame / (durationFrames - 1) : 0;
  return (
    <div className="transport">
      <button className="play-btn" onClick={() => player?.toggle()} aria-label={playing ? "Pause" : "Play reel"} disabled={!player}>
        <Icon name={playing ? "pause" : "play_arrow"} fill />
      </button>
      <div className="transport-mid">
        <div className="scrub" ref={bar} onPointerDown={scrub} role="slider" aria-label="Position" aria-valuemin={0} aria-valuemax={Math.round(dur * 100) / 100} aria-valuenow={Math.round((frame / FPS) * 100) / 100}>
          <div className="scrub-fill" style={{ width: `${u * 100}%` }} />
          {hits.map((t) => <span key={t} className="scrub-hit" style={{ left: `${(t / dur) * 100}%` }} />)}
        </div>
        <div className="transport-times"><span className="mono">{fmt(frame / FPS)}</span><span className="mono muted">{fmt(dur)}</span></div>
      </div>
      <button className="icon-btn sm" aria-label={muted ? "Unmute" : "Mute audio"} title={muted ? "Unmute" : "Mute audio"} onClick={() => { if (!player) return; muted ? player.unmute() : player.mute(); setMuted(!muted); }}>
        <Icon name={muted ? "volume_off" : "volume_up"} />
      </button>
    </div>
  );
}
