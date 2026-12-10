import { useRef, useState } from "react";
import { ARC_INFO, isDefaultFrame, type MediaItem, type Project } from "@reel/composition";
import { deleteMedia, patchMedia, planProject, uploadMedia, type MediaPatch } from "../api";
import { MediaEditor } from "./MediaEditor";

interface Props {
  project: Project;
  media: MediaItem[];
  onMedia: (m: MediaItem[]) => void;
  photoMix: number;
  onPhotoMix: (v: number) => void;
  onProject: (p: Project) => void;
  onPlanned: (p: Project) => void;
  onBack: () => void;
}

export function MediaStep({ project, media, onMedia, photoMix, onPhotoMix, onProject, onPlanned, onBack }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const editingItem = media.find((m) => m.id === editing) ?? null;

  async function saveEdit(m: MediaItem, patch: MediaPatch) {
    const r = await patchMedia(project.id, m.id, patch);
    onMedia(media.map((x) => (x.id === m.id ? r.media : x)));
    onProject(r.project);
  }

  async function add(files: File[]) {
    if (!files.length) return;
    setError(null);
    setBusy("Uploading…");
    try {
      const r = await uploadMedia(project.id, files, (f) => setBusy(f < 1 ? `Uploading… ${Math.round(f * 100)}%` : "Preparing previews…"));
      onMedia([...media, ...r.added]);
      if (r.errors.length) setError(r.errors.join("\n"));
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
        start: project.range.start, end: project.range.end, arc: project.arc, seed: project.seed, photoMix,
      });
      onPlanned(r.project);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const videos = media.filter((m) => m.kind === "video").length;
  const photos = media.length - videos;
  return (
    <section className="step">
      <h2>3. Add your videos and photos</h2>
      <p className="muted">Mix both. Photos are always animated (slow zoom, drift, a kick on the beat), and they work best between video moments.</p>
      <div
        className={`drop ${drag ? "over" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); void add([...e.dataTransfer.files]); }}
        onClick={() => input.current?.click()}
      >
        Drop videos and photos here, or click to choose
        <input ref={input} type="file" multiple accept="video/*,image/*" hidden onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = ""; }} />
      </div>
      {busy && <p className="busy">{busy}</p>}
      {error && <pre className="error">{error}</pre>}
      {media.length > 0 && (
        <>
          <p className="muted">{videos} video{videos === 1 ? "" : "s"}, {photos} photo{photos === 1 ? "" : "s"}. Click a clip to choose the parts to use (✂; one video can give several clips) and frame them for 9:16 (⤢).</p>
          <div className="tiles">
            {media.map((m) => (
              <div key={m.id} className="tile" title={`${m.name}: click to trim and frame`} onClick={() => setEditing(m.id)} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setEditing(m.id)}>
                <img src={m.thumb} alt={m.name} />
                <span className="badge">{m.kind === "video" ? `▶ ${(m.segments ? m.segments.reduce((a, g) => a + g.out - g.in, 0) : m.duration).toFixed(1)}s${m.segments ? ` ✂${m.segments.length > 1 ? m.segments.length : ""}` : ""}` : "photo"}{!isDefaultFrame(m.frame) || m.segments?.some((g) => !isDefaultFrame(g.frame)) ? " ⤢" : ""}</span>
                <span className="edit">✎</span>
                <button className="x" aria-label={`Remove ${m.name}`} onClick={async (e) => { e.stopPropagation(); await deleteMedia(project.id, m.id); onMedia(media.filter((x) => x.id !== m.id)); }}>×</button>
              </div>
            ))}
          </div>
        </>
      )}
      <div className="row">
        <label className="grow">
          Photos in the reel: <b>{photos === 0 ? "none added" : `${Math.round(photoMix * 100)}%`}</b>
          <input type="range" min={0} max={0.5} step={0.05} value={photoMix} disabled={photos === 0} onChange={(e) => onPhotoMix(Number(e.target.value))} />
        </label>
        <span className="muted">Style: <b>{ARC_INFO[project.arc].label}</b> · {(project.range.end - project.range.start).toFixed(1)}s</span>
      </div>
      <div className="row between">
        <button onClick={onBack}>← Back</button>
        <button className="primary" disabled={media.length === 0 || !!busy} onClick={generate}>Generate reel →</button>
      </div>
      {editingItem && <MediaEditor key={editingItem.id} media={editingItem} onSave={(p) => saveEdit(editingItem, p)} onClose={() => setEditing(null)} />}
    </section>
  );
}
