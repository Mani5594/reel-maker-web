import express from "express";
import multer from "multer";
import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { frameFor } from "@reel/composition/src/frame";
import { DEFAULT_LOOK, type BeatAnalysis, type Frame, type Layer, type Segment, type MediaItem, type Project } from "@reel/composition/src/types";
import { AUDIO_EXT, ID_RE, MEDIA_ID_RE, PORT, PROJECTS } from "./config";
import { analyzeSong, engine } from "./engine";
import { ingest } from "./media";
import { jobs, startRender } from "./render";
import { HttpError, loadMedia, loadProject, mediaFile, projectDir, projectFile, readJson, writeJson } from "./store";

const app = express();
app.use(express.json({ limit: "10mb" }));

const songUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 100 * 1024 * 1024 } });
const mediaUpload = multer({
  storage: multer.diskStorage({
    destination: async (_req, _file, cb) => {
      const dir = path.join(PROJECTS, ".tmp");
      await mkdir(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (_req, _file, cb) => cb(null, randomUUID()),
  }),
  limits: { fileSize: 2 * 1024 * 1024 * 1024, files: 60 },
});

// Project files (song, proxies, thumbnails, exports). Read-only; CORS for the export browser.
app.use("/files", (_req, res, next) => { res.setHeader("Access-Control-Allow-Origin", "*"); next(); });
app.use("/files", express.static(PROJECTS, { fallthrough: false, index: false, dotfiles: "deny" }));

const P = (v: string | string[]) => (Array.isArray(v) ? v[0] : v);

const wrap = (fn: express.RequestHandler): express.RequestHandler => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

// --- create a project from a song --------------------------------------------------------
app.post("/api/projects", songUpload.single("file"), wrap(async (req, res) => {
  const file = req.file;
  if (!file) throw new HttpError(400, "missing file field 'file'");
  const ext = path.extname(file.originalname).toLowerCase();
  if (!AUDIO_EXT.has(ext)) throw new HttpError(400, `unsupported audio type ${ext}`);
  const title = cleanTitle(req.body?.title) || path.basename(file.originalname, ext);
  const id = randomUUID();
  const dir = projectDir(id);
  await mkdir(path.join(dir, "song"), { recursive: true });
  const audioPath = path.join(dir, "song", `audio${ext}`);
  await writeFile(audioPath, file.buffer);
  const a = await analyzeSong<BeatAnalysis>(audioPath);
  const url = `/files/${id}/song/audio${ext}`;
  const start = a.beats[0] ?? 0;
  const project: Project = {
    version: 2, id, title,
    song: { src: url, srcOriginal: url, name: file.originalname, ...a },
    range: { start, end: Math.min(a.duration, start + 20) },
    arc: "wave", photoMix: 0.2, seed: 1, look: DEFAULT_LOOK, layers: [],
  };
  await writeJson(path.join(dir, "project.json"), project);
  res.json({ project, media: [] });
}));

// --- list / rename / delete projects -----------------------------------------------------
const cleanTitle = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, 80) : "");
const mtime = async (f: string) => (await stat(f).catch(() => null))?.mtimeMs ?? 0;

app.get("/api/projects", wrap(async (_req, res) => {
  const ids = (await readdir(PROJECTS).catch(() => [])).filter((d) => ID_RE.test(d));
  const rows = await Promise.all(ids.map(async (id) => {
    const p = await readJson<Project>(projectFile(id));
    if (!p) return null;
    const media = await loadMedia(id);
    const thumb = media.find((m) => m.thumb)?.thumb;
    return {
      id, title: p.title || p.song.name.replace(/\.[^.]+$/, ""), songName: p.song.name,
      arc: p.arc, reelSeconds: +(p.range.end - p.range.start).toFixed(1),
      clips: p.layers.length, media: media.length, thumb: thumb ?? null,
      updatedAt: Math.max(await mtime(projectFile(id)), await mtime(mediaFile(id))),
    };
  }));
  res.json({ projects: rows.filter(Boolean).sort((a, b) => b!.updatedAt - a!.updatedAt) });
}));

app.patch("/api/projects/:id", wrap(async (req, res) => {
  const id = P(req.params.id);
  const title = cleanTitle(req.body?.title);
  if (!title) throw new HttpError(400, "a project needs a name");
  const project = await loadProject(id);
  await writeJson(projectFile(id), { ...project, title });
  res.json({ ok: true, title });
}));

app.delete("/api/projects/:id", wrap(async (req, res) => {
  const dir = projectDir(P(req.params.id));
  await loadProject(P(req.params.id)); // 404 if missing
  await rm(dir, { recursive: true, force: true });
  res.json({ ok: true });
}));

