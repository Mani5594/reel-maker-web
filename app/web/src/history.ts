import { useCallback, useRef, useState } from "react";

/** State with undo/redo. `live` updates (during drags) skip history; `commit` records the pre-drag state. */
export function useHistory<T>(initial: T) {
  const [present, setPresent] = useState(initial);
  const ref = useRef(initial);
  const past = useRef<T[]>([]);
  const future = useRef<T[]>([]);
  const last = useRef<{ key: string; t: number } | null>(null);
  const [, bump] = useState(0);

  const apply = (v: T) => { ref.current = v; setPresent(v); bump((n) => n + 1); };

  /** Record an edit. Edits with the same `key` within 800ms merge into one undo step. */
  const set = useCallback((next: T | ((p: T) => T), key?: string) => {
    const prev = ref.current;
    const v = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
    const now = Date.now();
    const merge = !!key && last.current?.key === key && now - last.current.t < 800;
    if (!merge) { past.current.push(prev); if (past.current.length > 100) past.current.shift(); }
    last.current = key ? { key, t: now } : null;
    future.current = [];
    apply(v);
  }, []);

  const live = useCallback((v: T) => apply(v), []);
  const commit = useCallback((base: T) => {
    if (base === ref.current) return;
    past.current.push(base);
    future.current = [];
    last.current = null;
    bump((n) => n + 1);
  }, []);

  const undo = useCallback(() => {
    const p = past.current.pop();
    if (p === undefined) return;
    future.current.push(ref.current);
    last.current = null;
    apply(p);
  }, []);
  const redo = useCallback(() => {
    const f = future.current.pop();
    if (f === undefined) return;
    past.current.push(ref.current);
    last.current = null;
    apply(f);
  }, []);
  const reset = useCallback((v: T) => { past.current = []; future.current = []; last.current = null; apply(v); }, []);

  return { present, set, live, commit, undo, redo, reset, canUndo: past.current.length > 0, canRedo: future.current.length > 0 };
}
