import { useRef } from "react";
import {
  ARC_INFO, ARC_ORDER, MAX_FRAME_ZOOM, normalizeFrame, isDefaultFrame, setDuration, setSourceRange, moveLayer, slip,
  type ArcId, type InFx, type Layer, type LoopFx, type Look, type MediaItem, type OutFx, type Project, type TransitionType,
} from "@reel/composition";
import { IN_OPTIONS, LOOP_OPTIONS, OUT_OPTIONS, SPEEDS, TRANSITION_OPTIONS } from "./fx";

interface Opt<T> { value: T; label: string; hint: string }

function Select<T extends string | number>({ value, options, onChange, label }: { value: T; options: Opt<T>[]; onChange: (v: T) => void; label: string }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange((typeof value === "number" ? Number(e.target.value) : e.target.value) as T)} title={options.find((o) => o.value === value)?.hint}>
      {options.map((o) => <option key={String(o.value)} value={o.value} title={o.hint}>{o.label}</option>)}
    </select>
  );
}

function Num({ label, value, step = 0.05, min, max, onChange }: { label: string; value: number; step?: number; min?: number; max?: number; onChange: (v: number) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input type="number" step={step} min={min} max={max} value={Number.isFinite(value) ? Number(value.toFixed(3)) : 0} onChange={(e) => e.target.value !== "" && onChange(Number(e.target.value))} />
    </label>
  );
}

