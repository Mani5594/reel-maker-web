import { useEffect, useState } from "react";
import type { ArcId, MediaItem, Project } from "@reel/composition";
import { getProject, saveProject, type Loaded } from "./api";
import { Editor } from "./editor/Editor";
import { MediaStep } from "./steps/MediaStep";
import { SongStep } from "./steps/SongStep";
import { StyleStep } from "./steps/StyleStep";

type Step = "song" | "style" | "media" | "editor";
const STEPS: { id: Step; label: string }[] = [
  { id: "song", label: "1 Song" }, { id: "style", label: "2 Style" }, { id: "media", label: "3 Media" }, { id: "editor", label: "4 Edit" },
];
const KEY = "reelProjectId";

export function App() {
  const [step, setStep] = useState<Step>("song");
  const [project, setProject] = useState<Project | null>(null);
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [planVersion, setPlanVersion] = useState(0);
  const [loading, setLoading] = useState(!!localStorage.getItem(KEY));

  // resume the last project after a refresh
  useEffect(() => {
    const id = localStorage.getItem(KEY);
    if (!id) return;
    getProject(id)
      .then((l) => { setProject(l.project); setMedia(l.media); setStep(l.project.layers.length ? "editor" : l.media.length ? "media" : "style"); })
      .catch(() => localStorage.removeItem(KEY))
      .finally(() => setLoading(false));
  }, []);

  const loaded = (l: Loaded) => { localStorage.setItem(KEY, l.project.id); setProject(l.project); setMedia(l.media); };
  const patch = (p: Partial<Project>) => setProject((cur) => (cur ? { ...cur, ...p } : cur));
  const reachable = (s: Step) => (s === "song" ? true : !project ? false : s === "editor" ? project.layers.length > 0 : true);

  if (loading) return <div className="app"><p className="muted">Loading…</p></div>;
  return (
    <div className={step === "editor" ? "shell full" : "shell"}>
      <nav className="stepper">
        <b>🎬 Reel Maker</b>
        {STEPS.map((s) => (
          <button key={s.id} className={step === s.id ? "on" : ""} disabled={!reachable(s.id)} onClick={() => setStep(s.id)}>{s.label}</button>
        ))}
        {project && <button className="link" onClick={() => { localStorage.removeItem(KEY); setProject(null); setMedia([]); setStep("song"); }}>New reel</button>}
      </nav>
      {step === "song" && (
        <SongStep
          project={project}
          onLoaded={loaded}
          onRange={(range) => { patch({ range }); if (project) void saveProject({ ...project, range }); }}
          onNext={() => setStep("style")}
        />
      )}
      {step === "style" && project && (
        <StyleStep arc={project.arc} song={project.song} range={project.range} onArc={(arc: ArcId) => patch({ arc })} onBack={() => setStep("song")} onNext={() => setStep("media")} />
      )}
      {step === "media" && project && (
        <MediaStep
          project={project}
          media={media}
          onMedia={setMedia}
          onProject={setProject}
          photoMix={project.photoMix}
          onPhotoMix={(photoMix) => patch({ photoMix })}
          onPlanned={(p) => { setProject(p); setPlanVersion((v) => v + 1); setStep("editor"); }}
          onBack={() => setStep("style")}
        />
      )}
      {step === "editor" && project && (
        <Editor key={planVersion} initial={project} media={media} onChange={setProject} onBack={() => setStep("media")} />
      )}
    </div>
  );
}
