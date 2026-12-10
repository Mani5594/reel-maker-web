import type { CSSProperties } from "react";
import type { Frame, MediaItem } from "./types";

export const DEFAULT_FRAME: Frame = { zoom: 1, x: 0, y: 0 };
export const MAX_FRAME_ZOOM = 3;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function normalizeFrame(f: Partial<Frame> | undefined | null): Frame {
  return {
    zoom: clamp(Number(f?.zoom ?? 1) || 1, 1, MAX_FRAME_ZOOM),
    x: clamp(Number(f?.x ?? 0) || 0, -1, 1),
    y: clamp(Number(f?.y ?? 0) || 0, -1, 1),
  };
}

export const isDefaultFrame = (f: Frame | undefined | null) => !f || (f.zoom === 1 && f.x === 0 && f.y === 0);

/**
 * CSS for the media element (which must also have objectFit: "cover"). x/y slide the crop across the
 * source (object-position) and zoom scales around that same point, so the focus stays in view.
 * Shared by the editor preview, the media-screen framer and the export.
 */
export function frameStyle(f: Frame | undefined | null): CSSProperties {
  if (isDefaultFrame(f)) return {};
  const n = normalizeFrame(f);
  const pos = `${(50 + n.x * 50).toFixed(2)}% ${(50 + n.y * 50).toFixed(2)}%`;
  return { objectPosition: pos, transformOrigin: pos, transform: n.zoom !== 1 ? `scale(${n.zoom})` : undefined };
}

/**
 * Framing for a layer that plays source seconds [srcIn, srcOut] of `media`: the framing of the segment
 * containing it, else the media's default framing.
 */
export function frameFor(media: Pick<MediaItem, "segments" | "frame">, srcIn: number, srcOut: number): Frame | undefined {
  const eps = 0.05;
  const seg = media.segments?.find((s) => srcIn >= s.in - eps && srcOut <= s.out + eps);
  const f = seg?.frame ?? media.frame;
  return isDefaultFrame(f) ? undefined : f;
}
