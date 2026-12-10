import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
export const PROJECTS = path.join(ROOT, "projects");
export const ENGINE = path.join(ROOT, "engine");
export const PORT = Number(process.env.PORT ?? 4000);
export const ORIGIN = `http://127.0.0.1:${PORT}`;
export const ENTRY = path.join(ROOT, "app/composition/src/entry.ts");

export const AUDIO_EXT = new Set([".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg"]);
export const VIDEO_EXT = new Set([".mp4", ".mov", ".m4v", ".mkv", ".webm"]);
export const IMAGE_EXT = new Set([".jpg", ".jpeg", ".png", ".webp", ".heic"]);

export const ID_RE = /^[0-9a-f-]{36}$/;
export const MEDIA_ID_RE = /^[0-9a-f]{8}$/;
