import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";
import {
  ARC_INFO, FPS, HEIGHT, WIDTH, Reel, duplicateLayer, layerFromMedia, nextLayerId, pinsFor, reelDuration, reelDurationInFrames,
  replaceMedia, splitLayer, type ArcId, type Layer, type Look, type MediaItem, type Project,
} from "@reel/composition";
import { getJob, planProject, saveProject, startRender, type Job, type PlanBody } from "../api";
import { fmt } from "../components";
import { useHistory } from "../history";
import { Inspector } from "./Inspector";
import { MediaBin } from "./MediaBin";
import { Timeline } from "./Timeline";

interface Props {
  initial: Project;
  media: MediaItem[];
  onChange: (p: Project) => void;
  onBack: () => void;
}

export function Editor({ initial, media, onChange, onBack }: Props) {
  const h = useHistory<Project>(initial);
  const project = h.present;
  const projectRef = useRef(project);
  projectRef.current = project;
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [player, setPlayer] = useState<PlayerRef | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [saved, setSaved] = useState<"saving" | "saved" | "error">("saved");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [job, setJob] = useState<Job | null>(null);

  const mediaMap = useMemo(() => new Map(media.map((m) => [m.id, m])), [media]);
  const reelDur = reelDuration(project);
  const layers = project.layers;
  const selected = layers.find((l) => l.id === selectedId) ?? null;
  const playheadSec = () => (player?.getCurrentFrame() ?? 0) / FPS;
  const setLayers = useCallback((fn: (l: Layer[]) => Layer[], key?: string) => h.set((p) => ({ ...p, layers: fn(p.layers) }), key), [h]);

  // autosave + tell the app the latest project
  useEffect(() => {
    onChange(project);
    setSaved("saving");
    const t = setTimeout(() => { saveProject(project).then(() => setSaved("saved")).catch(() => setSaved("error")); }, 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project]);

  const inputProps = useMemo(() => ({ project, mode: "preview" as const }), [project]);

  // --- actions ---
  const onDelete = () => { if (selected) { setLayers((ls) => ls.filter((l) => l.id !== selected.id)); setSelectedId(null); } };
  const onDuplicate = () => {
    if (!selected) return;
    const r = duplicateLayer(layers, selected.id, reelDur);
    if (r) { h.set((p) => ({ ...p, layers: r.layers })); setSelectedId(r.newId); }
  };
  const onSplit = () => {
    if (!selected) return;
    const r = splitLayer(layers, selected.id, playheadSec());
    if (r) setLayers(() => r);
    else setError("Move the playhead inside the selected clip (not at its very edge) to split it.");
  };
  const addMedia = (m: MediaItem) => {
    const l = layerFromMedia(m, playheadSec(), nextLayerId(layers), reelDur);
    setLayers((ls) => [...ls, l]);
    setSelectedId(l.id);
  };

  async function replan(over: Partial<PlanBody>) {
    if (!window.confirm("Rebuild the edit? Your manual changes are replaced (pinned clips are kept). You can undo with ⌘Z.")) return;
    setBusy("Planning…");
    setError(null);
    try {
      const cur = projectRef.current;
      const r = await planProject(cur.id, {
        start: cur.range.start, end: cur.range.end, arc: cur.arc, seed: cur.seed, photoMix: cur.photoMix,
        pins: pinsFor(cur.layers), ...over,
      });
      h.set({ ...r.project, look: cur.look });
      setSelectedId(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function exportReel() {
    setError(null);
    try {
      await saveProject(projectRef.current);
      let j = await startRender(projectRef.current.id);
      setJob(j);
      while (j.status === "bundling" || j.status === "rendering") {
        await new Promise((r) => setTimeout(r, 1000));
        j = await getJob(j.id);
        setJob(j);
      }
    } catch (e) {
      setError((e as Error).message);
      setJob(null);
    }
  }

  // --- keyboard ---
  const keyRef = useRef({ onDelete, onSplit, onDuplicate });
  keyRef.current = { onDelete, onSplit, onDuplicate };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select")) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? h.redo() : h.undo(); }
      else if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); h.redo(); }
      else if (e.key === "Escape") setSelectedId(null);
      else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); keyRef.current.onDelete(); }
      else if (!mod && e.key.toLowerCase() === "s") keyRef.current.onSplit();
      else if (!mod && e.key.toLowerCase() === "d") keyRef.current.onDuplicate();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [h]);

  const hasPhotos = media.some((m) => m.kind === "photo");
  return (
    <div className="editor">
      <header className="editor-bar">
        <button onClick={onBack}>← Media</button>
        <b>{ARC_INFO[project.arc].label}</b>
        <span className="muted">{reelDur.toFixed(1)}s · {layers.length} clips · {layers.filter((l) => l.kind === "photo").length} photos</span>
        <span className="grow" />
        {error && <span className="error" role="alert" onClick={() => setError(null)}>{error}</span>}
        <span className={`muted save ${saved}`}>{saved === "saving" ? "Saving…" : saved === "error" ? "Save failed" : "Saved"}</span>
        <button onClick={h.undo} disabled={!h.canUndo} title="Undo (⌘Z)">↶</button>
        <button onClick={h.redo} disabled={!h.canRedo} title="Redo (⇧⌘Z)">↷</button>
        <button className="primary" onClick={exportReel} disabled={!!job && (job.status === "bundling" || job.status === "rendering")}>Export MP4</button>
      </header>
      <div className="editor-main">
        <aside className="side-left">
          <MediaBin media={media} onPick={addMedia} title="Your media" hint="Click to add at the playhead." />
        </aside>
        <main className="preview">
          <div className="player">
            <Player
              ref={setPlayer}
              component={Reel}
              inputProps={inputProps}
              durationInFrames={reelDurationInFrames(project)}
              fps={FPS}
              compositionWidth={WIDTH}
              compositionHeight={HEIGHT}
              controls
              loop
              spaceKeyToPlayOrPause
              style={{ height: "100%", aspectRatio: `${WIDTH} / ${HEIGHT}` }}
            />
          </div>
        </main>
        <aside className="side-right">
          <Inspector
            project={project}
            layer={selected}
            media={mediaMap}
            reelDur={reelDur}
            busy={!!busy}
            hasPhotos={hasPhotos}
            onLayer={(l, key) => setLayers((ls) => ls.map((x) => (x.id === l.id ? l : x)), key)}
            onDelete={onDelete}
            onDuplicate={onDuplicate}
            onSplit={onSplit}
            onReplace={() => setReplacing(true)}
            onLook={(look: Look) => h.set((p) => ({ ...p, look }), "look")}
            onArc={(arc: ArcId) => void replan({ arc })}
            onPhotoMix={(v) => h.set((p) => ({ ...p, photoMix: v }), "mix")}
            onShuffle={() => void replan({ seed: projectRef.current.seed + 1 })}
            onRegenerate={() => void replan({})}
          />
          {busy && <p className="busy">{busy}</p>}
        </aside>
      </div>
      <Timeline
        project={project}
        layers={layers}
        media={mediaMap}
        selectedId={selectedId}
        onSelect={setSelectedId}
        player={player}
        setLive={(next) => h.live({ ...projectRef.current, layers: next })}
        commit={(base) => h.commit({ ...projectRef.current, layers: base })}
      />
      {replacing && selected && (
        <div className="modal" onClick={() => setReplacing(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <MediaBin
              media={media}
              title={`Replace "${selected.name}"`}
              hint="Timing and effects stay; the in-point is adjusted if the new clip is shorter."
              onPick={(m) => { setLayers((ls) => ls.map((l) => (l.id === selected.id ? replaceMedia(l, m) : l))); setReplacing(false); }}
            />
            <div className="row end"><button onClick={() => setReplacing(false)}>Cancel</button></div>
          </div>
        </div>
      )}
      {job && (
        <div className="modal">
          <div className="modal-box narrow">
            <h3>Exporting your reel</h3>
            {(job.status === "bundling" || job.status === "rendering") && (
              <>
                <p className="muted">{job.status === "bundling" ? "Preparing… (the first export also downloads a small headless browser)" : "Rendering 1080×1920 video…"}</p>
                <progress max={1} value={job.status === "bundling" ? undefined : job.progress} />
                <p>{Math.round(job.progress * 100)}%</p>
              </>
            )}
            {job.status === "done" && (
              <>
                <p>Done ({fmt(reelDur)}).</p>
                <video src={job.outputUrl} controls style={{ height: 360, maxWidth: "100%", borderRadius: 8 }} />
                <div className="row end">
                  <a className="btn primary" href={job.outputUrl} download>Download MP4</a>
                  <button onClick={() => setJob(null)}>Close</button>
                </div>
              </>
            )}
            {job.status === "error" && (
              <>
                <p className="error">Export failed.</p>
                <pre className="error">{job.error}</pre>
                <div className="row end"><button onClick={() => setJob(null)}>Close</button></div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
