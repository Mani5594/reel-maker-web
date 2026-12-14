"""Objective checks on a plan (what can be measured without watching the video)."""

import numpy as np

from .plan import Song, target_energy


def evaluate(plan, clips, analysis):
    start, end = plan["range"]["start"], plan["range"]["end"]
    song = Song(analysis, start, end)
    by_id = {c["id"]: c for c in clips}
    layers = plan["layers"]
    videos = [s for s in layers if s["kind"] == "video"]
    aligned, acts, targets, mid_in, mid_out = 0, [], [], 0, 0
    for s in videos:
        c = by_id[s["mediaId"]]
        a, d, t_in = start + s["start"], s["dur"], s["in"]
        for pt, q in c["peaks"]:
            if t_in <= pt <= t_in + d and q >= 0.45:
                dt, st = song.nearest(a + pt - t_in)
                if dt <= 0.07 and st >= 0.5:
                    aligned += 1
                    break
        ws = [x for x in c["samples"] if t_in - 0.05 <= x["t"] <= t_in + d + 0.05]
        if ws:
            acts.append(sum(x["act"] for x in ws) / len(ws))
            targets.append(target_energy(song, a, d))
            mid_in += ws[0]["act"] > 0.6 and d >= 1.0
            mid_out += ws[-1]["act"] > 0.6 and d >= 1.0
    corr = None  # undefined without videos, or when activity/target are constant (e.g. photos only)
    if len(acts) > 2 and np.std(acts) > 1e-9 and np.std(targets) > 1e-9:
        c = float(np.corrcoef(acts, targets)[0, 1])
        corr = round(c, 2) if np.isfinite(c) else None
    ids = [s["mediaId"] for s in layers]
    clusters = [by_id[i].get("cluster") for i in ids]
    contiguous = all(abs(b["start"] - (a["start"] + a["dur"])) < 0.02 for a, b in zip(layers, layers[1:]))
    return {
        "layers": len(layers),
        "photos": len(layers) - len(videos),
        "peak_on_hit_%": round(100 * aligned / max(1, len(videos)), 0),
        "mood_corr": corr,
        "enter_mid_move(long)": int(mid_in), "leave_mid_move(long)": int(mid_out),
        "clip_switches": sum(1 for x, y in zip(ids, ids[1:]) if x != y),
        "scene_switches": sum(1 for x, y in zip(clusters, clusters[1:]) if x != y),
        "distinct_media": len(set(ids)),
        "contiguous": contiguous,
        "total_s": round(sum(s["dur"] for s in layers), 2),
    }
