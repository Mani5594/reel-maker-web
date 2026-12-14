import { useEffect, useRef, useState } from "react";

interface Tip { x: number; y: number; below: boolean; title: string; lines: string[]; kbd: string | null }

/**
 * Replaces the browser's plain tooltips with the studio style. It watches the whole page, so every
 * element with a `title` gets it: hover (after 400 ms) or keyboard focus. A trailing "(S)" or "(⌘Z)" becomes
 * a key chip; a title with several lines becomes a small hover card.
 */
export function TooltipHost() {
  const [tip, setTip] = useState<Tip | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const current = useRef<Element | null>(null);

  useEffect(() => {
    const textOf = (el: Element) => {
      const t = el.getAttribute("title");
      if (t !== null) {
        // keep the text for us and stop the browser from showing its own tooltip
        el.setAttribute("data-tip", t);
        el.removeAttribute("title");
        if (!el.textContent?.trim() && !el.getAttribute("aria-label")) el.setAttribute("aria-label", t.split("\n")[0]);
      }
      return el.getAttribute("data-tip");
    };
    const hide = () => { window.clearTimeout(timer.current); current.current = null; setTip(null); };
    const show = (el: Element, delay: number) => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        const raw = textOf(el);
        if (!raw || !el.isConnected) return;
        const lines = raw.split("\n").map((l) => l.trim()).filter(Boolean);
        let first = lines[0];
        let kbd: string | null = null;
        const m = lines.length === 1 ? first.match(/^(.*\S)\s*\(([^()]{1,10})\)$/) : null;
        if (m) { first = m[1]; kbd = m[2]; }
        const r = el.getBoundingClientRect();
        const below = r.top < 90;
        setTip({ x: Math.min(window.innerWidth - 16, Math.max(16, r.left + r.width / 2)), y: below ? r.bottom + 8 : r.top - 8, below, title: first, lines: lines.slice(1), kbd });
      }, delay);
    };
    const over = (e: Event) => {
      const el = (e.target as Element | null)?.closest?.("[title], [data-tip]");
      if (!el) { if (current.current) hide(); return; }
      if (el === current.current) return;
      hide();
      current.current = el;
      textOf(el); // take the native title away straight away
      show(el, 400);
    };
    const focus = (e: Event) => { const el = (e.target as Element).closest?.("[title], [data-tip]"); if (el) { hide(); current.current = el; show(el, 0); } };
    document.addEventListener("mouseover", over);
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", hide);
    document.addEventListener("pointerdown", hide, true);
    document.addEventListener("keydown", hide, true);
    window.addEventListener("scroll", hide, true);
    return () => {
      hide();
      document.removeEventListener("mouseover", over);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", hide);
      document.removeEventListener("pointerdown", hide, true);
      document.removeEventListener("keydown", hide, true);
      window.removeEventListener("scroll", hide, true);
    };
  }, []);

  if (!tip) return null;
  const card = tip.lines.length > 0;
  return (
    <div className={`tip ${card ? "card" : ""} ${tip.below ? "below" : ""}`} style={{ left: tip.x, top: tip.y }} role="tooltip">
      <span className="tip-title">{tip.title}</span>
      {tip.kbd && <kbd>{tip.kbd}</kbd>}
      {tip.lines.map((l, i) => <span key={i} className={`tip-line mono ${/hit|planner/i.test(l) ? "amber" : ""}`}>{l}</span>)}
    </div>
  );
}
