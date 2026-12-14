import { useRef, useState, type ReactNode } from "react";
import { Icon } from "../ui/Icon";
import { Switch } from "../ui/Switch";
import { shortName } from "../components";
import {
  ARC_INFO, ARC_ORDER, MAX_FRAME_ZOOM, normalizeFrame, isDefaultFrame, setDuration, setSourceRange, moveLayer, slip,
  type ArcId, type InFx, type Layer, type LoopFx, type Look, type MediaItem, type OutFx, type Project, type TransitionType,
} from "@reel/composition";
import { IN_OPTIONS, LOOP_OPTIONS, OUT_OPTIONS, SPEEDS, TRANSITION_OPTIONS } from "./fx";

/** A collapsible glass section of the inspector. */
function Section({ title, summary, defaultOpen = true, children }: { title: string; summary?: ReactNode; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className={`isec ${open ? "open" : ""}`}>
      <button className="isec-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="eyebrow">{title}</span>
        <span className="isec-sum">{summary && <span className="mono accent">{summary}</span>}<Icon name={open ? "expand_less" : "expand_more"} /></span>
      </button>
      {open && <div className="isec-body">{children}</div>}
    </section>
  );
}

/** A row of choice chips plus an optional amount slider (effect length or strength). */
function FxGroup<T extends string>({ label, value, options, onChange, amount, tone }: {
  label: string; value: T; options: Opt<T>[]; onChange: (v: T) => void; tone?: "amber";
  amount?: { label: string; value: number; min: number; max: number; step: number; show: (v: number) => string; off: boolean; onChange: (v: number) => void };
}) {
  return (
    <div className="fx-group">
      <div className="slider-head">
        <span className={`eyebrow ${tone ?? ""}`}>{label}</span>
        {amount && !amount.off && <span className={`mono ${tone === "amber" ? "amber" : "accent"}`}>{amount.show(amount.value)}</span>}
      </div>
      <div className="chip-row">
        {options.map((o) => (
          <button key={o.value} className={`chipb ${o.value === value ? "on" : ""} ${tone ?? ""}`} aria-pressed={o.value === value} title={o.hint} onClick={() => onChange(o.value)}>{o.label}</button>
        ))}
      </div>
      {amount && <input type="range" aria-label={`${label} ${amount.label.toLowerCase()}`} min={amount.min} max={amount.max} step={amount.step} value={amount.value} disabled={amount.off} onChange={(e) => amount.onChange(Number(e.target.value))} />}
    </div>
  );
}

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
      <span className="eyebrow">{label}</span>
      <input type="number" step={step} min={min} max={max} value={Number.isFinite(value) ? Number(value.toFixed(3)) : 0} onChange={(e) => e.target.value !== "" && onChange(Number(e.target.value))} />
    </label>
  );
}

