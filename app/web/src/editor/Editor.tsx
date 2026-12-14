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
import { ExportDialog } from "./ExportDialog";
import { Transport } from "./Transport";
import { Icon } from "../ui/Icon";
import { Switch } from "../ui/Switch";
import { ConfirmDialog } from "../ui/Dialog";
import { useToast } from "../ui/Toast";
import { ContextMenu, type MenuItem } from "../ui/ContextMenu";
import { ShortcutsSheet } from "./ShortcutsSheet";
import { createPortal } from "react-dom";
import { Timeline } from "./Timeline";

interface Props {
  initial: Project;
  media: MediaItem[];
  initialNotice?: string | null;
  onChange: (p: Project) => void;
  onBack: () => void;
  /** the top bar's right-hand slot (undo, save status, loop, export) */
  topSlot: HTMLElement | null;
}

export function Editor({ initial, media, initialNotice = null, onChange, onBack, topSlot }: Props) {
  const toast = useToast();
  const [menu, setMenu] = useState<{ id: number; x: number; y: number } | null>(null);
  const [showKeys, setShowKeys] = useState(false);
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
  const [notice, setNotice] = useState<string | null>(initialNotice);
  const [loopClip, setLoopClip] = useState(true);
  const [askReplan, setAskReplan] = useState<Partial<PlanBody> | null>(null);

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

  // tell the user when saving fails, with a way to retry
  useEffect(() => {
    if (saved !== "error") return;
    toast({ tone: "error", text: "Couldn't save your changes.", action: { label: "Retry", onClick: () => { setSaved("saving"); saveProject(projectRef.current).then(() => setSaved("saved")).catch(() => setSaved("error")); } } });
  }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps

  // Looping a selected clip: the player plays only [start, end) of that clip
  const total = reelDurationInFrames(project);
  const loopRange = useMemo(() => {
    if (!selected || !loopClip) return null;
    const a = Math.min(Math.max(0, Math.round(selected.start * FPS)), Math.max(0, total - 2));
    const b = Math.min(total - 1, Math.max(a + 1, Math.round((selected.start + selected.dur) * FPS) - 1));
    return { a, b };
  }, [selected?.id, selected?.start, selected?.dur, loopClip, total]); // eslint-disable-line react-hooks/exhaustive-deps
  const loopStart = useRef(0);
  loopStart.current = loopRange?.a ?? 0;
  // when you pick a clip (or turn looping on), jump to it and play it
  useEffect(() => {
    if (!player || selectedId == null || !loopClip) return;
    player.seekTo(loopStart.current);
    player.play();
  }, [selectedId, loopClip, player]);
  const selectedNumber = selected ? [...layers].sort((x, y) => x.start - y.start).findIndex((l) => l.id === selected.id) + 1 : 0;

  const inputProps = useMemo(() => ({ project, mode: "preview" as const }), [project]);

  // --- actions ---
  const onDelete = () => {
    if (!selected) return;
    setLayers((ls) => ls.filter((l) => l.id !== selected.id));
    setSelectedId(null);
    toast({ text: "Clip deleted", action: { label: "Undo", onClick: h.undo } });
  };
  const onDuplicate = () => {
    if (!selected) return;
    const r = duplicateLayer(layers, selected.id, reelDur);
    if (r) { h.set((p) => ({ ...p, layers: r.layers })); setSelectedId(r.newId); }
  };
  const onSplit = () => {
    if (!selected) return;
    const r = splitLayer(layers, selected.id, playheadSec());
    if (r) setLayers(() => r);
    else toast({ tone: "notice", text: "Move the playhead inside the selected clip, not at its very edge, to split it." });
  };
  const addMedia = (m: MediaItem) => {
    const l = layerFromMedia(m, playheadSec(), nextLayerId(layers), reelDur);
    setLayers((ls) => [...ls, l]);
    setSelectedId(l.id);
  };

  const replan = (over: Partial<PlanBody>) => setAskReplan(over);
  async function doReplan(over: Partial<PlanBody>) {
    setAskReplan(null);
    setBusy("Planning…");
    setError(null);
    try {
      const cur = projectRef.current;
      const r = await planProject(cur.id, {
        start: cur.range.start, end: cur.range.end, arc: cur.arc, seed: cur.seed, photoMix: cur.photoMix, repeatPhotos: !!cur.repeatPhotos, orderMode: cur.orderMode ?? "auto",
        pins: pinsFor(cur.layers), ...over,
      });
      h.set({ ...r.project, look: cur.look });
      setNotice(r.notice);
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
  const toggle = () => player?.toggle();
  const keyRef = useRef({ onDelete, onSplit, onDuplicate, toggle });
  keyRef.current = { onDelete, onSplit, onDuplicate, toggle };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select")) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? h.redo() : h.undo(); }
      else if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); h.redo(); }
      else if (e.key === "?") setShowKeys((v) => !v);
      else if (e.key === "Escape") setSelectedId(null);
      else if (e.key === " " && !t.closest("button, a, [role=slider], [role=switch]")) { e.preventDefault(); keyRef.current.toggle(); }
      else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); keyRef.current.onDelete(); }
      else if (!mod && e.key.toLowerCase() === "s") keyRef.current.onSplit();
      else if (!mod && e.key.toLowerCase() === "d") keyRef.current.onDuplicate();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [h]);

  const setPin = (pin: Layer["pin"]) => selected && setLayers((ls) => ls.map((l) => (l.id === selected.id ? { ...l, pin: l.pin === pin ? null : pin } : l)));
  const isVideo = selected?.kind === "video";
  const menuItems: (MenuItem | "sep")[] = [
    { label: "Split at playhead", icon: "content_cut", kbd: "S", onSelect: onSplit },
    { label: "Duplicate", icon: "content_copy", kbd: "D", onSelect: onDuplicate },
    { label: "Replace media…", icon: "swap_horiz", onSelect: () => setReplacing(true) },
    "sep",
    { label: selected?.pin === "opener" ? "Unpin opener" : "Pin as opener", icon: "push_pin", disabled: !isVideo, onSelect: () => setPin("opener") },
    { label: selected?.pin === "finale" ? "Unpin finale" : "Pin as finale", icon: "flag", disabled: !isVideo, onSelect: () => setPin("finale") },
    "sep",
    { label: "Delete", icon: "delete", kbd: "⌫", danger: true, onSelect: onDelete },
  ];
  const hasPhotos = media.some((m) => m.kind === "photo");
  const hits = useMemo(
    () => project.song.onsets
      .filter(([t]) => t >= project.range.start && t <= project.range.end)
      .sort((a, b) => b[1] - a[1]).slice(0, 24) // the strongest hits only, so the bar stays readable
      .map(([t]) => Math.round((t - project.range.start) * 1000) / 1000),
    [project.song.onsets, project.range],
  );
  const hitPct = selected?.note?.match(/(\d+)%/)?.[1];
  const exporting = !!job && (job.status === "bundling" || job.status === "rendering");
  const pinned = layers.filter((l) => l.pin).length;
  return (
    <div className="editor">
      {topSlot && createPortal(
        <>
          <div className="top-group">
            <button className="icon-btn sm" onClick={h.undo} disabled={!h.canUndo} aria-label="Undo" title="Undo (⌘Z)"><Icon name="undo" /></button>
            <button className="icon-btn sm" onClick={h.redo} disabled={!h.canRedo} aria-label="Redo" title="Redo (⇧⌘Z)"><Icon name="redo" /></button>
            <button className="icon-btn sm" onClick={() => setShowKeys(true)} aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)"><Icon name="keyboard" /></button>
          </div>
          <span className={`save-state ${saved}`} role="status"><i />{saved === "saving" ? "Saving…" : saved === "error" ? "Not saved" : "Saved"}</span>
          <div className="loop-pill" title="Selecting a clip plays just that clip, repeating. Esc deselects.">
            <Switch label="Loop" checked={loopClip} onChange={setLoopClip} />
            {loopRange && <span className="mono accent">clip {selectedNumber}</span>}
          </div>
          <button className="primary" onClick={exportReel} disabled={exporting}><Icon name="ios_share" />Export</button>
        </>,
        topSlot,
      )}
      {notice && (
        <div className="notice" role="status">
          <Icon name="graphic_eq" className="amber" />
          <p>{notice}</p>
          <button className="icon-btn sm ghost" onClick={() => setNotice(null)} aria-label="Dismiss"><Icon name="close" /></button>
        </div>
      )}
      {error && (
        <div className="notice err" role="alert">
          <Icon name="error" />
          <p>{error}</p>
          <button className="icon-btn sm ghost" onClick={() => setError(null)} aria-label="Dismiss"><Icon name="close" /></button>
        </div>
      )}
      <div className="editor-main">
        <aside className="side-left">
          <MediaBin media={media} onPick={addMedia} title="Your media" hint="Click to add at the playhead." />
        </aside>
        <main className="stage">
          <div className="phone-wrap">
            <div className="phone">
              <Player
                ref={setPlayer}
                component={Reel}
                inputProps={inputProps}
                durationInFrames={reelDurationInFrames(project)}
                fps={FPS}
                compositionWidth={WIDTH}
                compositionHeight={HEIGHT}
                clickToPlay
                loop
                inFrame={loopRange?.a}
                outFrame={loopRange?.b}
                style={{ height: "100%", width: "100%" }}
              />
              <span className="hud tl mono">1080×1920</span>
              {selected && <span className="hud tr mono">clip {selectedNumber}{hitPct ? ` · ${hitPct}% hit` : ""}</span>}
            </div>
          </div>
          <Transport player={player} durationFrames={reelDurationInFrames(project)} hits={hits} />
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
            onRepeatPhotos={(v) => h.set((p) => ({ ...p, repeatPhotos: v }), "repeat")}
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
        onMenu={(id, x, y) => setMenu({ id, x, y })}
        onReordered={({ position, slowed }) => {
          toast({ text: `Clip moved to position ${position}`, action: { label: "Undo", onClick: h.undo } });
          if (slowed) toast({ tone: "notice", text: `${slowed} clip${slowed === 1 ? " was" : "s were"} shorter than the slot and now play${slowed === 1 ? "s" : ""} slower.`, action: { label: "Undo", onClick: h.undo } });
        }}
      />
      {replacing && selected && createPortal(
        <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) setReplacing(false); }}>
          <div className="sheet narrow" role="dialog" aria-modal="true" aria-label="Replace clip">
            <header className="sheet-head"><h2>Replace clip</h2><button className="icon-btn" onClick={() => setReplacing(false)} aria-label="Close"><Icon name="close" /></button></header>
            <MediaBin
              media={media}
              title={`"${selected.name}"`}
              hint="Timing and effects stay; the in-point is adjusted if the new clip is shorter."
              onPick={(m) => { setLayers((ls) => ls.map((l) => (l.id === selected.id ? replaceMedia(l, m) : l))); setReplacing(false); }}
            />
            <footer className="sheet-foot"><button className="glass" onClick={() => setReplacing(false)}>Cancel</button></footer>
          </div>
        </div>,
        document.body,
      )}
      {menu && selected && selected.id === menu.id && (
        <ContextMenu x={menu.x} y={menu.y} onClose={() => setMenu(null)} items={menuItems} />
      )}
      {showKeys && <ShortcutsSheet onClose={() => setShowKeys(false)} />}
      {askReplan && (
        <ConfirmDialog
          tone="notice" icon="refresh"
          title="Rebuild the edit?"
          body="Your manual changes will be replaced. Pinned clips are kept, and you can undo with ⌘Z."
          extra={<span className="pill"><Icon name="push_pin" />{pinned} pinned clip{pinned === 1 ? "" : "s"} kept</span>}
          confirmLabel="Rebuild"
          onConfirm={() => void doReplan(askReplan)} onCancel={() => setAskReplan(null)}
        />
      )}
      {job && <ExportDialog job={job} reelDur={reelDur} onClose={() => setJob(null)} onRetry={() => { setJob(null); void exportReel(); }} />}
    </div>
  );
}
