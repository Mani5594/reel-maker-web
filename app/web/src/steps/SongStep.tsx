import { useRef, useState } from "react";
import { ErrorBox } from "../ui/FieldError";
import type WaveSurfer from "wavesurfer.js";
import { snapToBeat, type Project } from "@reel/composition";
import { createProject, type Loaded } from "../api";
import { Waveform } from "../Waveform";
import { fmt } from "../components";
import { Icon } from "../ui/Icon";

interface Props {
  project: Project | null;
  title: string;
  onLoaded: (l: Loaded) => void;
  onRange: (r: { start: number; end: number }) => void;
  onBack: () => void;
  onNext: () => void;
}

export function SongStep({ project, title, onLoaded, onRange, onBack, onNext }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ws = useRef<WaveSurfer | null>(null);

  async function onFile(file: File) {
    setBusy(true);
    setError(null);
    try {
      const l = await createProject(file, project?.title ?? title);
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
      <div className="step-head">
        <div>
          <h1 className="display">Pick your song</h1>
          <p className="lede">Load an audio file from your computer and select the section your reel will cut to. Analysis runs on this computer.</p>
        </div>
        <label className="btn glass">
          <Icon name="upload_file" className="accent" />{busy ? "Analyzing…" : song ? "Change song" : "Upload song"}
          <input type="file" accept="audio/*" hidden disabled={busy} onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
        </label>
      </div>
      {error && <ErrorBox text={error} onDismiss={() => setError(null)} />}
      {busy && <p className="busy">Analyzing the song… this takes a few seconds.</p>}
      {!song && !busy && (
        <div className="empty"><p>No song yet. Upload one of your own tracks to begin.</p></div>
      )}
      {project && song && (
        <>
          <div className="meta-strip">
            <span className="mono strong"><Icon name="music_note" className="amber" /> {song.name} · {song.bpm} BPM · {fmt(song.duration).replace(/\.\d+$/, "")} · {song.onsets.length} hits detected</span>
            <span className="pill amber mono">Beats analyzed</span>
          </div>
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
          <p className="summary">
            Reel length: <b>{(project.range.end - project.range.start).toFixed(1)} s</b>{" "}
            <span className="mono muted">({fmt(project.range.start)} → {fmt(project.range.end)})</span>
          </p>
        </>
      )}
      <footer className="wizard-footer">
        <button className="glass" onClick={onBack}><Icon name="arrow_back" />Back</button>
        <button className="primary" disabled={!project} onClick={onNext}>Next: choose a style <Icon name="arrow_forward" /></button>
      </footer>
    </section>
  );
}