function Slider({ label, value, min, max, step, onChange, show }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; show?: (v: number) => string }) {
  return (
    <label className="slider-block">
      <span className="slider-head"><span className="eyebrow">{label}</span><span className="mono accent">{show ? show(value) : value.toFixed(2)}</span></span>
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
  onRepeatPhotos: (v: boolean) => void;
  onShuffle: () => void;
  onRegenerate: () => void;
}

export function Inspector(p: Props) {
  const { layer: l, project, reelDur } = p;
  const look = project.look;
  const reel = (
    <>
      <div className="field">
        <span className="eyebrow">Pacing style</span>
        <div className="pace-grid">
          {ARC_ORDER.map((a) => (
            <button key={a} className={`pace ${project.arc === a ? "on" : ""}`} aria-pressed={project.arc === a} disabled={p.busy} onClick={() => p.onArc(a)} title={ARC_INFO[a].tagline}>
              {a === "follow" ? "Follow music" : ARC_INFO[a].label}
            </button>
          ))}
        </div>
      </div>
      <Slider label="Photo mix" value={project.photoMix} min={0} max={0.5} step={0.05} show={(v) => (p.hasPhotos ? `${Math.round(v * 100)}%` : "none added")} onChange={p.onPhotoMix} />
      <Switch label="Allow repeating photos" checked={!!project.repeatPhotos} disabled={!p.hasPhotos} onChange={p.onRepeatPhotos} title="Off: each photo is used once. Applies the next time you Shuffle or Regenerate." />
      <div className="row tight">
        <button className="glass" onClick={p.onShuffle} disabled={p.busy}><Icon name="shuffle" className="accent" />Shuffle</button>
        <button className="glass" onClick={p.onRegenerate} disabled={p.busy}><Icon name="refresh" className="accent" />Regenerate</button>
      </div>
      <p className="muted small">Shuffle and Regenerate rebuild the edit and keep any clip you pinned as opener or finale. They replace your other changes (undo with ⌘Z).</p>
      <span className="eyebrow">Look</span>
      <Switch label="Warm colour grade" checked={look.grade} onChange={(v) => p.onLook({ ...look, grade: v })} />
      <Slider label="Vignette" value={look.vignette} min={0} max={0.8} step={0.05} onChange={(v) => p.onLook({ ...look, vignette: v })} />
      <Slider label="Film grain" value={look.grain} min={0} max={0.3} step={0.01} onChange={(v) => p.onLook({ ...look, grain: v })} />
    </>
  );
  const reelSummary = `${ARC_INFO[project.arc].label.replace("Follow the music", "Follow music")} · ${Math.round(project.photoMix * 100)}%`;

  if (!l) {
    return (
      <div className="inspector">
        <Section key="reel-open" title="Reel settings" summary={reelSummary} defaultOpen>{reel}</Section>
        <p className="muted small pad">Click a clip on the timeline to edit it.</p>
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
      <Section key="reel-closed" title="Reel settings" summary={reelSummary} defaultOpen={false}>{reel}</Section>
      <Section title="Selected clip" defaultOpen>
      <div className="clip-head">
        {m && <img src={m.thumb} alt="" className="clip-thumb" />}
        <div className="clip-meta">
          <b title={l.name}>{shortName(l.name)}</b>
          {l.note && <span className="pill amber mono"><Icon name="bolt" />{l.note}</span>}
        </div>
      </div>
      <div className="action-row">
        <button className="glass" onClick={p.onSplit} title="Split at the playhead (S)"><Icon name="content_cut" className="accent" />Split</button>
        <button className="glass" onClick={p.onDuplicate} title="Duplicate (D)"><Icon name="content_copy" className="accent" />Duplicate</button>
        <button className="glass" onClick={p.onReplace}><Icon name="swap_horiz" className="accent" />Replace</button>
        <button className="glass danger" onClick={p.onDelete} title="Delete (⌫)"><Icon name="delete" />Delete</button>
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
            <span className="eyebrow">Speed</span>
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

      </Section>
      <Section title="Effects & transitions" defaultOpen>
      <FxGroup<InFx> label="In" value={fx.in.type} options={IN_OPTIONS} onChange={(v) => setFx({ in: { ...fx.in, type: v } })}
        amount={{ label: "Length", value: fx.in.dur, min: 0.1, max: 0.6, step: 0.05, show: (v) => `${v.toFixed(2)} s`, off: fx.in.type === "none", onChange: (v) => setFx({ in: { ...fx.in, dur: v } }) }} />
      <FxGroup<LoopFx> label="Beat" tone="amber" value={fx.loop.type} options={LOOP_OPTIONS} onChange={(v) => setFx({ loop: { ...fx.loop, type: v, amp: fx.loop.amp || 0.06 } })}
        amount={{ label: "Strength", value: fx.loop.amp, min: 0.02, max: 0.2, step: 0.01, show: (v) => `${Math.round((v / 0.2) * 100)}%`, off: fx.loop.type === "none", onChange: (v) => setFx({ loop: { ...fx.loop, amp: v } }) }} />
      <p className="muted small">Beat effects react to the song's hits while this clip is on screen.</p>
      <FxGroup<OutFx> label="Out" value={fx.out.type} options={OUT_OPTIONS} onChange={(v) => setFx({ out: { ...fx.out, type: v } })}
        amount={{ label: "Length", value: fx.out.dur, min: 0.1, max: 1, step: 0.05, show: (v) => `${v.toFixed(2)} s`, off: fx.out.type === "none", onChange: (v) => setFx({ out: { ...fx.out, dur: v } }) }} />
      <FxGroup<TransitionType> label="Join transition" value={fx.transition.type} options={TRANSITION_OPTIONS} onChange={(v) => setFx({ transition: { ...fx.transition, type: v } })}
        amount={{ label: "Length", value: fx.transition.dur, min: 0.1, max: 0.8, step: 0.05, show: (v) => `${v.toFixed(2)} s`, off: fx.transition.type === "cut", onChange: (v) => setFx({ transition: { ...fx.transition, dur: v } }) }} />
      <p className="muted small">"Join" is how this clip arrives from the previous one, centred on the cut.</p>

      <label className="field">
        <span className="eyebrow">Keep this moment when regenerating</span>
        <select value={l.pin ?? ""} onChange={(e) => set({ pin: (e.target.value || null) as Layer["pin"] }, `pin-${l.id}`)} disabled={l.kind !== "video"}>
          <option value="">Not pinned</option>
          <option value="opener">Pin as opener</option>
          <option value="finale">Pin as finale (music fades out)</option>
        </select>
      </label>
      </Section>
    </div>
  );
}
