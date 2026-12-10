"""Clip analysis: sample each video and score moments (motion, sharpness, face presence).

Runs locally with OpenCV; no frames leave the machine.
"""

import json
import subprocess
from pathlib import Path

import cv2
import numpy as np

STEP = 0.1  # seconds between samples
CACHE_VERSION = 3
VIDEO_EXT = {".mp4", ".mov", ".m4v", ".mkv", ".webm"}
IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp"}
_CASCADE = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")


def _duration(path: Path) -> float:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
        capture_output=True, text=True, check=True,
    ).stdout.strip()
    return float(out)


def analyze_clip(path: Path) -> dict:
    dur = _duration(path)
    cap = cv2.VideoCapture(str(path))
    samples, sig, prev, next_t = [], [], None, 0.0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        t = cap.get(cv2.CAP_PROP_POS_MSEC) / 1000.0
        if t < next_t:
            continue
        next_t = t + STEP
        h, w = frame.shape[:2]
        small = cv2.resize(frame, (320, int(320 * h / w)))
        gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
        motion = float(np.abs(gray.astype(np.int16) - prev.astype(np.int16)).mean()) if prev is not None else 0.0
        prev = gray
        sharp = float(cv2.Laplacian(gray, cv2.CV_64F).var())
        faces = _CASCADE.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=5, minSize=(36, 36))
        face = max((fw * fh for (_, _, fw, fh) in faces), default=0) / float(gray.shape[0] * gray.shape[1])
        sig.append(cv2.resize(small, (4, 4), interpolation=cv2.INTER_AREA).astype(np.float32).ravel())
        samples.append({
            "t": round(t, 2), "motion": round(motion, 3), "sharp": round(sharp, 2),
            "face": round(float(face), 4), "bright": round(float(gray.mean()), 1),
        })
    cap.release()
    sig_mean = np.mean(sig, axis=0).tolist() if sig else []
    return {"path": str(path), "name": path.name, "duration": round(dur, 3), "samples": samples,
            "sig": [round(v, 1) for v in sig_mean], "v": CACHE_VERSION}


def analyze_photo(path: Path) -> dict:
    img = cv2.imread(str(path))  # honours EXIF orientation
    if img is None:
        raise ValueError(f"cannot read image {path}")
    h, w = img.shape[:2]
    small = cv2.resize(img, (320, int(320 * h / w)))
    gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
    faces = _CASCADE.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=5, minSize=(36, 36))
    face = max((fw * fh for (_, _, fw, fh) in faces), default=0) / float(gray.shape[0] * gray.shape[1])
    sample = {"t": 0.0, "motion": 0.0, "sharp": round(float(cv2.Laplacian(gray, cv2.CV_64F).var()), 2),
              "face": round(float(face), 4), "bright": round(float(gray.mean()), 1)}
    sig = cv2.resize(small, (4, 4), interpolation=cv2.INTER_AREA).astype(np.float32).ravel()
    return {"path": str(path), "name": path.name, "kind": "photo", "duration": 3600.0, "samples": [sample],
            "sig": [round(float(v), 1) for v in sig], "v": CACHE_VERSION}


def analyze_items(items: list[dict], cache: Path | None = None) -> list[dict]:
    """items: [{"id", "kind": "video"|"photo", "path"}] -> analysed clip dicts (same order)."""
    cached = {}
    if cache and cache.exists():
        cached = {c["path"]: c for c in json.loads(cache.read_text())}
    out = []
    for it in items:
        f = Path(it["path"])
        c = cached.get(str(f))
        if not (c and c.get("mtime") == f.stat().st_mtime and c.get("v") == CACHE_VERSION and c.get("kind") == it["kind"]):
            c = analyze_photo(f) if it["kind"] == "photo" else analyze_clip(f)
            c["kind"] = it["kind"]
            c["mtime"] = f.stat().st_mtime
        c = dict(c)
        c["id"] = it["id"]
        out.append(c)
    if cache:
        cache.parent.mkdir(parents=True, exist_ok=True)
        cache.write_text(json.dumps([{k: v for k, v in c.items() if k != "id"} for c in out]))
    _score(out)
    return out


