import { useEffect } from "react";
import { createPortal } from "react-dom";
import { fmt } from "../components";
import { Icon } from "../ui/Icon";
import type { Job } from "../api";

const STAGES = ["Bundling", "Rendering", "Done"] as const;

export function ExportDialog({ job, reelDur, onClose, onRetry }: { job: Job; reelDur: number; onClose: () => void; onRetry: () => void }) {
  const running = job.status === "bundling" || job.status === "rendering";
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !running) onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [running, onClose]);
  const stage = job.status === "bundling" ? 0 : job.status === "rendering" ? 1 : 2;
  const pct = job.status === "bundling" ? 0 : Math.round(job.progress * 100);
  const R = 42, C = 2 * Math.PI * R;
  return createPortal(
    <div className="scrim">
      <div className="dialog export-dialog" role="dialog" aria-modal="true" aria-labelledby="exp-title">
        {running && (
          <>
            <h3 id="exp-title">Exporting your reel</h3>
            <div className="ring">
              <svg viewBox="0 0 100 100" width="120" height="120" aria-hidden="true">
                <circle cx="50" cy="50" r={R} fill="none" stroke="#2A3040" strokeWidth="6" />
                <circle cx="50" cy="50" r={R} fill="none" stroke="#8FB4FF" strokeWidth="6" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - (job.status === "bundling" ? 0.04 : job.progress))} transform="rotate(-90 50 50)" className={job.status === "bundling" ? "spin" : ""} />
              </svg>
              <span className="mono">{job.status === "bundling" ? "…" : `${pct}%`}</span>
            </div>
            <ol className="stages">
              {STAGES.map((s, i) => <li key={s} className={i === stage ? "on" : i < stage ? "past" : ""}>{s}</li>)}
            </ol>
            <p className="muted center">{job.status === "bundling" ? "Preparing. The first export also downloads a small headless browser." : "Rendering 1080×1920 video."} Keep this tab open.</p>
          </>
        )}
        {job.status === "done" && (
          <>
            <span className="dialog-icon ok"><Icon name="check_circle" /></span>
            <h3 id="exp-title">Your reel is ready</h3>
            <video src={job.outputUrl} controls className="export-video" />
            <p className="mono muted center">1080×1920 · H.264 · {fmt(reelDur)}</p>
            <div className="dialog-actions">
              <button className="glass" onClick={onClose}>Close</button>
              <a className="btn primary" href={job.outputUrl} download><Icon name="download" />Download MP4</a>
            </div>
          </>
        )}
        {job.status === "error" && (
          <>
            <span className="dialog-icon bad"><Icon name="error" /></span>
            <h3 id="exp-title">Export failed</h3>
            <pre className="err-box">{job.error}</pre>
            <div className="dialog-actions">
              <button className="glass" onClick={onClose}>Close</button>
              <button className="primary" onClick={onRetry}>Try again</button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
