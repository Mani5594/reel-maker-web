import { useEffect, useRef, useState } from "react";
import { ErrorBox } from "../ui/FieldError";
import { MAX_FRAME_ZOOM, frameStyle, isDefaultFrame, normalizeFrame, type Frame, type MediaItem, type Segment } from "@reel/composition";
import { createPortal } from "react-dom";
import { fmt } from "../components";
import { Icon } from "../ui/Icon";

interface Props {
  media: MediaItem;
  onSave: (patch: { segments: Segment[] | null; frame: Frame | null }) => Promise<void>;
  onClose: () => void;
}

const BOX_H = 460; // preview height in px; width follows 9:16
const BOX_W = Math.round((BOX_H * 9) / 16);
const MIN_PART = 0.3;
interface Part { in: number; out: number; frame: Frame }

const round2 = (n: number) => Number(n.toFixed(2));

/** Pick the parts of a clip the reel may use (each one acts as its own clip) and how each sits in the 9:16 frame. */
export function MediaEditor({ media, onSave, onClose }: Props) {
  const isVideo = media.kind === "video";
  const total = media.duration;
  const [parts, setParts] = useState<Part[]>(() =>
    isVideo && media.segments?.length
      ? media.segments.map((s) => ({ in: s.in, out: s.out, frame: normalizeFrame(s.frame ?? media.frame) }))
      : [{ in: 0, out: total, frame: normalizeFrame(media.frame) }],
  );
  const [active, setActive] = useState(0);
  const [time, setTime] = useState(parts[0].in);
  const [playing, setPlaying] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const part = parts[Math.min(active, parts.length - 1)];
  const partRef = useRef(part);
  partRef.current = part;

  const seek = (t: number) => {
    const c = Math.min(total, Math.max(0, t));
    setTime(c);
    if (video.current) video.current.currentTime = c;
  };

  // Loop the active part. timeupdate only fires ~4x/s, so poll every frame while playing, and also
  // handle `ended` (a part that runs to the end of the file would otherwise stop there).
  useEffect(() => {
    const v = video.current;
    if (!playing || !v) return;
    let raf = 0;
    const loop = () => {
      const p = partRef.current;
      if (v.currentTime >= p.out - 0.04 || v.currentTime < p.in - 0.3) v.currentTime = p.in;
      setTime(v.currentTime);
      raf = requestAnimationFrame(loop);
    };
    const onEnded = () => { v.currentTime = partRef.current.in; void v.play(); };
    v.addEventListener("ended", onEnded);
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); v.removeEventListener("ended", onEnded); };
  }, [playing]);

  const togglePlay = () => {
    const v = video.current;
    if (!v) return;
    if (playing) { v.pause(); setPlaying(false); return; }
    if (v.currentTime < part.in || v.currentTime >= part.out - 0.05) v.currentTime = part.in;
    v.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
  };

  // neighbours bound how far a part can grow or move
  const bounds = (i: number) => ({ lo: i > 0 ? parts[i - 1].out : 0, hi: i < parts.length - 1 ? parts[i + 1].in : total });
  const update = (i: number, patch: Partial<Part>) => setParts((ps) => ps.map((p, k) => (k === i ? { ...p, ...patch } : p)));

  const dragPart = (i: number, mode: "in" | "out" | "move") => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setActive(i);
    const w = bar.current!.getBoundingClientRect().width;
    const x0 = e.clientX;
    const p0 = parts[i];
    const { lo, hi } = bounds(i);
    const mv = (ev: PointerEvent) => {
      const ds = ((ev.clientX - x0) / w) * total;
      if (mode === "in") update(i, { in: Math.min(Math.max(lo, p0.in + ds), p0.out - MIN_PART) });
      else if (mode === "out") update(i, { out: Math.max(Math.min(hi, p0.out + ds), p0.in + MIN_PART) });
      else {
        const span = p0.out - p0.in;
        const a = Math.min(Math.max(lo, p0.in + ds), hi - span);
        update(i, { in: a, out: a + span });
      }
    };
    window.addEventListener("pointermove", mv);
    window.addEventListener("pointerup", (ev) => {
      window.removeEventListener("pointermove", mv);
      // a click (not a drag) on a part just moves the playhead there
      if (mode === "move" && Math.abs(ev.clientX - x0) < 4) {
        const rect = bar.current!.getBoundingClientRect();
        seek(((ev.clientX - rect.left) / rect.width) * total);
      }
    }, { once: true });
  };

  const seekFromBar = (e: React.PointerEvent) => {
    const rect = bar.current!.getBoundingClientRect();
    const at = (cx: number) => {
      const t = ((cx - rect.left) / rect.width) * total;
      seek(t);
      const k = partsRef.current.findIndex((p) => t >= p.in && t <= p.out);
      if (k >= 0) setActive(k);
    };
    at(e.clientX);
    const mv = (ev: PointerEvent) => at(ev.clientX);
    window.addEventListener("pointermove", mv);
    window.addEventListener("pointerup", () => window.removeEventListener("pointermove", mv), { once: true });
  };
  const partsRef = useRef(parts);
  partsRef.current = parts;

  const split = () => {
    const i = parts.findIndex((p) => time > p.in + MIN_PART && time < p.out - MIN_PART);
    if (i < 0) { setError("Move the playhead inside a part (at least 0.3 s from its ends) to split it."); return; }
    setError(null);
    const p = parts[i];
    setParts([...parts.slice(0, i), { ...p, out: time }, { ...p, in: time }, ...parts.slice(i + 1)]);
    setActive(i + 1);
  };
  const addPart = () => {
    // a new part in the biggest free gap
    const edges = [0, ...parts.flatMap((p) => [p.in, p.out]), total];
    let best = { a: 0, b: 0 };
    for (let k = 0; k < edges.length; k += 2) if (edges[k + 1] - edges[k] > best.b - best.a) best = { a: edges[k], b: edges[k + 1] };
    if (best.b - best.a < MIN_PART + 0.1) { setError("No free space left: trim or delete a part first."); return; }
    setError(null);
    const len = Math.min(2, best.b - best.a);
    const np: Part = { in: best.a, out: best.a + len, frame: part.frame };
    const next = [...parts, np].sort((x, y) => x.in - y.in);
    setParts(next);
    setActive(next.indexOf(np));
    seek(np.in);
  };
  const remove = () => {
    if (parts.length < 2) return;
    setParts(parts.filter((_, k) => k !== active));
    setActive(Math.max(0, active - 1));
  };

  const setFrame = (patch: Partial<Frame>) => update(active, { frame: normalizeFrame({ ...part.frame, ...patch }) });
  const dragFrame = (e: React.PointerEvent) => {
    e.preventDefault();
    const x0 = e.clientX, y0 = e.clientY, f0 = part.frame;
    const mv = (ev: PointerEvent) =>
      update(active, { frame: normalizeFrame({ ...f0, x: f0.x - ((ev.clientX - x0) / BOX_W) * 2, y: f0.y - ((ev.clientY - y0) / BOX_H) * 2 }) });
    window.addEventListener("pointermove", mv);
    window.addEventListener("pointerup", () => window.removeEventListener("pointermove", mv), { once: true });
  };

  const whole = parts.length === 1 && parts[0].in < 0.05 && parts[0].out > total - 0.05;
  async function save() {
    setSaving(true);
    setError(null);
    const fr = (f: Frame): Frame => ({ zoom: round2(f.zoom), x: round2(f.x), y: round2(f.y) });
    try {
      if (!isVideo || whole) {
        await onSave({ segments: null, frame: isDefaultFrame(parts[0].frame) ? null : fr(parts[0].frame) });
      } else {
        await onSave({
          segments: parts.map((p) => ({ in: round2(p.in), out: round2(p.out), ...(isDefaultFrame(p.frame) ? {} : { frame: fr(p.frame) }) })),
          frame: null,
        });
      }
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  }

  const pct = (t: number) => `${(t / total) * 100}%`;
  const used = parts.reduce((a, p) => a + p.out - p.in, 0);
  // dim the gaps between parts
  const gaps: [number, number][] = [];
  let cur = 0;
  for (const p of parts) { if (p.in > cur) gaps.push([cur, p.in]); cur = p.out; }
  if (cur < total) gaps.push([cur, total]);

  // Esc closes the editor
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !(e.target as HTMLElement).closest("input")) onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const slider = (label: string, value: string, input: React.ReactNode, hot = false) => (
    <label className="slider-block"><span className="slider-head"><span className="eyebrow">{label}</span><span className={`mono ${hot ? "accent" : ""}`}>{value}</span></span>{input}</label>
  );

  return createPortal(
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="me-title">
        <header className="sheet-head">
          <h2 id="me-title" title={media.name}>{media.name}<span className="muted mono"> · {isVideo ? fmt(total) : "photo"}</span></h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close clip editor"><Icon name="close" /></button>
        </header>
        <div className="me-grid">
          <div className="me-stage">
            <div className="frame-box" style={{ width: BOX_W, height: BOX_H }} onPointerDown={dragFrame} title="Drag to choose what stays in view">
              {isVideo ? (
                <video ref={video} src={media.src} muted playsInline preload="auto" style={{ width: "100%", height: "100%", objectFit: "cover", ...frameStyle(part.frame) }} />
              ) : (
                <img src={media.src} alt="" draggable={false} style={{ width: "100%", height: "100%", objectFit: "cover", ...frameStyle(part.frame) }} />
              )}
              <div className="safe" aria-hidden />
            </div>
            <p className="muted center">What you see is the 9:16 reel frame. Drag to move the picture.</p>
          </div>
          <div className="me-side">
            <div className="me-section">
              <h4>Framing{isVideo && parts.length > 1 ? ` · part ${active + 1}` : ""}</h4>
              {slider("Zoom", `${Math.round(part.frame.zoom * 100)}%`, <input type="range" min={1} max={MAX_FRAME_ZOOM} step={0.01} value={part.frame.zoom} onChange={(e) => setFrame({ zoom: Number(e.target.value) })} />, true)}
              {slider("Horizontal", `${Math.round(part.frame.x * 50)}%`, <input type="range" min={-1} max={1} step={0.01} value={part.frame.x} onChange={(e) => setFrame({ x: Number(e.target.value) })} />)}
              {slider("Vertical", `${Math.round(part.frame.y * 50)}%`, <input type="range" min={-1} max={1} step={0.01} value={part.frame.y} onChange={(e) => setFrame({ y: Number(e.target.value) })} />)}
              <div><button className="mini-btn" onClick={() => update(active, { frame: { zoom: 1, x: 0, y: 0 } })} disabled={isDefaultFrame(part.frame)}>Reset framing</button></div>
            </div>
            {isVideo && (
              <div className="me-section">
                <div className="me-section-head">
                  <h4>Allowed parts</h4>
                  <span className="mono muted">{parts.length} part{parts.length === 1 ? "" : "s"} · {fmt(used)} of {fmt(total)}</span>
                </div>
                <div className="me-bar" ref={bar} onPointerDown={seekFromBar} style={{ backgroundImage: `url(${media.thumb})` }}>
                  {gaps.map(([a, b], k) => <div key={k} className="me-dim" style={{ left: pct(a), width: pct(b - a) }} />)}
                  {parts.map((p, i) => (
                    <div key={i} className={`me-win ${i === active ? "on" : ""}`} style={{ left: pct(p.in), width: pct(p.out - p.in) }} onPointerDown={dragPart(i, "move")} title={`Part ${i + 1}`}>
                      <span className="me-num">{i + 1}</span>
                      {i === active && <><div className="h l" onPointerDown={dragPart(i, "in")} /><div className="h r" onPointerDown={dragPart(i, "out")} /></>}
                    </div>
                  ))}
                  <div className="me-head" style={{ left: pct(time) }} />
                </div>
                <div className="me-tools">
                  <button className="mini-btn" onClick={togglePlay}><Icon name={playing ? "pause" : "play_arrow"} className="accent" />{playing ? "Pause" : `Play part ${active + 1}`}</button>
                  <button className="mini-btn" onClick={split} title="Cut the part under the playhead into two"><Icon name="content_cut" className="accent" />Split at playhead</button>
                  <button className="mini-btn" onClick={addPart} title="Add another part in free space"><Icon name="add" className="accent" />Add part</button>
                  <button className="mini-btn danger" onClick={remove} disabled={parts.length < 2} title="Remove this part (it will not be used)"><Icon name="delete" />Delete part {active + 1}</button>
                  <span className="mono muted playhead-time">playhead {fmt(time)}</span>
                </div>
                <div className="me-times">
                  <label className="field"><span className="eyebrow">Part {active + 1} start (s)</span>
                    <input type="number" step={0.05} min={bounds(active).lo} max={part.out - MIN_PART} value={round2(part.in)} onChange={(e) => e.target.value !== "" && update(active, { in: Math.min(Math.max(bounds(active).lo, Number(e.target.value)), part.out - MIN_PART) })} /></label>
                  <label className="field"><span className="eyebrow">Part {active + 1} end (s)</span>
                    <input type="number" step={0.05} min={part.in + MIN_PART} max={bounds(active).hi} value={round2(part.out)} onChange={(e) => e.target.value !== "" && update(active, { out: Math.max(Math.min(bounds(active).hi, Number(e.target.value)), part.in + MIN_PART) })} /></label>
                  <button className="mini-btn" onClick={() => update(active, { in: Math.max(bounds(active).lo, Math.min(time, part.out - MIN_PART)) })} title="Start this part at the playhead">[ Start here</button>
                  <button className="mini-btn" onClick={() => update(active, { out: Math.min(bounds(active).hi, Math.max(time, part.in + MIN_PART)) })} title="End this part at the playhead">End here ]</button>
                </div>
                <p className="muted">The planner only picks moments from these parts. Split a clip to use different moments with different framing.</p>
              </div>
            )}
          </div>
        </div>
        {error && <ErrorBox text={error} onDismiss={() => setError(null)} />}
        <footer className="sheet-foot">
          <button className="glass" onClick={onClose}>Cancel</button>
          <button className="primary" onClick={save} disabled={saving}>{saving ? "Saving…" : "Done"}</button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