def analyze_folder(folder: Path, cache: Path | None = None) -> list[dict]:
    files = sorted(p for p in folder.iterdir() if p.suffix.lower() in VIDEO_EXT)
    cached = {}
    if cache and cache.exists():
        cached = {c["path"]: c for c in json.loads(cache.read_text())}
    clips = []
    for f in files:
        key = str(f)
        c = cached.get(key)
        if c and c.get("mtime") == f.stat().st_mtime and c.get("v") == CACHE_VERSION:
            clips.append(c)
            continue
        c = analyze_clip(f)
        c["mtime"] = f.stat().st_mtime
        clips.append(c)
    if cache:
        cache.parent.mkdir(parents=True, exist_ok=True)
        cache.write_text(json.dumps(clips))
    _score(clips)
    return clips


def _score(clips: list[dict]) -> None:
    """Add normalised per-sample scores for 'long take' and 'fast cut' use."""
    allv = [s for c in clips if c.get("kind", "video") == "video" for s in c["samples"]]
    allv = allv or [s for c in clips for s in c["samples"]]
    if not allv:
        return
    p = lambda k, q: float(np.percentile([s[k] for s in allv], q)) or 1.0
    m90, s90 = p("motion", 90), p("sharp", 90)
    for s in [s for c in clips for s in c["samples"]]:
        face = min(1.0, s["face"] / 0.06)
        motion = min(1.0, s["motion"] / m90)
        sharp = min(1.0, s["sharp"] / s90)
        dark = 0.0 if s["bright"] > 45 else -0.4
        s["long"] = round(0.5 * face + 0.35 * sharp + 0.15 * (1 - abs(motion - 0.4)) + dark, 3)
        s["fast"] = round(0.3 * face + 0.5 * motion + 0.2 * sharp + dark, 3)
        s["motion_n"] = motion
    for c in clips:
        ss = c["samples"]
        raw = [s["motion_n"] for s in ss]
        # smoothed activity 0..1, and its peaks = the "moments" that should land on a hit
        act = [float(np.mean(raw[max(0, i - 1): i + 2])) for i in range(len(raw))]
        for s, a in zip(ss, act):
            s["act"] = round(a, 3)
        peaks = []
        for i, a in enumerate(act):
            lo, hi = max(0, i - 3), min(len(act), i + 4)
            if a >= 0.5 and a >= max(act[lo:hi]) and i > 0:
                near_face = max(x["face"] for x in ss[max(0, i - 3): i + 4])
                q = a * (0.6 + 0.4 * min(1.0, near_face / 0.04))
                peaks.append([ss[i]["t"], round(q, 3)])
        kept: list[list[float]] = []
        for pk in sorted(peaks, key=lambda x: -x[1]):  # strongest first, >=0.3s apart
            if all(abs(pk[0] - k[0]) >= 0.3 for k in kept):
                kept.append(pk)
        c["peaks"] = sorted(kept)
    _cluster(clips)


def _cluster(clips: list[dict], threshold: float = 0.30) -> None:
    """Group clips shot in the same place by background colour signature (greedy, cosine)."""
    sigs = np.array([c["sig"] for c in clips if c.get("sig")], dtype=np.float64)
    if len(sigs) == 0:
        return
    sigs = sigs - sigs.mean(axis=0)
    norms = np.linalg.norm(sigs, axis=1, keepdims=True)
    sigs = sigs / np.maximum(norms, 1e-9)
    labels: list[int] = []
    for i in range(len(sigs)):
        best, bl = 1.0, None
        for j in range(i):
            d = 1 - float(sigs[i] @ sigs[j])
            if d < best:
                best, bl = d, labels[j]
        labels.append(bl if bl is not None and best < threshold else (max(labels) + 1 if labels else 0))
    for c, l in zip([c for c in clips if c.get("sig")], labels):
        c["cluster"] = l
