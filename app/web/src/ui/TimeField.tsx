import { useEffect, useState } from "react";
import { fmt } from "../components";
import { FieldError } from "./FieldError";

/** "0:12.40", "12.4" or "1:02" → seconds (NaN if it can't be read). */
export function parseTime(text: string): number {
  const t = text.trim().replace(",", ".");
  const m = t.match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/);
  if (!m) return NaN;
  return (m[1] ? Number(m[1]) * 60 : 0) + Number(m[2]);
}

/** A mono text field that shows m:ss.cc and accepts either that or plain seconds. */
export function TimeField({ label, value, onCommit }: { label: string; value: number; onCommit: (seconds: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  useEffect(() => { setDraft(null); setBad(false); }, [value]);
  const commit = () => {
    if (draft === null) return;
    const v = parseTime(draft);
    if (!Number.isFinite(v)) { setBad(true); return; } // keep what they typed so they can fix it
    setDraft(null);
    setBad(false);
    onCommit(v);
  };
  return (
    <label className="field time-field">
      <span className="eyebrow">{label}</span>
      <input
        type="text" inputMode="decimal" value={draft ?? fmt(value)} aria-label={`${label} (m:ss.cc or seconds)`}
        aria-invalid={bad || undefined} aria-describedby={bad ? `tf-${label}` : undefined}
        onChange={(e) => { setDraft(e.target.value); setBad(false); }} onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { setDraft(null); setBad(false); (e.target as HTMLInputElement).blur(); } }}
      />
      {bad && <FieldError id={`tf-${label}`}>Try 1:02.5 or 62</FieldError>}
    </label>
  );
}