app.get("/api/projects/:id", wrap(async (req, res) => {
  res.json({ project: await loadProject(P(req.params.id)), media: await loadMedia(P(req.params.id)) });
}));

app.put("/api/projects/:id", wrap(async (req, res) => {
  const body = req.body as Project;
  if (body?.version !== 2 || body.id !== P(req.params.id) || !Array.isArray(body.layers)) throw new HttpError(400, "invalid project");
  await writeJson(projectFile(P(req.params.id)), body);
  res.json({ ok: true });
}));

// --- media -------------------------------------------------------------------------------
app.post("/api/projects/:id/media", mediaUpload.array("files", 60), wrap(async (req, res) => {
  const id = P(req.params.id);
  await loadProject(id);
  const files = (req.files ?? []) as Express.Multer.File[];
  const existing = await loadMedia(id);
  const added: MediaItem[] = [];
  const errors: string[] = [];
  for (const f of files) {
    try {
      const { proxyPath: _p, ...item } = await ingest(id, f.path, f.originalname);
      added.push(item);
    } catch (e) {
      errors.push(`${f.originalname}: ${(e as Error).message}`);
      await rm(f.path, { force: true });
    }
  }
  await writeJson(mediaFile(id), [...existing, ...added]);
  res.json({ added, errors });
}));

const num = (v: unknown, lo: number, hi: number, what: string) => {
  if (typeof v !== "number" || !Number.isFinite(v) || v < lo || v > hi) throw new HttpError(400, `bad ${what}`);
  return v;
};

const checkFrame = (f: Frame) => {
  const n = { zoom: num(f.zoom, 1, 3, "zoom"), x: num(f.x, -1, 1, "x"), y: num(f.y, -1, 1, "y") };
  return n.zoom === 1 && n.x === 0 && n.y === 0 ? undefined : n;
};

// parts ("segments") and framing for one media item; framing is also applied to layers already using it
app.patch("/api/projects/:id/media/:mediaId", wrap(async (req, res) => {
  const id = P(req.params.id);
  const mediaId = P(req.params.mediaId);
  if (!MEDIA_ID_RE.test(mediaId)) throw new HttpError(400, "bad media id");
  const media = await loadMedia(id);
  const m = media.find((x) => x.id === mediaId);
  if (!m) throw new HttpError(404, "no such media");
  const body = (req.body ?? {}) as { segments?: Segment[] | null; frame?: Frame | null };
  const next: MediaItem & { use?: unknown } = { ...m };
  delete next.use; // legacy single range
  if ("segments" in body) {
    if (!body.segments || m.kind !== "video") delete next.segments;
    else {
      if (!Array.isArray(body.segments) || body.segments.length === 0 || body.segments.length > 12) throw new HttpError(400, "1 to 12 parts");
      let prevEnd = 0;
      next.segments = body.segments.map((sg) => {
        const a = num(sg.in, 0, m.duration, "start");
        const b = Math.min(num(sg.out, 0, m.duration + 0.01, "end"), m.duration);
        if (b - a < 0.3) throw new HttpError(400, "each part needs at least 0.3 s");
        if (a < prevEnd - 1e-6) throw new HttpError(400, "parts must not overlap");
        prevEnd = b;
        const f = sg.frame ? checkFrame(sg.frame) : undefined;
        return f ? { in: a, out: b, frame: f } : { in: a, out: b };
      });
    }
  }
  if ("frame" in body) {
    const f = body.frame ? checkFrame(body.frame) : undefined;
    if (f) next.frame = f;
    else delete next.frame;
  }
  await writeJson(mediaFile(id), media.map((x) => (x.id === mediaId ? next : x)));
  const project = await loadProject(id);
  const layers = project.layers.map((l) => {
    if (l.mediaId !== mediaId) return l;
    const { frame: _old, ...rest } = l;
    const f = frameFor(next, l.in, l.in + l.dur * l.speed);
    return f ? { ...rest, frame: f } : rest;
  });
  const updated: Project = { ...project, layers };
  await writeJson(projectFile(id), updated);
  res.json({ media: next, project: updated });
}));

