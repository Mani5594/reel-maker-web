import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { MediaItem, Project } from "@reel/composition/src/types";
import { ID_RE, PROJECTS } from "./config";

export const projectDir = (id: string) => {
  if (!ID_RE.test(id)) throw new HttpError(400, "bad project id");
  return path.join(PROJECTS, id);
};

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch {
    return null;
  }
}

export async function writeJson(file: string, data: unknown) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(data));
}

export const projectFile = (id: string) => path.join(projectDir(id), "project.json");
export const mediaFile = (id: string) => path.join(projectDir(id), "media.json");

export async function loadProject(id: string): Promise<Project> {
  const p = await readJson<Project>(projectFile(id));
  if (!p) throw new HttpError(404, "project not found");
  return p;
}

export async function loadMedia(id: string): Promise<MediaItem[]> {
  return (await readJson<MediaItem[]>(mediaFile(id))) ?? [];
}

/** Turn "/files/..." URLs into absolute ones (the export runs in a separate browser). */
export function absolutize(project: Project, origin: string): Project {
  const abs = (u: string) => (u.startsWith("/") ? origin + u : u);
  return {
    ...project,
    song: { ...project.song, src: abs(project.song.src), srcOriginal: abs(project.song.srcOriginal) },
    layers: project.layers.map((l) => ({ ...l, src: abs(l.src), srcOriginal: abs(l.srcOriginal) })),
  };
}
