import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Project } from "@reel/composition/src/types";
import { ENTRY, ORIGIN, ROOT } from "./config";
import { absolutize, projectDir } from "./store";

export interface Job {
  id: string;
  projectId: string;
  status: "bundling" | "rendering" | "done" | "error";
  progress: number; // 0..1
  outputUrl?: string;
  error?: string;
}

export const jobs = new Map<string, Job>();
let bundlePromise: Promise<string> | null = null;

const getBundle = () =>
  (bundlePromise ??= bundle({
    entryPoint: ENTRY,
    outDir: path.join(ROOT, ".cache", "remotion-bundle"),
  }).catch((e) => {
    bundlePromise = null;
    throw e;
  }));

export function startRender(projectId: string, project: Project): Job {
  const job: Job = { id: randomUUID(), projectId, status: "bundling", progress: 0 };
  jobs.set(job.id, job);
  void (async () => {
    try {
      const serveUrl = await getBundle();
      job.status = "rendering";
      const inputProps = { project: absolutize(project, ORIGIN), mode: "render" as const };
      const composition = await selectComposition({ serveUrl, id: "Reel", inputProps });
      const name = `reel_${project.arc}_${new Date().toISOString().replace(/[:.]/g, "-")}.mp4`;
      const dir = path.join(projectDir(projectId), "exports");
      await mkdir(dir, { recursive: true });
      await renderMedia({
        composition, serveUrl, inputProps, codec: "h264", crf: 20,
        outputLocation: path.join(dir, name),
        onProgress: ({ progress }) => { job.progress = progress; },
      });
      job.outputUrl = `/files/${projectId}/exports/${name}`;
      job.progress = 1;
      job.status = "done";
    } catch (e) {
      job.status = "error";
      job.error = String((e as Error).message ?? e).slice(0, 800);
      console.error(e);
    }
  })();
  return job;
}
