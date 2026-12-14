import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";

export type Tone = "info" | "notice" | "success" | "danger";

interface ConfirmProps {
  title: string;
  body: ReactNode;
  icon?: string;
  tone?: Tone;
  /** a small strip under the text, e.g. what is affected */
  extra?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * A centred glass dialog on a dimmed, blurred backdrop. Focus starts on the safe button, Tab stays inside,
 * Esc cancels. Destructive dialogs ignore clicks on the backdrop so they can't be dismissed by accident.
 */
export function ConfirmDialog({
  title, body, icon, tone = "info", extra, confirmLabel, cancelLabel = "Cancel", busy = false, onConfirm, onCancel,
}: ConfirmProps) {
  const box = useRef<HTMLDivElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    cancel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); onCancel(); }
      if (e.key !== "Tab" || !box.current) return;
      const f = [...box.current.querySelectorAll<HTMLElement>("button:not(:disabled)")];
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); prev?.focus?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const glyph = icon ?? (tone === "danger" ? "delete" : tone === "notice" ? "warning" : tone === "success" ? "check_circle" : "info");
  return createPortal(
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget && tone !== "danger") onCancel(); }}>
      <div className={`dialog tone-${tone}`} role="alertdialog" aria-modal="true" aria-labelledby="dlg-title" aria-describedby="dlg-body" ref={box}>
        <span className="dialog-icon"><Icon name={glyph} /></span>
        <div className="dialog-text">
          <h3 id="dlg-title">{title}</h3>
          <p id="dlg-body">{body}</p>
        </div>
        {extra && <div className="dialog-extra">{extra}</div>}
        <div className="dialog-actions">
          <button ref={cancel} className="btn-quiet" onClick={onCancel} disabled={busy}>{cancelLabel}</button>
          <button className={tone === "danger" ? "btn-danger" : "primary"} onClick={onConfirm} disabled={busy}>{confirmLabel}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
