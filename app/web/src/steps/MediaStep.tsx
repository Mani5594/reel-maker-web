import { useRef, useState } from "react";
import { ErrorBox } from "../ui/FieldError";
import { ARC_INFO, isDefaultFrame, type MediaItem, type Project } from "@reel/composition";
import { deleteMedia, patchMedia, planProject, saveMediaOrder, uploadMedia, type MediaPatch } from "../api";
import { MediaEditor } from "./MediaEditor";
import { Icon } from "../ui/Icon";
import { Switch } from "../ui/Switch";
import { useToast } from "../ui/Toast";

interface Props {
  project: Project;
  media: MediaItem[];
  onMedia: (m: MediaItem[]) => void;
  photoMix: number;
  onPhotoMix: (v: number) => void;
  repeatPhotos: boolean;
  onRepeatPhotos: (v: boolean) => void;
  orderMode: "auto" | "manual";
  onOrderMode: (m: "auto" | "manual") => void;
  onProject: (p: Project) => void;
  onPlanned: (p: Project, notice: string | null) => void;
  onBack: () => void;
}

export function MediaStep({ project, media, onMedia, photoMix, onPhotoMix, repeatPhotos, onRepeatPhotos, orderMode, onOrderMode, onProject, onPlanned, onBack }: Props) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null); // gap the dragged tile would drop into (0..n)
  const manual = orderMode === "manual";
  const editingItem = media.find((m) => m.id === editing) ?? null;

  async function saveEdit(m: MediaItem, patch: MediaPatch) {
    const r = await patchMedia(project.id, m.id, patch);
    onMedia(media.map((x) => (x.id === m.id ? r.media : x)));
    onProject(r.project);
  }

  function dropAt(gap: number) {
    const from = media.findIndex((m) => m.id === dragId);
    setDragId(null); setOverIdx(null);
    if (from < 0) return;
    const to = gap > from ? gap - 1 : gap;
    if (to === from) return;
    const next = [...media];
    next.splice(to, 0, next.splice(from, 1)[0]);
    onMedia(next);
    saveMediaOrder(project.id, next.map((m) => m.id)).then(() => toast({ tone: "success", text: "Order saved", duration: 1800 })).catch((e: Error) => toast({ tone: "error", text: `Couldn't save the order: ${e.message}` }));
  }

  function moveBy(i: number, d: number) {
    const j = i + d;
    if (j < 0 || j >= media.length) return;
    const next = [...media];
    next.splice(j, 0, next.splice(i, 1)[0]);
    onMedia(next);
    saveMediaOrder(project.id, next.map((m) => m.id)).then(() => toast({ tone: "success", text: "Order saved", duration: 1800 })).catch((e: Error) => toast({ tone: "error", text: `Couldn't save the order: ${e.message}` }));
  }

  async function add(files: File[]) {
    if (!files.length) return;
    setError(null);
    setBusy("Uploading…");
    try {
      const r = await uploadMedia(project.id, files, (f) => setBusy(f < 1 ? `Uploading… ${Math.round(f * 100)}%` : "Preparing previews…"));
      onMedia([...media, ...r.added]);
      if (r.errors.length) setError(r.errors.join("\n"));
      if (r.added.length) toast({ tone: "success", text: `Added ${r.added.length} item${r.added.length === 1 ? "" : "s"}`, duration: 2500 });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function generate() {
    setError(null);
    setBusy("Analyzing your footage and planning the edit… (about 15 seconds)");
    try {
      const r = await planProject(project.id, {
        start: project.range.start, end: project.range.end, arc: project.arc, seed: project.seed, photoMix, repeatPhotos, orderMode,
      });
      onPlanned(r.project, r.notice);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const videos = media.filter((m) => m.kind === "video").length;
  const photos = media.length - videos;
  const last = media.length - 1;
  return (
    <section className="step fit">
      <h1 className="display">Add your videos and photos</h1>
      <p className="lede">
        {media.length === 0
          ? "Mix both. Photos are always animated (slow zoom, drift, a kick on the beat) and work best between video moments."
          : `${videos} video${videos === 1 ? "" : "s"}, ${photos} photo${photos === 1 ? "" : "s"}. Click a clip to choose the parts to use (✂) and frame it for 9:16 (⤢).`}
      </p>
      <div
        className={`dropzone ${drag ? "over" : ""}`} role="button" tabIndex={0}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); void add([...e.dataTransfer.files]); }}
        onClick={() => input.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), input.current?.click())}
      >
        <span className="drop-icon"><Icon name="add_photo_alternate" /></span>
        <span className="drop-text"><b>Drop videos or photos here</b><span className="muted">MP4, MOV, JPG, PNG · Processed locally on your computer</span></span>
        <span className="btn-like">Browse files</span>
        <input ref={input} type="file" multiple accept="video/*,image/*" hidden onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = ""; }} />
      </div>
      {busy && <p className="busy">{busy}</p>}
      {error && <ErrorBox text={error} onDismiss={() => setError(null)} />}
      {media.length > 0 && (
        <>
          <div className="order-row">
            <div className="seg-pill" role="group" aria-label="Order of clips">
              <button className={!manual ? "on" : ""} aria-pressed={!manual} onClick={() => onOrderMode("auto")} title="The planner picks which clip goes where, for story, mood and action on the beat">Auto</button>
              <button className={manual ? "on" : ""} aria-pressed={manual} onClick={() => onOrderMode("manual")} title="Your tile order is the order in the reel">My order</button>
            </div>
            <span className="muted" title={manual ? "The first tile opens the reel and the last closes it. The ones between repeat in this order if the song has more cuts than clips. Cuts still land on the music." : undefined}>
              {manual ? "Drag tiles or use ◀ ▶ to set the exact sequence." : "The planner chooses the order from story, mood and action."}
            </span>
            <span className="mono muted count">{media.length} item{media.length === 1 ? "" : "s"} ready</span>
          </div>
          <div className="tiles-scroll">
          <div className={`tiles ${manual ? "ordering" : ""}`} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOverIdx(null); }}>
            {media.map((m, i) => (
              <div
                key={m.id}
                className={`tile ${dragId === m.id ? "dragging" : ""} ${manual && overIdx === i ? "drop-before" : ""} ${manual && overIdx === media.length && i === last ? "drop-after" : ""}`}
                title={`${m.name}: click to trim and frame`}
                draggable={manual}
                onDragStart={(e) => { setDragId(m.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", m.id); }}
                onDragEnd={() => { setDragId(null); setOverIdx(null); }}
                onDragOver={(e) => {
                  if (!manual || !dragId) return;
                  e.preventDefault(); e.stopPropagation();
                  const r = e.currentTarget.getBoundingClientRect();
                  setOverIdx(e.clientX > r.left + r.width / 2 ? i + 1 : i);
                }}
                onDrop={(e) => { if (!manual || !dragId) return; e.preventDefault(); e.stopPropagation(); dropAt(overIdx ?? i); }}
                onClick={() => setEditing(m.id)} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setEditing(m.id)}
              >
                <img src={m.thumb} alt={m.name} draggable={false} />
                <span className="tile-shade top" /><span className="tile-shade bottom" />
                {manual && (
                  <span className="tile-order">
                    <span className="order-num">{i + 1}</span>
                    {(i === 0 || i === last) && media.length > 1 && <span className="order-tag">{i === 0 ? "opens" : "closes"}</span>}
                  </span>
                )}
                <button className="x" aria-label={`Remove ${m.name}`} onClick={async (e) => { e.stopPropagation(); await deleteMedia(project.id, m.id); onMedia(media.filter((x) => x.id !== m.id)); }}><Icon name="close" /></button>
                {manual && (
                  <span className="order-btns">
                    <button aria-label="Move earlier" disabled={i === 0} onClick={(e) => { e.stopPropagation(); moveBy(i, -1); }}>◀</button>
                    <button aria-label="Move later" disabled={i === last} onClick={(e) => { e.stopPropagation(); moveBy(i, 1); }}>▶</button>
                  </span>
                )}
                <span className="badge mono">
                  {m.kind === "video" ? `▶ ${(m.segments ? m.segments.reduce((a, g) => a + g.out - g.in, 0) : m.duration).toFixed(1)}s${m.segments ? ` ✂${m.segments.length > 1 ? m.segments.length : ""}` : ""}` : "photo"}
                  {!isDefaultFrame(m.frame) || m.segments?.some((g) => !isDefaultFrame(g.frame)) ? " ⤢" : ""}
                </span>
              </div>
            ))}
          </div>
          </div>
        </>
      )}
      <div className="settings-panel">
        <label className="slider-inline">
          <span className="eyebrow">Photos in the reel</span>
          <input type="range" min={0} max={0.5} step={0.05} value={photoMix} disabled={photos === 0} onChange={(e) => onPhotoMix(Number(e.target.value))} />
          <span className="mono accent">{photos === 0 ? "none added" : `${Math.round(photoMix * 100)}%`}</span>
        </label>
        <Switch label="Allow repeating photos" checked={repeatPhotos} disabled={photos === 0} onChange={onRepeatPhotos} title="Off: every photo is used once. On: photos can come back later in the reel." />
        <span className="pill amber mono"><Icon name="graphic_eq" /> {ARC_INFO[project.arc].label} · {(project.range.end - project.range.start).toFixed(1)} s</span>
      </div>
      <footer className="wizard-footer">
        <button className="glass" onClick={onBack}><Icon name="arrow_back" />Back</button>
        <button className="primary" disabled={media.length === 0 || !!busy} onClick={generate}>Generate reel <Icon name="arrow_forward" /></button>
      </footer>
      {editingItem && <MediaEditor key={editingItem.id} media={editingItem} onSave={(p) => saveEdit(editingItem, p)} onClose={() => setEditing(null)} />}
    </section>
  );
}
