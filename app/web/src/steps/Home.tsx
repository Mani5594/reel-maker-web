import { useEffect, useState } from "react";
import { deleteProject, listProjects, renameProject, type ProjectSummary } from "../api";
import { Icon } from "../ui/Icon";
import { ConfirmDialog } from "../ui/Dialog";
import { useToast } from "../ui/Toast";
import { ErrorBox, FieldError } from "../ui/FieldError";

interface Props {
  onNew: (title: string) => void;
  onResume: (id: string) => void;
  onCount: (n: number) => void;
  error: string | null;
}

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d < 30 ? `${d} d ago` : new Date(t).toLocaleDateString();
};

const WAVE = [8, 20, 36, 16, 28, 44, 24, 12, 32, 48, 24, 16, 36, 20, 32, 12, 24, 8];

export function Home({ onNew, onResume, onCount, error }: Props) {
  const toast = useToast();
  const [nameErr, setNameErr] = useState<string | null>(null);
  const [renameErr, setRenameErr] = useState<string | null>(null);
  const [list, setList] = useState<ProjectSummary[] | null>(null);
  const [title, setTitle] = useState("");
  const [err, setErr] = useState<string | null>(error);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [deleting, setDeleting] = useState<ProjectSummary | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = () => listProjects().then((l) => { setList(l); onCount(l.length); }).catch((e: Error) => { setErr(e.message); setList([]); });
  useEffect(() => { void refresh(); }, []);

  async function commitRename() {
    if (!editing) return;
    const e = editing;
    if (!e.text.trim()) { setRenameErr("A reel needs a name"); return; } // stay in the field so it can be fixed
    try {
      await renameProject(e.id, e.text);
      setEditing(null); setRenameErr(null);
      await refresh();
      toast({ tone: "success", text: "Reel renamed", duration: 2000 });
    } catch (x) { setRenameErr((x as Error).message); }
  }
  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true);
    try { await deleteProject(deleting.id); toast({ tone: "success", text: `Deleted \u201c${deleting.title}\u201d` }); setDeleting(null); await refresh(); } catch (x) { setErr((x as Error).message); setDeleting(null); } finally { setBusy(false); }
  }

  const go = () => { if (!title.trim()) { setNameErr("A reel needs a name"); return; } onNew(title.trim()); };
  return (
    <section className="step home">
      <h1 className="display">Your reels</h1>
      <p className="lede">Each reel is a project saved on this computer: song, media, plan and exports.</p>
      {err && <ErrorBox text={err} onDismiss={() => setErr(null)} />}

      <form className="hero-card" onSubmit={(e) => { e.preventDefault(); go(); }} aria-label="Create a new reel">
        <svg viewBox="0 0 1200 120" preserveAspectRatio="none" className="wave-ambient" aria-hidden="true">
          <path d="M0,60 Q75,20 150,60 T300,60 T450,60 T600,60 T750,60 T900,60 T1050,60 T1200,60" fill="none" stroke="#8FB4FF" strokeWidth="1.5" />
          <path d="M0,68 Q90,98 180,68 T360,68 T540,68 T720,68 T900,68 T1080,68 T1200,68" fill="none" stroke="#FFB454" strokeWidth="1" strokeOpacity="0.7" />
        </svg>
        <label className="field grow">
          <span className="eyebrow primary">New reel</span>
          <span className="input-icon">
            <Icon name="movie" />
            <input
              type="text" placeholder="Name your reel, e.g. Goa trip" value={title} maxLength={80} autoFocus
              aria-invalid={nameErr ? true : undefined} aria-describedby={nameErr ? "new-name-err" : undefined}
              onChange={(e) => { setTitle(e.target.value); setNameErr(null); }}
            />
          </span>
          {nameErr && <FieldError id="new-name-err">{nameErr}</FieldError>}
        </label>
        <button type="submit" className="primary lg">Create <Icon name="arrow_forward" /></button>
      </form>

      <div className="list-head">
        <h2 className="eyebrow">Saved projects</h2>
        {!!list?.length && <span className="muted">Sorted by recent</span>}
      </div>
      {list === null && <p className="muted">Loading…</p>}
      {list?.length === 0 && (
        <div className="empty">
          <svg width="260" height="56" viewBox="0 0 260 56" fill="none" aria-hidden="true" opacity=".35">
            {WAVE.map((h, i) => (
              <rect key={i} x={12 + i * 12} y={28 - h / 2} width="4" height={h} rx="2" fill={i % 4 === 0 && i > 0 ? "#FFB454" : "#8FB4FF"} />
            ))}
          </svg>
          <p>No saved reels yet. Create your first one above.</p>
        </div>
      )}
      <div className="proj-list">
        {list?.map((p) => (
          <article
            className="proj" key={p.id} tabIndex={0} role="button" title={`Click to resume ${p.title}`}
            onClick={(e) => { if (!(e.target as HTMLElement).closest("button, input")) onResume(p.id); }}
            onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onResume(p.id); } }}
          >
            <div className="proj-thumb" style={p.thumb ? { backgroundImage: `url(${p.thumb})` } : undefined}>{!p.thumb && <Icon name="movie" />}</div>
            <div className="proj-main">
              <div className="proj-title">
                {editing?.id === p.id ? (
                  <input
                    className="rename" autoFocus value={editing.text} maxLength={80}
                    aria-invalid={renameErr ? true : undefined} aria-describedby={renameErr ? "rename-err" : undefined}
                    onChange={(e) => { setEditing({ id: p.id, text: e.target.value }); setRenameErr(null); }}
                    onBlur={commitRename}
                    onKeyDown={(e) => { if (e.key === "Enter") void commitRename(); if (e.key === "Escape") { setEditing(null); setRenameErr(null); } }}
                  />
                ) : (
                  <h3>{p.title}</h3>
                )}
                {editing?.id === p.id && renameErr && <FieldError id="rename-err">{renameErr}</FieldError>}
                {p.clips > 0
                  ? <span className="pill ok"><i />Planned</span>
                  : <span className="pill">Not planned yet</span>}
              </div>
              <span className="mono muted">
                {p.songName.replace(/\.[^.]+$/, "")} · {p.reelSeconds} s · {p.media} media · {p.clips} clips planned · {ago(p.updatedAt)}
              </span>
            </div>
            <div className="proj-actions">
              <button className="icon-btn" aria-label={`Rename ${p.title}`} title="Rename" onClick={() => setEditing({ id: p.id, text: p.title })}><Icon name="edit" /></button>
              <button className="icon-btn danger" aria-label={`Delete ${p.title}`} title="Delete" onClick={() => setDeleting(p)}><Icon name="delete" /></button>
            </div>
          </article>
        ))}
      </div>

      {deleting && (
        <ConfirmDialog
          tone="danger"
          title={`Delete "${deleting.title}"?`}
          body="This removes the song, all uploaded media and any exports for this reel from this computer. You can't undo this."
          extra={<><span className="mini-thumb" style={deleting.thumb ? { backgroundImage: `url(${deleting.thumb})` } : undefined} /><span className="mono muted">{deleting.media} media · {deleting.reelSeconds} s</span></>}
          confirmLabel="Delete reel" busy={busy}
          onConfirm={confirmDelete} onCancel={() => setDeleting(null)}
        />
      )}
    </section>
  );
}
