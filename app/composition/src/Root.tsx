import React from "react";
import { Composition } from "remotion";
import { Reel, type ReelProps } from "./Reel";
import { DEFAULT_LOOK, FPS, HEIGHT, WIDTH, reelDurationInFrames, type Project } from "./types";

const empty: Project = {
  version: 2, id: "empty",
  song: { src: "", srcOriginal: "", name: "", duration: 1, bpm: 0, beats: [], onsets: [], energy: [], energyRate: 10 },
  range: { start: 0, end: 1 }, arc: "wave", photoMix: 0, seed: 1, look: DEFAULT_LOOK, layers: [],
};

export const RemotionRoot: React.FC = () => (
  <Composition
    id="Reel"
    component={Reel}
    durationInFrames={FPS}
    fps={FPS}
    width={WIDTH}
    height={HEIGHT}
    defaultProps={{ project: empty, mode: "render" } satisfies ReelProps}
    calculateMetadata={({ props }) => ({ durationInFrames: reelDurationInFrames(props.project) })}
  />
);
