import React, { useMemo } from "react";
import { AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, useCurrentFrame } from "remotion";
import { frameStyle } from "./frame";
import { buildHits, layerXf, transitionPad, clamp, type Hit } from "./effects";
import { FPS, reelDurationInFrames, type Layer, type Look, type Project } from "./types";

export type ReelProps = {
  project: Project;
  /** "preview" uses small proxy files; "render" uses the originals */
  mode?: "preview" | "render";
};

const NOISE = (() => {
  if (typeof document === "undefined") return "";
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const d = g.createImageData(128, 128);
  for (let i = 0; i < d.data.length; i += 4) {
    const v = Math.random() * 255;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
    d.data[i + 3] = 255;
  }
  g.putImageData(d, 0, 0);
  return c.toDataURL();
})();

const LayerView: React.FC<{ layer: Layer; next?: Layer; hits: Hit[]; mode: "preview" | "render"; pre: number; post: number }> = ({
  layer, next, hits, mode, pre, post,
}) => {
  const frame = useCurrentFrame();
  const t = frame / FPS - pre;
  const xf = layerXf(layer, { t, absT: layer.start + t, hits, pre, post, next });
  const src = mode === "render" ? layer.srcOriginal : layer.src;
  const media: React.CSSProperties = { width: "100%", height: "100%", objectFit: "cover", ...frameStyle(layer.frame) };
  return (
    <AbsoluteFill
      style={{
        opacity: xf.opacity,
        transform: `translate(${xf.x}px, ${xf.y}px) rotate(${xf.rot}deg) scale(${xf.scale})`,
        filter: xf.blur > 0.1 || xf.bright !== 1 ? `blur(${xf.blur}px) brightness(${xf.bright})` : undefined,
      }}
    >
      {layer.kind === "video" ? (
        <OffthreadVideo
          src={src}
          muted
          trimBefore={Math.max(0, Math.round((layer.in - pre * layer.speed) * FPS))}
          playbackRate={layer.speed}
          style={media}
        />
      ) : (
        <Img src={src} style={media} />
      )}
      {xf.flash > 0.01 && <AbsoluteFill style={{ background: "white", opacity: xf.flash }} />}
    </AbsoluteFill>
  );
};

const Finish: React.FC<{ look: Look }> = ({ look }) => {
  const frame = useCurrentFrame();
  return (
    <>
      {look.vignette > 0 && (
        <AbsoluteFill
          style={{ background: `radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,${look.vignette}) 100%)`, pointerEvents: "none" }}
        />
      )}
      {look.grain > 0 && NOISE && (
        <AbsoluteFill
          style={{
            backgroundImage: `url(${NOISE})`,
            backgroundPosition: `${(frame * 53) % 128}px ${(frame * 97) % 128}px`,
            opacity: look.grain,
            mixBlendMode: "overlay",
            pointerEvents: "none",
          }}
        />
      )}
    </>
  );
};

export const Reel: React.FC<ReelProps> = ({ project, mode = "preview" }) => {
  const { song, range, layers, look } = project;
  const hits = useMemo(() => buildHits(song.onsets, range.start, range.end), [song.onsets, range.start, range.end]);
  const totalFrames = reelDurationInFrames(project);
  const last = layers.reduce<Layer | undefined>((m, l) => (!m || l.start > m.start ? l : m), undefined);
  const fade = Math.min(2, Math.max(0.6, last?.dur ?? 0.6)) * FPS;
  const ordered = [...layers].sort((a, b) => a.start - b.start || a.id - b.id);
  return (
    <AbsoluteFill
      style={{ backgroundColor: "black", overflow: "hidden", filter: look.grade ? "contrast(1.05) saturate(1.12)" : undefined }}
    >
      {ordered.map((layer, i) => {
        const next = ordered[i + 1];
        const { pre, post } = transitionPad(layer, next);
        const from = Math.round((layer.start - pre) * FPS);
        // round the end once (not start and length separately) so neighbouring layers never leave a 1-frame gap
        const dur = Math.max(1, Math.round((layer.start + layer.dur + post) * FPS) - from);
        return (
          <Sequence key={layer.id} from={from} durationInFrames={dur} premountFor={20}>
            <LayerView layer={layer} next={next} hits={hits} mode={mode} pre={pre} post={post} />
          </Sequence>
        );
      })}
      <Finish look={look} />
      <Audio
        src={mode === "render" ? song.srcOriginal : song.src}
        trimBefore={Math.round(range.start * FPS)}
        volume={(f) => clamp(f / 5) * clamp((totalFrames - f) / fade)}
      />
    </AbsoluteFill>
  );
};
