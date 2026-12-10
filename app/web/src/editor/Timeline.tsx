import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PlayerRef } from "@remotion/player";
import {
  FPS, layerEnd, moveLayer, reelDuration, slip, snapTime, sortedLayers, timelineIssues, trimLeft, trimRight,
  type Layer, type MediaItem, type Project,
} from "@reel/composition";

export const LABEL_W = 190;
const SONG_H = 46;
const RULER_H = 24;

interface Props {
  project: Project;
  layers: Layer[];
  media: Map<string, MediaItem>;
  selectedId: number | null;
  onSelect: (id: number | null) => void;
  player: PlayerRef | null;
  setLive: (layers: Layer[]) => void;
  commit: (base: Layer[]) => void;
}

type DragMode = "move" | "left" | "right" | "slip";

function Playhead({ player, pps, scroller }: { player: PlayerRef | null; pps: number; scroller: React.RefObject<HTMLDivElement | null> }) {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    if (!player) return;
    const cb = (e: { detail: { frame: number } }) => setFrame(e.detail.frame);
    player.addEventListener("frameupdate", cb);
    setFrame(player.getCurrentFrame());
    return () => player.removeEventListener("frameupdate", cb);
  }, [player]);
  const x = LABEL_W + (frame / FPS) * pps;
  useEffect(() => {
    const el = scroller.current;
    if (!el || !player?.isPlaying()) return;
    if (x > el.scrollLeft + el.clientWidth - 30 || x < el.scrollLeft + LABEL_W) el.scrollLeft = x - LABEL_W - 40;
  }, [x, player, scroller]);
  return <div className="tl-playhead" style={{ left: x }}><div className="tl-playhead-head" /></div>;
}

function rulerStep(pps: number) {
  for (const s of [0.1, 0.25, 0.5, 1, 2, 5, 10, 30]) if (s * pps >= 64) return s;
  return 60;
}

