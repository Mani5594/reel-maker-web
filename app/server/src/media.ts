import { execFile } from "node:child_process";
import { mkdir, rename } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { randomBytes } from "node:crypto";
import type { MediaItem } from "@reel/composition/src/types";
import { IMAGE_EXT, VIDEO_EXT } from "./config";
import { projectDir } from "./store";

const run = promisify(execFile);

async function ffprobe(file: string) {
  const { stdout } = await run("ffprobe", [
    "-v", "error", "-select_streams", "v:0",
    "-show_entries", "stream=width,height:stream_side_data=rotation:format=duration",
    "-of", "json", file,
  ]);
  const j = JSON.parse(stdout);
  const s = j.streams?.[0] ?? {};
  const rot = Math.abs(Number(s.side_data_list?.[0]?.rotation ?? 0));
  const swap = rot === 90 || rot === 270;
  return {
    width: Number(swap ? s.height : s.width) || 0,
    height: Number(swap ? s.width : s.height) || 0,
    duration: Number(j.format?.duration) || 0,
  };
}

export const kindOf = (name: string): "video" | "photo" | null => {
  const ext = path.extname(name).toLowerCase();
  return VIDEO_EXT.has(ext) ? "video" : IMAGE_EXT.has(ext) ? "photo" : null;
};

/** Move an uploaded file into the project, make a preview proxy + thumbnail, return its record. */
export async function ingest(projectId: string, tmpPath: string, originalName: string): Promise<MediaItem & { proxyPath: string }> {
  const kind = kindOf(originalName);
  if (!kind) throw new Error(`unsupported file type: ${originalName}`);
  const id = randomBytes(4).toString("hex");
  const dir = path.join(projectDir(projectId), "media", id);
  await mkdir(dir, { recursive: true });
  const ext = path.extname(originalName).toLowerCase();
  const original = path.join(dir, `original${ext}`);
  await rename(tmpPath, original);
  const meta = await ffprobe(original);
  const url = (f: string) => `/files/${projectId}/media/${id}/${f}`;
  const thumb = path.join(dir, "thumb.jpg");

  let proxy: string, full: string;
  if (kind === "video") {
    proxy = path.join(dir, "proxy.mp4");
    await run("ffmpeg", [
      "-v", "error", "-y", "-i", original,
      "-vf", "fps=30,scale=-2:960", "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "26",
      "-pix_fmt", "yuv420p", "-g", "15", "-movflags", "+faststart", proxy,
    ]);
    await run("ffmpeg", ["-v", "error", "-y", "-ss", String(Math.min(0.5, meta.duration / 2)), "-i", proxy, "-frames:v", "1", "-vf", "scale=-2:200", thumb]);
    full = original;
  } else {
    proxy = path.join(dir, "proxy.jpg");
    full = path.join(dir, "full.jpg");
    await run("ffmpeg", ["-v", "error", "-y", "-i", original, "-vf", "scale='min(1080,iw)':-2", "-q:v", "3", proxy]);
    await run("ffmpeg", ["-v", "error", "-y", "-i", original, "-vf", "scale='min(2160,iw)':-2", "-q:v", "2", full]);
    await run("ffmpeg", ["-v", "error", "-y", "-i", proxy, "-vf", "scale=-2:200", "-frames:v", "1", thumb]);
  }
  return {
    id, kind, name: originalName, duration: kind === "video" ? meta.duration : 0,
    width: meta.width, height: meta.height,
    src: url(path.basename(proxy)), srcOriginal: url(path.basename(full)), thumb: url("thumb.jpg"),
    proxyPath: proxy,
  };
}
