import { useRef, useState } from "react";
import type WaveSurfer from "wavesurfer.js";
import { snapToBeat, type Project } from "@reel/composition";
import { createProject, type Loaded } from "../api";
import { Waveform } from "../Waveform";
import { fmt } from "../components";

interface Props {
  project: Project | null;
  onLoaded: (l: Loaded) => void;
  onRange: (r: { start: number; end: number }) => void;
  onNext: () => void;
}

export function SongStep({ project, onLoaded, onRange, onNext }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ws = useRef<WaveSurfer | null>(null);

  async function onFile(file: File) {
    setBusy(true);
    setError(null);
    try {
      const l = await createProject(file);
      const beats = l.project.song.beats;
      const start = beats[0] ?? 0;
      const end = Math.min(l.project.song.duration, snapToBeat(start + 20, beats));
      onLoaded({ ...l, project: { ...l.project, range: { start, end } } });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const song = project?.song;
  return (
    <section className="step">
      <h2>1. Pick your song</h2>
      <p className="muted">Upload one of your own tracks, then drag the highlighted region (or its edges) to choose which part the reel uses. Zoom in for a precise start and end. Analysis runs on this computer.</p>
      <div className="row">
        <label className="btn primary">
          {busy ? "Analyzing…" : song ? "Change song" : "Upload song"}
          <input type="file" accept="audio/*" hidden disabled={busy} onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
        </label>
        {song && <span className="muted">{song.name} · {song.bpm} BPM · {fmt(song.duration)} · {song.onsets.length} hits detected</span>}
      </div>
      {error && <p className="error">{error}</p>}
      {project && song && (
        <>
          <Waveform
            key={project.id}
            audioUrl={song.src}
            duration={song.duration}
            beats={song.beats}
            energy={song.energy}
            energyRate={song.energyRate}
            range={project.range}
            onRangeChange={onRange}
            onReady={(w) => (ws.current = w)}
          />
          <div className="row">
            <span>Reel length: <b>{(project.range.end - project.range.start).toFixed(1)}s</b> ({fmt(project.range.start)} → {fmt(project.range.end)})</span>
            <button onClick={() => ws.current?.play(project.range.start, project.range.end)}>▶ Play selection</button>
            <button onClick={() => ws.current?.pause()}>Pause</button>
          </div>
          <p className="muted">The orange line is musical intensity and the faint lines are beats. Tick "Snap to beats" to make the edges jump to beats; otherwise they move freely. You can also type exact start and end seconds.</p>
          <div className="row end"><button className="primary" onClick={onNext}>Next: choose a style →</button></div>
        </>
      )}
    </section>
  );
}