export function Timeline({ project, layers, media, selectedId, onSelect, player, setLive, commit }: Props) {
  const reelDur = reelDuration(project);
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [viewW, setViewW] = useState(900);
  const [zoom, setZoom] = useState<number | null>(null); // null = fit to window
  const [snapOn, setSnapOn] = useState(true);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewW(el.clientWidth));
    ro.observe(el);
    setViewW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const fit = Math.max(20, (viewW - LABEL_W - 24) / reelDur);
  const pps = zoom ?? fit;
  const ppsRef = useRef(pps);
  ppsRef.current = pps;
  const clampPps = (v: number) => Math.min(900, Math.max(15, v));

  // ctrl/cmd + wheel zooms around the cursor
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const tAt = (e.clientX - rect.left + el.scrollLeft - LABEL_W) / ppsRef.current;
      const next = clampPps(ppsRef.current * Math.exp(-e.deltaY * 0.0025));
      setZoom(next);
      requestAnimationFrame(() => { el.scrollLeft = tAt * next + LABEL_W - (e.clientX - rect.left); });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const ordered = useMemo(() => sortedLayers(layers), [layers]);
  const hitsRel = useMemo(
    () => project.song.onsets.filter(([t, s]) => s >= 0.7 && t >= project.range.start && t <= project.range.end).map(([t]) => t - project.range.start),
    [project.song.onsets, project.range],
  );
  const issues = useMemo(() => timelineIssues(layers, reelDur), [layers, reelDur]);
  const width = reelDur * pps;

  const seekTo = useCallback((sec: number) => {
    player?.seekTo(Math.round(Math.min(Math.max(0, sec), reelDur - 1 / FPS) * FPS));
  }, [player, reelDur]);

  const timeAt = (clientX: number) => {
    const rect = content.current!.getBoundingClientRect();
    return (clientX - rect.left - LABEL_W) / pps;
  };

  const scrub = (e: React.PointerEvent) => {
    e.preventDefault();
    player?.pause();
    seekTo(timeAt(e.clientX));
    const move = (ev: PointerEvent) => seekTo(timeAt(ev.clientX));
    const up = () => { window.removeEventListener("pointermove", move); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up, { once: true });
  };

  const startDrag = (e: React.PointerEvent, layer: Layer, mode: DragMode) => {
    e.stopPropagation();
    e.preventDefault();
    onSelect(layer.id);
    const x0 = e.clientX;
    const base = layers;
    const playheadSec = (player?.getCurrentFrame() ?? 0) / FPS;
    const targets = snapOn
      ? [0, reelDur, playheadSec, ...layers.filter((l) => l.id !== layer.id).flatMap((l) => [l.start, layerEnd(l)]), ...hitsRel]
      : [];
    const tol = 8 / pps;
    const clipDur = media.get(layer.mediaId)?.duration;
    let moved = false;
    const apply = (next: Layer) => setLive(base.map((l) => (l.id === layer.id ? next : l)));
    const onMove = (ev: PointerEvent) => {
      if (Math.abs(ev.clientX - x0) > 2) moved = true;
      const dt = (ev.clientX - x0) / pps;
      if (mode === "move") {
        const s = layer.start + dt;
        const a = snapTime(s, targets, tol);
        const b = snapTime(s + layer.dur, targets, tol) - layer.dur; // try the right edge too
        apply(moveLayer(layer, Math.abs(a - s) <= Math.abs(b - s) ? a : b, reelDur));
      } else if (mode === "left") apply(trimLeft(layer, snapTime(layer.start + dt, targets, tol)));
      else if (mode === "right") apply(trimRight(layer, snapTime(layerEnd(layer) + dt, targets, tol), reelDur, clipDur));
      else apply(slip(layer, layer.in - dt * layer.speed, clipDur));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      if (moved) commit(base);
      else seekTo(layer.start + 0.001);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp, { once: true });
  };

  const step = rulerStep(pps);
  const ticks = Array.from({ length: Math.floor(reelDur / step) + 1 }, (_, i) => i * step);
  const energyPts = useMemo(() => {
    const { energy, energyRate } = project.song;
    const a = Math.floor(project.range.start * energyRate);
    const b = Math.ceil(project.range.end * energyRate);
    return energy.slice(a, b).map((e, i) => `${((a + i) / energyRate - project.range.start) * pps},${SONG_H - 4 - e * (SONG_H - 10)}`).join(" ");
  }, [project.song, project.range, pps]);

  return (
    <div className="timeline">
      <div className="tl-toolbar">
        <b>Timeline</b>
        <button onClick={() => setZoom(clampPps(pps / 1.4))} aria-label="Zoom out">−</button>
        <input type="range" min={Math.log(15)} max={Math.log(900)} step={0.01} value={Math.log(pps)} onChange={(e) => setZoom(clampPps(Math.exp(Number(e.target.value))))} aria-label="Time scale" />
        <button onClick={() => setZoom(clampPps(pps * 1.4))} aria-label="Zoom in">+</button>
        <button onClick={() => setZoom(null)}>Fit</button>
        <span className="muted">{pps.toFixed(0)} px/s</span>
        <label className="muted"><input type="checkbox" checked={snapOn} onChange={(e) => setSnapOn(e.target.checked)} /> Snap to hits &amp; edges</label>
        <span className="muted hint">Drag = move · edges = trim · Alt+drag = slide the clip's source · Ctrl/⌘+wheel = zoom</span>
      </div>
      <div className="tl-scroll" ref={scroller} onPointerDown={(e) => { if (e.target === e.currentTarget) onSelect(null); }}>
        <div className="tl-content" ref={content} style={{ width: LABEL_W + width + 24 }}>
          {/* ruler */}
          <div className="tl-row tl-ruler" style={{ height: RULER_H }}>
            <div className="tl-label" style={{ width: LABEL_W }}>time</div>
            <div className="tl-track" style={{ width }} onPointerDown={scrub}>
              {ticks.map((t) => (
                <div key={t} className="tl-tick" style={{ left: t * pps }}><span>{t % 1 === 0 ? `${t}s` : t.toFixed(2)}</span></div>
              ))}
              {issues.gaps.map(([a, b], i) => (
                <div key={i} className="tl-gap" style={{ left: a * pps, width: (b - a) * pps }} title={`Gap with no picture: ${a.toFixed(2)}s to ${b.toFixed(2)}s`} />
              ))}
            </div>
          </div>
          {/* song row */}
          <div className="tl-row" style={{ height: SONG_H }}>
            <div className="tl-label" style={{ width: LABEL_W }}>♪ {project.song.name}</div>
            <div className="tl-track song" style={{ width }} onPointerDown={scrub}>
              <svg width={width} height={SONG_H}><polyline points={energyPts} fill="none" stroke="#ffb454" strokeWidth="1.5" /></svg>
              {hitsRel.map((t) => <div key={t} className="tl-hit" style={{ left: t * pps }} />)}
            </div>
          </div>
          {/* one row per clip */}
          {ordered.map((l, i) => {
            const m = media.get(l.mediaId);
            const tr = l.fx.transition;
            const sel = l.id === selectedId;
            const w = Math.max(8, l.dur * pps);
            return (
              <div key={l.id} className={`tl-row ${sel ? "sel" : ""}`} onPointerDown={(e) => { if (e.target === e.currentTarget) onSelect(l.id); }}>
                <div className="tl-label" style={{ width: LABEL_W }} onPointerDown={() => onSelect(l.id)} title={l.name}>
                  <span className="tl-num">{i + 1}</span>
                  {m && <img src={m.thumb} alt="" />}
                  <span className="tl-lname">{l.kind === "photo" ? "🖼 " : ""}{l.name.replace(/^WhatsApp Video /, "")}</span>
                  {l.pin && <span className="pin" title={`Pinned as ${l.pin}`}>📌</span>}
                </div>
                <div className="tl-track" style={{ width }} onPointerDown={scrub}>
                  {tr.type !== "cut" && (
                    <div className="tl-tr" style={{ left: (l.start - tr.dur / 2) * pps, width: tr.dur * pps }} title={`${tr.type} transition into this shot`} />
                  )}
                  <div
                    className={`tl-bar ${l.kind} ${sel ? "sel" : ""}`}
                    style={{ left: l.start * pps, width: w, backgroundImage: m ? `url(${m.thumb})` : undefined }}
                    onPointerDown={(e) => startDrag(e, l, e.altKey && l.kind === "video" ? "slip" : "move")}
                    title={`${l.name}\nstart ${l.start.toFixed(2)}s · length ${l.dur.toFixed(2)}s${l.kind === "video" ? ` · source ${l.in.toFixed(2)}s` : ""}`}
                  >
                    <div className="tl-handle left" onPointerDown={(e) => startDrag(e, l, "left")} />
                    {w > 56 && (
                      <span className="tl-chips">
                        {l.fx.in.type !== "none" && <i title="in effect">⇥{l.fx.in.type}</i>}
                        {l.fx.loop.type !== "none" && <i title="beat effect">♪{l.fx.loop.type}</i>}
                        {l.fx.out.type !== "none" && <i title="out effect">⇤{l.fx.out.type}</i>}
                      </span>
                    )}
                    <div className="tl-handle right" onPointerDown={(e) => startDrag(e, l, "right")} />
                  </div>
                </div>
              </div>
            );
          })}
          <Playhead player={player} pps={pps} scroller={scroller} />
        </div>
      </div>
    </div>
  );
}