// the order of the media screen (also the order used when the user picks "My order")
app.put("/api/projects/:id/media-order", wrap(async (req, res) => {
  const id = P(req.params.id);
  const ids = req.body?.ids;
  if (!Array.isArray(ids) || !ids.every((x) => typeof x === "string")) throw new HttpError(400, "ids must be a list of media ids");
  const media = await loadMedia(id);
  const byId = new Map(media.map((m) => [m.id, m]));
  const seen = new Set<string>();
  const ordered: MediaItem[] = [];
  for (const x of ids as string[]) if (byId.has(x) && !seen.has(x)) { seen.add(x); ordered.push(byId.get(x)!); }
  for (const m of media) if (!seen.has(m.id)) ordered.push(m); // anything not listed keeps its place at the end
  await writeJson(mediaFile(id), ordered);
  res.json({ media: ordered });
}));

app.delete("/api/projects/:id/media/:mediaId", wrap(async (req, res) => {
  const id = P(req.params.id);
  const mediaId = P(req.params.mediaId);
  if (!MEDIA_ID_RE.test(mediaId)) throw new HttpError(400, "bad media id");
  const media = await loadMedia(id);
  await writeJson(mediaFile(id), media.filter((m) => m.id !== mediaId));
  await rm(path.join(projectDir(id), "media", mediaId), { recursive: true, force: true });
  res.json({ ok: true });
}));

// --- plan --------------------------------------------------------------------------------
interface PlanBody {
  start: number; end: number; arc: Project["arc"]; seed?: number; photoMix?: number; repeatPhotos?: boolean; orderMode?: "auto" | "manual"; finale?: number;
  pins?: { mediaId: string; start: number; end: number; role: "finale" | "opener" }[];
}

app.post("/api/projects/:id/plan", wrap(async (req, res) => {
  const id = P(req.params.id);
  const body = req.body as PlanBody;
  const project = await loadProject(id);
  const media = await loadMedia(id);
  if (media.length === 0) throw new HttpError(400, "add some videos or photos first");
  if (!["follow", "wave", "build", "bookend"].includes(body.arc)) throw new HttpError(400, "bad arc");
  if (!(body.end > body.start)) throw new HttpError(400, "bad range");

  const dir = projectDir(id);
  const items = media.map((m) => ({
    id: m.id, kind: m.kind,
    path: path.join(dir, "media", m.id, m.kind === "video" ? "proxy.mp4" : "proxy.jpg"),
  }));
  const analysed = await engine<{ clips: { id: string }[] }>("analyze-media", { items, cache: path.join(dir, "cache", "clips.json") });
  const segById = new Map(media.map((m) => [m.id, m.segments]));
  const clips = analysed.clips.map((c) => ({ ...c, segments: segById.get(c.id) })); // the user's allowed parts per clip
  const plan = await engine<{ layers: Omit<Layer, "src" | "srcOriginal">[]; metrics: unknown; notice?: string }>("plan", {
    song: project.song, clips, start: body.start, end: body.end, arc: body.arc,
    seed: body.seed ?? 1, photoMix: body.photoMix ?? 0, repeatPhotos: !!body.repeatPhotos,
    order: body.orderMode === "manual" ? media.map((m) => m.id) : [], finale: body.finale ?? 1.8, pins: body.pins ?? [],
  });
  const byId = new Map(media.map((m) => [m.id, m]));
  const layers: Layer[] = plan.layers.map((l) => {
    const m = byId.get(l.mediaId)!;
    const frame = frameFor(m, l.in, l.in + l.dur * l.speed);
    return { ...l, name: m.name, src: m.src, srcOriginal: m.srcOriginal, ...(frame ? { frame } : {}) };
  });
  const next: Project = {
    ...project, range: { start: body.start, end: body.end }, arc: body.arc,
    seed: body.seed ?? 1, photoMix: body.photoMix ?? 0, repeatPhotos: !!body.repeatPhotos, orderMode: body.orderMode === "manual" ? "manual" : "auto", layers,
  };
  await writeJson(projectFile(id), next);
  res.json({ project: next, metrics: plan.metrics, notice: plan.notice ?? null });
}));

// --- export ------------------------------------------------------------------------------
app.post("/api/projects/:id/render", wrap(async (req, res) => {
  const project = await loadProject(P(req.params.id));
  if (project.layers.length === 0) throw new HttpError(400, "nothing to render yet");
  res.json(startRender(P(req.params.id), project));
}));

app.get("/api/jobs/:jobId", (req, res) => {
  const job = jobs.get(P(req.params.jobId));
  job ? res.json(job) : res.status(404).json({ error: "not found" });
});

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const status = err instanceof HttpError ? err.status : 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: err instanceof Error ? err.message.slice(0, 600) : "server error" });
});

app.listen(PORT, "127.0.0.1", () => console.log(`reel server on http://127.0.0.1:${PORT}`));
