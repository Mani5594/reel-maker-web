import { useEffect, useState } from "react";
import type { ArcId, MediaItem, Project } from "@reel/composition";
import { getProject, saveProject, type Loaded } from "./api";
import { Home } from "./steps/Home";
import { Icon } from "./ui/Icon";
import { Logo } from "./ui/Logo";
import { ToastProvider } from "./ui/Toast";
import { TooltipHost } from "./ui/TooltipHost";
import { Editor } from "./editor/Editor";
import { MediaStep } from "./steps/MediaStep";
import { SongStep } from "./steps/SongStep";
import { StyleStep } from "./steps/StyleStep";

type Step = "home" | "song" | "style" | "media" | "editor";
const STEPS: { id: Step; label: string }[] = [
  { id: "song", label: "1 Song" }, { id: "style", label: "2 Style" }, { id: "media", label: "3 Media" }, { id: "editor", label: "4 Edit" },
];

export function App() {
  return (
    <ToastProvider>
      <TooltipHost />
      <AppInner />
    </ToastProvider>
  );
}

function AppInner() {
  const [step, setStep] = useState<Step>("home");
  const [title, setTitle] = useState("");
  const [homeError, setHomeError] = useState<string | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [planVersion, setPlanVersion] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [savedCount, setSavedCount] = useState<number | null>(null);
  const [topSlot, setTopSlot] = useState<HTMLElement | null>(null);

  const resume = (id: string) => {
    setLoading(true);
    setHomeError(null);
    getProject(id)
      .then((l) => {
        setProject(l.project); setMedia(l.media); setNotice(null); setPlanVersion((v) => v + 1);
        setStep(l.project.layers.length ? "editor" : l.media.length ? "media" : "song");
      })
      .catch((e: Error) => setHomeError(e.message))
      .finally(() => setLoading(false));
  };
  const home = async () => {
    if (project) await saveProject(project).catch(() => undefined); // flush an edit still waiting for its autosave
    setProject(null); setMedia([]); setNotice(null); setStep("home");
  };
  const create = (t: string) => { setTitle(t); setProject(null); setMedia([]); setNotice(null); setStep("song"); };

  const loaded = (l: Loaded) => { setProject(l.project); setMedia(l.media); };
  const patch = (p: Partial<Project>) => setProject((cur) => (cur ? { ...cur, ...p } : cur));
  useEffect(() => {
    document.body.classList.toggle("in-editor", step === "editor");
    return () => document.body.classList.remove("in-editor");
  }, [step]);
  const reachable = (s: Step) => (s === "home" ? true : s === "song" ? !!project || !!title : !project ? false : s === "editor" ? project.layers.length > 0 : true);

  if (loading) return <div className="shell"><div className="page"><p className="muted">Loading…</p></div></div>;
  return (
    <div className={step === "editor" ? "shell full" : "shell"}>
      <header className="topbar">
        <button className="brand" onClick={step === "home" ? undefined : home} aria-label="Reel Maker, all reels">
          <Logo /><span>Reel Maker</span>
        </button>
        {step === "home" ? (
          savedCount !== null && <span className="chip mono"><i className="dot ok" />{savedCount} saved locally</span>
        ) : (
          <>
            {step === "editor" && <><span className="v-rule" /><button className="link" onClick={() => setStep("media")}><Icon name="arrow_back" /> Back to media</button></>}
            {(project?.title || title) && <span className="chip" title="Project">{project?.title ?? title}</span>}
            <nav className="steps" aria-label="Steps">
              {STEPS.map((s, i) => {
                const done = STEPS.findIndex((x) => x.id === step) > i && reachable(s.id);
                return (
                  <button key={s.id} className={step === s.id ? "on" : done ? "done" : ""} disabled={!reachable(s.id)} onClick={() => setStep(s.id)} aria-current={step === s.id ? "step" : undefined}>
                    {done && <Icon name="check" />}{s.label}
                  </button>
                );
              })}
            </nav>
            {step === "editor" ? <div className="top-slot" ref={setTopSlot} /> : <button className="link" onClick={home}><Icon name="arrow_back" /> All reels</button>}
          </>
        )}
      </header>
      <div className="page">
      {step === "home" && <Home onNew={create} onResume={resume} onCount={setSavedCount} error={homeError} />}
      {step === "song" && (
        <SongStep
          project={project}
          title={title}
          onLoaded={loaded}
          onRange={(range) => { patch({ range }); if (project) void saveProject({ ...project, range }); }}
          onBack={home}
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
          repeatPhotos={!!project.repeatPhotos}
          onRepeatPhotos={(repeatPhotos) => patch({ repeatPhotos })}
          orderMode={project.orderMode ?? "auto"}
          onOrderMode={(orderMode) => patch({ orderMode })}
          onPlanned={(p, n) => { setProject(p); setNotice(n); setPlanVersion((v) => v + 1); setStep("editor"); }}
          onBack={() => setStep("style")}
        />
      )}
      {step === "editor" && project && (
        <Editor key={planVersion} initial={project} media={media} initialNotice={notice} onChange={setProject} onBack={() => setStep("media")} topSlot={topSlot} />
      )}
      </div>
    </div>
  );
}
