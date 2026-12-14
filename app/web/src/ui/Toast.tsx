import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";

export type ToastTone = "info" | "notice" | "success" | "error";
export interface ToastOptions {
  tone?: ToastTone;
  text: string;
  /** one optional action, e.g. Undo or Retry */
  action?: { label: string; onClick: () => void };
  /** ms; default 4000 (errors 6000) */
  duration?: number;
}
interface Item extends ToastOptions { id: number; tone: ToastTone; duration: number }

const ICON: Record<ToastTone, string> = { info: "info", notice: "warning", success: "check_circle", error: "error" };
const MAX = 3;

const Ctx = createContext<(t: ToastOptions) => void>(() => undefined);
/** `const toast = useToast(); toast({ tone: "success", text: "Saved" })` */
export const useToast = () => useContext(Ctx);

function ToastView({ item, onDone }: { item: Item; onDone: () => void }) {
  const timer = useRef<number | undefined>(undefined);
  const left = useRef(item.duration);
  const started = useRef(0);
  const start = () => { started.current = Date.now(); timer.current = window.setTimeout(onDone, left.current); };
  const pause = () => { window.clearTimeout(timer.current); left.current -= Date.now() - started.current; };
  useEffect(() => { start(); return () => window.clearTimeout(timer.current); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  return (
    <div
      className={`toast tone-${item.tone}`} role={item.tone === "error" ? "alert" : "status"}
      onMouseEnter={pause} onMouseLeave={start} onFocus={pause} onBlur={start}
    >
      <Icon name={ICON[item.tone]} />
      <span className="toast-text">{item.text}</span>
      {item.action && (
        <button className="toast-action" onClick={() => { item.action!.onClick(); onDone(); }}>{item.action.label}</button>
      )}
      <button className="toast-x" aria-label="Dismiss" onClick={onDone}><Icon name="close" /></button>
      <span className="toast-bar" style={{ animationDuration: `${item.duration}ms` }} />
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);
  const next = useRef(1);
  const toast = useCallback((t: ToastOptions) => {
    const tone = t.tone ?? "info";
    const item: Item = { ...t, tone, id: next.current++, duration: t.duration ?? (tone === "error" ? 6000 : 4000) };
    setItems((cur) => {
      const dup = cur.filter((c) => !(c.text === item.text && c.tone === item.tone)); // the same message replaces itself
      return [...dup, item].slice(-MAX);
    });
  }, []);
  const remove = useCallback((id: number) => setItems((cur) => cur.filter((c) => c.id !== id)), []);
  const value = useMemo(() => toast, [toast]);
  return (
    <Ctx.Provider value={value}>
      {children}
      {createPortal(
        <div className="toasts" aria-live="polite">
          {items.map((it) => <ToastView key={it.id} item={it} onDone={() => remove(it.id)} />)}
        </div>,
        document.body,
      )}
    </Ctx.Provider>
  );
}