function Slider({ label, value, min, max, step, onChange, show }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; show?: (v: number) => string }) {
  return (
    <label className="field">
      <span>{label} <em>{show ? show(value) : value.toFixed(2)}</em></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

/** Bar showing the whole source clip with the used part highlighted. Drag the part to slide it, drag its ends to trim. */
function SourceRange({ layer, clipDur, reelDur, thumb, segments, onLayer }: { layer: Layer; clipDur: number; reelDur: number; thumb?: string; segments?: { in: number; out: number }[]; onLayer: (l: Layer, key?: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const span = layer.dur * layer.speed;
  const key = `src-${layer.id}`;
  const drag = (mode: "slip" | "in" | "out") => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const w = ref.current!.getBoundingClientRect().width;
    const x0 = e.clientX;
    const o = layer;
    const move = (ev: PointerEvent) => {
      const ds = ((ev.clientX - x0) / w) * clipDur;
      if (mode === "slip") onLayer(slip(o, o.in + ds, clipDur), key);
      else if (mode === "in") onLayer(setSourceRange(o, o.in + ds, o.in + span, reelDur, clipDur), key);
      else onLayer(setSourceRange(o, o.in, o.in + span + ds, reelDur, clipDur), key);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", () => window.removeEventListener("pointermove", move), { once: true });
  };
  return (
    <div className="srcrange" ref={ref} style={thumb ? { backgroundImage: `url(${thumb})` } : undefined}>
      {segments?.map((u, k) => <div key={k} className="srcuse" style={{ left: `${(u.in / clipDur) * 100}%`, width: `${((u.out - u.in) / clipDur) * 100}%` }} title="Part marked as usable on the media screen" />)}
      <div className="srcwin" style={{ left: `${(layer.in / clipDur) * 100}%`, width: `${(span / clipDur) * 100}%` }} onPointerDown={drag("slip")}>
        <div className="h l" onPointerDown={drag("in")} />
        <div className="h r" onPointerDown={drag("out")} />
      </div>
    </div>
  );
}

interface Props {
  project: Project;
  layer: Layer | null;
  media: Map<string, MediaItem>;
  reelDur: number;
  busy: boolean;
  hasPhotos: boolean;
  onLayer: (l: Layer, key?: string) => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onSplit: () => void;
  onReplace: () => void;
  onLook: (l: Look) => void;
  onArc: (a: ArcId) => void;
  onPhotoMix: (v: number) => void;
  onShuffle: () => void;
  onRegenerate: () => void;
}

export function Inspector(p: Props) {
  const { layer: l, project, reelDur } = p;
  if (!l) {
    const look = project.look;
    return (
      <div className="inspector">
        <h3>Reel settings</h3>
        <p className="muted">Click a clip on the timeline to edit it.</p>
        <label className="field">
          <span>Pacing style</span>
          <select value={project.arc} onChange={(e) => p.onArc(e.target.value as ArcId)} disabled={p.busy}>
            {ARC_ORDER.map((a) => <option key={a} value={a}>{ARC_INFO[a].label}: {ARC_INFO[a].tagline}</option>)}
          </select>
        </label>
        <Slider label="Photos" value={project.photoMix} min={0} max={0.5} step={0.05} show={(v) => (p.hasPhotos ? `${Math.round(v * 100)}%` : "none added")} onChange={p.onPhotoMix} />
        <div className="row">
          <button onClick={p.onShuffle} disabled={p.busy}>🔀 Shuffle</button>
          <button onClick={p.onRegenerate} disabled={p.busy}>↻ Regenerate</button>
        </div>
        <p className="muted">Shuffle and Regenerate rebuild the edit and keep any clip you pinned as opener or finale. They replace your other changes (undo with ⌘Z).</p>
        <h3>Look</h3>
        <label className="check"><input type="checkbox" checked={look.grade} onChange={(e) => p.onLook({ ...look, grade: e.target.checked })} /> Warm colour grade</label>
        <Slider label="Vignette" value={look.vignette} min={0} max={0.8} step={0.05} onChange={(v) => p.onLook({ ...look, vignette: v })} />
        <Slider label="Film grain" value={look.grain} min={0} max={0.3} step={0.01} onChange={(v) => p.onLook({ ...look, grain: v })} />
      </div>
    );
  }

  const m = p.media.get(l.mediaId);
  const set = (patch: Partial<Layer>, key?: string) => p.onLayer({ ...l, ...patch }, key ?? `f-${l.id}`);
  const fx = l.fx;
  const setFx = (patch: Partial<Layer["fx"]>) => set({ fx: { ...fx, ...patch } });
  const clipDur = m?.duration;

  return (
    <div className="inspector">
      <h3 title={l.name}>{l.kind === "photo" ? "🖼 Photo" : "🎞 Video"} · {l.name.replace(/^WhatsApp Video /, "")}</h3>
      {l.note && <p className="muted">Planner: {l.note}</p>}
      <div className="row wrap">
        <button onClick={p.onSplit} title="Split at the playhead (S)">✂ Split</button>
        <button onClick={p.onDuplicate} title="Duplicate (D)">⧉ Duplicate</button>
        <button onClick={p.onReplace}>⇄ Replace…</button>
        <button className="danger" onClick={p.onDelete} title="Delete (⌫)">🗑 Delete</button>
      </div>

      <h4>Timing</h4>
      <div className="grid2">
        <Num label="Start (s)" value={l.start} min={0} onChange={(v) => p.onLayer(moveLayer(l, v, reelDur), `t-${l.id}`)} />
        <Num label="Length (s)" value={l.dur} min={0.1} onChange={(v) => p.onLayer(setDuration(l, v, reelDur, clipDur), `t-${l.id}`)} />
      </div>
      {l.kind === "video" && clipDur ? (
        <>
          <h4>Source clip: choose start and end</h4>
          <SourceRange layer={l} clipDur={clipDur} reelDur={reelDur} thumb={m?.thumb} segments={m?.segments} onLayer={p.onLayer} />
          <div className="grid2">
            <Num label="Clip start (s)" value={l.in} min={0} max={clipDur} onChange={(v) => p.onLayer(setSourceRange(l, v, l.in + l.dur * l.speed, reelDur, clipDur), `s-${l.id}`)} />
            <Num label="Clip end (s)" value={l.in + l.dur * l.speed} min={0} max={clipDur} onChange={(v) => p.onLayer(setSourceRange(l, l.in, v, reelDur, clipDur), `s-${l.id}`)} />
          </div>
          <p className="muted">Clip is {clipDur.toFixed(1)}s long. Drag the bright part to slide it, or its ends to trim.{m?.segments ? " Green bands are the parts you marked as usable." : ""}</p>
          <label className="field">
            <span>Speed</span>
            <select value={l.speed} onChange={(e) => set({ speed: Number(e.target.value) })}>
              {SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}
            </select>
          </label>
        </>
      ) : null}

      <h4>Motion</h4>
      <div className="grid2">
        <Slider label="Zoom at start" value={l.zoom[0]} min={0.9} max={1.5} step={0.01} onChange={(v) => set({ zoom: [v, l.zoom[1]] })} />
        <Slider label="Zoom at end" value={l.zoom[1]} min={0.9} max={1.5} step={0.01} onChange={(v) => set({ zoom: [l.zoom[0], v] })} />
      </div>
      {l.kind === "photo" && (
        <div className="grid2">
          <Slider label="Drift left/right" value={l.pan[0]} min={-0.1} max={0.1} step={0.005} onChange={(v) => set({ pan: [v, l.pan[1]] })} />
          <Slider label="Drift up/down" value={l.pan[1]} min={-0.1} max={0.1} step={0.005} onChange={(v) => set({ pan: [l.pan[0], v] })} />
        </div>
      )}

      <h4>Framing</h4>
      {(() => {
        const fr = normalizeFrame(l.frame);
        const setFr = (patch: Partial<typeof fr>) => {
          const n = normalizeFrame({ ...fr, ...patch });
          set({ frame: isDefaultFrame(n) ? undefined : n }, `frame-${l.id}`);
        };
        return (
          <>
            <Slider label="Crop zoom" value={fr.zoom} min={1} max={MAX_FRAME_ZOOM} step={0.01} show={(v) => `${v.toFixed(2)}×`} onChange={(v) => setFr({ zoom: v })} />
            <div className="grid2">
              <Slider label="Left / right" value={fr.x} min={-1} max={1} step={0.01} onChange={(v) => setFr({ x: v })} />
              <Slider label="Up / down" value={fr.y} min={-1} max={1} step={0.01} onChange={(v) => setFr({ y: v })} />
            </div>
            <p className="muted">Starts from the framing set on the media screen. Changing it here affects only this clip.</p>
          </>
        );
      })()}

      <h4>Effects</h4>
      <div className="fxrow">
        <span>In</span>
        <Select<InFx> label="In effect" value={fx.in.type} options={IN_OPTIONS} onChange={(v) => setFx({ in: { ...fx.in, type: v } })} />
        <input type="range" aria-label="In effect length" min={0.1} max={0.6} step={0.05} value={fx.in.dur} disabled={fx.in.type === "none"} onChange={(e) => setFx({ in: { ...fx.in, dur: Number(e.target.value) } })} />
      </div>
      <div className="fxrow">
        <span>Out</span>
        <Select<OutFx> label="Out effect" value={fx.out.type} options={OUT_OPTIONS} onChange={(v) => setFx({ out: { ...fx.out, type: v } })} />
        <input type="range" aria-label="Out effect length" min={0.1} max={1} step={0.05} value={fx.out.dur} disabled={fx.out.type === "none"} onChange={(e) => setFx({ out: { ...fx.out, dur: Number(e.target.value) } })} />
      </div>
      <div className="fxrow">
        <span>Beat</span>
        <Select<LoopFx> label="Beat effect" value={fx.loop.type} options={LOOP_OPTIONS} onChange={(v) => setFx({ loop: { ...fx.loop, type: v, amp: fx.loop.amp || 0.06 } })} />
        <input type="range" aria-label="Beat effect strength" min={0.02} max={0.2} step={0.01} value={fx.loop.amp} disabled={fx.loop.type === "none"} onChange={(e) => setFx({ loop: { ...fx.loop, amp: Number(e.target.value) } })} />
      </div>
      <p className="muted">Beat effects react to the song's hits while this clip is on screen. The slider sets how strong.</p>
      <div className="fxrow">
        <span>Join</span>
        <Select<TransitionType> label="Transition" value={fx.transition.type} options={TRANSITION_OPTIONS} onChange={(v) => setFx({ transition: { ...fx.transition, type: v } })} />
        <input type="range" aria-label="Transition length" min={0.1} max={0.8} step={0.05} value={fx.transition.dur} disabled={fx.transition.type === "cut"} onChange={(e) => setFx({ transition: { ...fx.transition, dur: Number(e.target.value) } })} />
      </div>
      <p className="muted">"Join" is how this clip arrives from the previous one, centred on the cut.</p>

      <h4>Pin</h4>
      <label className="field">
        <span>Keep this moment when regenerating</span>
        <select value={l.pin ?? ""} onChange={(e) => set({ pin: (e.target.value || null) as Layer["pin"] }, `pin-${l.id}`)} disabled={l.kind !== "video"}>
          <option value="">Not pinned</option>
          <option value="opener">Pin as opener</option>
          <option value="finale">Pin as finale (music fades out)</option>
        </select>
      </label>
    </div>
  );
}
