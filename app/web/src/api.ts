import type { ArcId, Frame, MediaItem, Project, Segment } from "@reel/composition";

async function json<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`);
  return body as T;
}

export interface Loaded { project: Project; media: MediaItem[] }

export async function createProject(file: File, title: string): Promise<Loaded> {
  const body = new FormData();
  body.append("title", title); // fields before the file, so the server sees them
  body.append("file", file);
  return json(await fetch("/api/projects", { method: "POST", body }));
}

export const getProject = async (id: string): Promise<Loaded> => json(await fetch(`/api/projects/${id}`));

export async function saveProject(project: Project): Promise<void> {
  await json(await fetch(`/api/projects/${project.id}`, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(project),
  }));
}

export function uploadMedia(id: string, files: File[], onProgress: (frac: number) => void): Promise<{ added: MediaItem[]; errors: string[] }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/projects/${id}/media`);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      try {
        const body = JSON.parse(xhr.responseText);
        xhr.status < 300 ? resolve(body) : reject(new Error(body.error ?? `HTTP ${xhr.status}`));
      } catch { reject(new Error(`HTTP ${xhr.status}`)); }
    };
    xhr.onerror = () => reject(new Error("upload failed"));
    const fd = new FormData();
    files.forEach((f) => fd.append("files", f));
    xhr.send(fd);
  });
}

export const deleteMedia = async (id: string, mediaId: string) =>
  void (await json(await fetch(`/api/projects/${id}/media/${mediaId}`, { method: "DELETE" })));

export interface PlanBody {
  start: number; end: number; arc: ArcId; seed?: number; photoMix?: number; repeatPhotos?: boolean; orderMode?: "auto" | "manual";
  pins?: { mediaId: string; start: number; end: number; role: "finale" | "opener" }[];
}
export interface PlanResult { project: Project; metrics: Record<string, number | boolean | null>; notice: string | null }

export async function planProject(id: string, body: PlanBody): Promise<PlanResult> {
  return json(await fetch(`/api/projects/${id}/plan`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }));
}

export interface Job { id: string; status: "bundling" | "rendering" | "done" | "error"; progress: number; outputUrl?: string; error?: string }
export const startRender = async (id: string): Promise<Job> => json(await fetch(`/api/projects/${id}/render`, { method: "POST" }));
export const getJob = async (jobId: string): Promise<Job> => json(await fetch(`/api/jobs/${jobId}`));

export interface MediaPatch { segments?: Segment[] | null; frame?: Frame | null }
export const patchMedia = async (id: string, mediaId: string, patch: MediaPatch): Promise<{ media: MediaItem; project: Project }> =>
  json(await fetch(`/api/projects/${id}/media/${mediaId}`, {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch),
  }));

export interface ProjectSummary {
  id: string; title: string; songName: string; arc: ArcId; reelSeconds: number;
  clips: number; media: number; thumb: string | null; updatedAt: number;
}
export const listProjects = async (): Promise<ProjectSummary[]> => (await json<{ projects: ProjectSummary[] }>(await fetch("/api/projects"))).projects;
export const renameProject = async (id: string, title: string): Promise<string> =>
  (await json<{ title: string }>(await fetch(`/api/projects/${id}`, {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title }),
  }))).title;
export const deleteProject = async (id: string) => void (await json(await fetch(`/api/projects/${id}`, { method: "DELETE" })));

export const saveMediaOrder = async (id: string, ids: string[]): Promise<MediaItem[]> =>
  (await json<{ media: MediaItem[] }>(await fetch(`/api/projects/${id}/media-order`, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }),
  }))).media;
