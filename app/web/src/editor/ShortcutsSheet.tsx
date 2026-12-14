import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../ui/Icon";

const GROUPS: { title: string; rows: [string, string][] }[] = [
  { title: "Playback", rows: [["Play / Pause", "Space"], ["Loop the selected clip", "Select a clip"]] },
  { title: "Editing", rows: [["Split at playhead", "S"], ["Duplicate", "D"], ["Delete", "⌫"], ["Undo", "⌘Z"], ["Redo", "⇧⌘Z"], ["Deselect", "Esc"]] },
  { title: "Timeline", rows: [["Zoom", "⌘ + wheel"], ["Slide a clip's source", "Alt + drag"], ["Reorder", "Drag the row grip"], ["Clip menu", "Right-click"]] },
  { title: "Help", rows: [["This sheet", "?"]] },
];

export function ShortcutsSheet({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" || e.key === "?") { e.preventDefault(); onClose(); } };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [onClose]);
  return createPortal(
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet narrow shortcuts" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
        <header className="sheet-head"><h2>Keyboard shortcuts</h2><button className="icon-btn" autoFocus onClick={onClose} aria-label="Close"><Icon name="close" /></button></header>
        <div className="sc-grid">
          {GROUPS.map((g) => (
            <section key={g.title}>
              <span className="eyebrow">{g.title}</span>
              {g.rows.map(([a, k]) => <div key={a} className="sc-row"><span>{a}</span><kbd>{k}</kbd></div>)}
            </section>
          ))}
        </div>
        <p className="muted small">On Windows and Linux, use Ctrl instead of ⌘.</p>
      </div>
    </div>,
    document.body,
  );
}
