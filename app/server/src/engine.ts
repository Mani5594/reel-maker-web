import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import { ENGINE, PROJECTS } from "./config";

const run = promisify(execFile);

/** Run a Python engine command: request JSON in, result JSON out. */
export async function engine<T>(cmd: "analyze-media" | "plan", request: unknown): Promise<T> {
  const tmp = path.join(PROJECTS, ".tmp");
  await mkdir(tmp, { recursive: true });
  const file = path.join(tmp, `${randomUUID()}.json`);
  await writeFile(file, JSON.stringify(request));
  const { stdout } = await run("uv", ["run", "python", "-m", "reel_engine.cli", cmd, file], {
    cwd: ENGINE,
    maxBuffer: 256 * 1024 * 1024,
  });
  return JSON.parse(stdout) as T;
}

export async function analyzeSong<T>(audioPath: string): Promise<T> {
  const { stdout } = await run("uv", ["run", "python", "-m", "reel_engine", audioPath], {
    cwd: ENGINE,
    maxBuffer: 64 * 1024 * 1024,
  });
  return JSON.parse(stdout) as T;
}
