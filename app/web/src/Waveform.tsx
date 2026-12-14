import { useCallback, useEffect, useRef, useState } from "react";
import WaveSurfer from "wavesurfer.js";
import RegionsPlugin, { type Region } from "wavesurfer.js/dist/plugins/regions.esm.js";
import TimelinePlugin from "wavesurfer.js/dist/plugins/timeline.esm.js";
import { snapToBeat } from "@reel/composition";
import { fmt } from "./components";
import { Icon } from "./ui/Icon";
import { TimeField } from "./ui/TimeField";

interface Props {
  audioUrl: string;
  duration: number;
  beats: number[];
  energy: number[];
  energyRate: number;
  range: { start: number; end: number };
  onRangeChange: (r: { start: number; end: number }) => void;
  onReady?: (ws: WaveSurfer) => void;
}

const MIN_LEN = 3;
const MAX_LEN = 90;
const MAX_PPS = 800; // px per second at full zoom

export function Waveform({ audioUrl, duration, beats, energy, energyRate, range, onRangeChange, onReady }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const wsRef = useRef<WaveSurfer | null>(null);
  const regionRef = useRef<Region | null>(null);
  const beatsRef = useRef(beats);
  const cbRef = useRef(onRangeChange);
  const snapRef = useRef(false);
  const fitRef = useRef(1);
  const [pps, setPps] = useState(0); // 0 until ready
  const [snap, setSnap] = useState(false);
  const [playing, setPlaying] = useState(false);
  const dimRef = useRef<{ l: HTMLDivElement; r: HTMLDivElement } | null>(null);
  const ppsRef = useRef(0);
  beatsRef.current = beats;
  cbRef.current = onRangeChange;
  snapRef.current = snap;
  ppsRef.current = pps;

  /** Zoom to `next` px/s, keeping the time under `anchorX` (px from the left edge of the view) fixed. */
  const zoomTo = useCallback((next: number, anchorX?: number) => {
    const ws = wsRef.current;
    if (!ws || !el.current) return;
    const width = el.current.clientWidth;
    const clamped = Math.min(MAX_PPS, Math.max(fitRef.current, next));
    const x = anchorX ?? width / 2;
    const timeAtAnchor = (ws.getScroll() + x) / ppsRef.current;
    ws.zoom(clamped);
    ws.setScroll(Math.max(0, timeAtAnchor * clamped - x));
    ppsRef.current = clamped;
    setPps(clamped);
  }, []);

  /** Dim everything outside the selection. */
  const setDim = (start: number, end: number) => {
    const d = dimRef.current;
    if (!d) return;
    d.l.style.width = `${(start / duration) * 100}%`;
    d.r.style.width = `${(1 - end / duration) * 100}%`;
  };

  useEffect(() => {
    if (!el.current) return;
    const container = el.current;
    const regions = RegionsPlugin.create();
    const ws = WaveSurfer.create({
      container,
      url: audioUrl,
      height: 200,
      waveColor: "rgba(143,180,255,.72)",
      progressColor: "#8FB4FF",
      cursorColor: "#FF7B72",
      cursorWidth: 2,
      barWidth: 3,
      barGap: 3,
      barRadius: 2,
      minPxPerSec: 1,
      hideScrollbar: false,
      plugins: [regions, TimelinePlugin.create({ height: 22, style: { fontSize: "12px", color: "#9BA3B8", fontFamily: "\"Red Hat Mono\", monospace" } })],
    });
    wsRef.current = ws;

    ws.on("ready", () => {
      fitRef.current = container.clientWidth / duration;
      ppsRef.current = fitRef.current;
      setPps(fitRef.current);
      ws.zoom(fitRef.current);

      // beat lines + intensity curve live inside the scrolling wrapper so they zoom and scroll with the waveform
      const overlay = document.createElement("div");
      overlay.style.cssText = "position:absolute;left:0;right:0;top:0;height:200px;pointer-events:none;";
      const pts = energy
        .filter((_, i) => i % 3 === 0)
        .map((e, k) => `${((k * 3) / energyRate / duration) * 1000},${100 - e * 90}`)
        .join(" ");
      overlay.innerHTML =
        `<svg viewBox="0 0 1000 100" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%">` +
        `<polyline fill="none" stroke="#FFB454" stroke-width="2.2" vector-effect="non-scaling-stroke" points="${pts}"/></svg>` +
        beatsRef.current.map((b) => `<div style="position:absolute;top:0;bottom:0;width:1px;background:rgba(255,180,84,.16);left:${(b / duration) * 100}%"></div>`).join("");
      const dimL = document.createElement("div");
      const dimR = document.createElement("div");
      const dim = "position:absolute;top:0;bottom:0;background:rgba(5,6,10,.6);pointer-events:none;";
      dimL.style.cssText = dim + "left:0;"; dimR.style.cssText = dim + "right:0;";
      overlay.append(dimL, dimR);
      dimRef.current = { l: dimL, r: dimR };
      ws.getWrapper().appendChild(overlay);

      const region = regions.addRegion({
        start: range.start,
        end: range.end,
        color: "rgba(108,123,255,.16)",
        drag: true,
        resize: true,
        minLength: MIN_LEN,
        maxLength: MAX_LEN,
      });
      regionRef.current = region;
      setDim(region.start, region.end);
      region.on("update", () => setDim(region.start, region.end));
      region.on("update-end", () => {
        const b = beatsRef.current;
        const snapIt = (t: number) => (snapRef.current ? snapToBeat(t, b) : t);
        const start = snapIt(region.start);
        let end = snapIt(region.end);
        if (end - start < MIN_LEN) end = snapIt(start + MIN_LEN);
        region.setOptions({ start, end });
        setDim(start, end);
        cbRef.current({ start, end });
      });
      ws.on("play", () => setPlaying(true));
      ws.on("pause", () => setPlaying(false));
      ws.on("finish", () => setPlaying(false));
      onReady?.(ws);
    });

    // Ctrl/⌘ + wheel (and trackpad pinch) zooms around the cursor; plain wheel scrolls
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const rect = container.getBoundingClientRect();
      zoomTo(ppsRef.current * Math.exp(-e.deltaY * 0.01), e.clientX - rect.left);
    };
    container.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      container.removeEventListener("wheel", onWheel);
      regionRef.current = null;
      wsRef.current = null;
      ws.destroy();
    };
    // range intentionally not a dependency: it only seeds the initial region
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioUrl]);

  const fit = fitRef.current;
  const slider = pps && fit ? Math.log(pps / fit) / Math.log(MAX_PPS / fit) : 0;
  const showSelection = () => {
    const ws = wsRef.current;
    const r = regionRef.current;
    if (!ws || !r || !el.current) return;
    const span = Math.max(1, r.end - r.start);
    const next = Math.min(MAX_PPS, (el.current.clientWidth * 0.9) / span);
    ppsRef.current = ppsRef.current || fitRef.current;
    ws.zoom(next);
    ppsRef.current = next;
    setPps(next);
    ws.setScroll(Math.max(0, r.start * next - el.current.clientWidth * 0.05));
  };

  /** Set the selection from exact values (seconds). */
  const setRange = (start: number, end: number) => {
    const r = regionRef.current;
    if (!r) return;
    start = Math.max(0, Math.min(start, duration - MIN_LEN));
    end = Math.min(duration, Math.max(end, start + MIN_LEN));
    if (end - start > MAX_LEN) end = start + MAX_LEN;
    r.setOptions({ start, end });
    setDim(start, end);
    cbRef.current({ start, end });
  };

  const wholeSong = !pps || Math.abs(pps - fit) < 0.5;
  const togglePlay = () => {
    const ws = wsRef.current;
    if (!ws) return;
    if (ws.isPlaying()) ws.pause();
    else ws.play(range.start, range.end);
  };

  return (
    <section className="wave-panel" aria-label="Song waveform and selection">
      <div className="wave-top">
        <span className="eyebrow">Zoom</span>
        <input
          type="range" aria-label="Zoom" className="zoom-range" min={0} max={1} step={0.01} value={slider} disabled={!pps}
          onChange={(e) => zoomTo(fit * Math.pow(MAX_PPS / fit, Number(e.target.value)))}
        />
        <button className={`mini ${wholeSong ? "on" : ""}`} onClick={() => zoomTo(fit)} disabled={!pps}>Whole song</button>
        <button className="mini" onClick={showSelection} disabled={!pps}>Zoom to selection</button>
        <span className="mono muted hint">Ctrl/⌘ + wheel to zoom</span>
      </div>
      <div className="wave-well"><div ref={el} /></div>
      <div className="wave-tools">
        <TimeField label="Start" value={range.start} onCommit={(v) => setRange(v, range.end)} />
        <TimeField label="End" value={range.end} onCommit={(v) => setRange(range.start, v)} />
        <label className="check-line"><input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} /> Snap to beats</label>
        <button className="play-sel" onClick={togglePlay} disabled={!pps}>
          <Icon name={playing ? "pause" : "play_arrow"} className="accent" />{playing ? "Pause" : "Play selection"}
        </button>
      </div>
      <p className="sr-only">Selection {fmt(range.start)} to {fmt(range.end)}</p>
    </section>
  );
}
