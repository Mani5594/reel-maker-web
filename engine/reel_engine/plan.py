"""Edit planner: song onsets + analysed media -> layers (cuts, moments, motion, effects).

Creative rules:
  * cut on the music's hits (onsets), not on a BPM grid
  * pacing follows an arc (build, wave, bookend), ending on a closing payoff shot
  * each video window is placed so its action peak lands on a music hit
  * calm entry/exit points on long shots; never cut away just before a payoff
  * clip energy matches the pacing and the song's intensity
  * runs of 2-3 moments from the same clip, grouped by scene; calm opener, clear-face finale
  * photos fill part of the slots (photo_mix) and are always animated
  * effects follow the slot: fast cuts get beat bounce/shake, longer shots get in-effects and
    transitions
  * clips may be reused; pins force a chosen moment as opener or finale
"""

import bisect
import math
import random

import numpy as np

FPS = 30
T_STEP = 0.05  # granularity when sliding a window over a clip

# slot length (seconds) as a function of progress u in 0..1
ARCS = {
    "build": lambda u: 2.3 - 1.95 * (u ** 1.3),
    "wave": lambda u: 0.35 + 1.9 * (0.5 + 0.5 * math.cos(2 * math.pi * 1.5 * u)),
    "bookend": lambda u: 0.35 + 1.9 * (math.sin(math.pi * u) ** 1.5),
}


ARC_IDS = ["wave", "build", "bookend", "follow"]


def follow_curve(analysis, start, end):
    """Shot length (s) as a function of absolute time, driven by the song itself.

    Busy and loud passages (many strong hits, high intensity) get short shots; calm passages get long
    ones. Activity is a +/-1 s window mix of intensity (60%) and hit density (40%), stretched between
    the reel's own 10th and 90th percentile. Mirrored for the
    style-card preview in app/composition/src/arcs.ts (followLengths).
    """
    song = Song(analysis, start, end)

    def density(t):
        lo, hi = bisect.bisect_left(song.times, t - 1.0), bisect.bisect_right(song.times, t + 1.0)
        return sum(song.strength[lo:hi]) / 2.0

    def activity(t):
        i = song.intensity(max(0.0, t - 1.0), t + 1.0)
        return 0.6 * i + 0.4 * min(1.0, density(t) / d90)

    grid = np.arange(start, end, 0.25)
    d90 = float(np.percentile([density(t) for t in grid], 90)) if len(grid) else 1.0
    d90 = d90 or 1.0
    acts = [activity(t) for t in grid] or [0.0, 1.0]
    # stretch to this reel's own range, so even an evenly loud song gets real fast/slow contrast
    lo, hi = float(np.percentile(acts, 10)), float(np.percentile(acts, 90))
    hi = max(hi, lo + 0.12)

    def length(t):
        act = min(1.0, max(0.0, (activity(t) - lo) / (hi - lo)))
        return 2.2 - 1.85 * act ** 1.2

    return length


def plan_cuts(onsets, start, end, arc, rng, finale_len=1.8, analysis=None):
    dur = end - start
    follow = follow_curve(analysis, start, end) if arc == "follow" else None
    inside = [(t, s) for t, s in onsets if start < t < end - 0.25]
    top = sorted(s for _, s in inside)[int(0.9 * (len(inside) - 1))] if inside else 1.0
    cuts, t = [start], start
    while True:
        u = (t - start) / dur
        base = follow(t) if follow else ARCS[arc](u)
        target = max(0.28, base * rng.uniform(0.88, 1.12))
        lo, hi = t + 0.6 * target, t + 1.45 * target
        cands = [(ot, os_) for ot, os_ in inside if lo <= ot <= hi]
        if cands:
            nxt = max(cands, key=lambda c: min(1.0, c[1] / top) - 0.8 * abs(c[0] - (t + target)) / target)[0]
        else:
            nxt = t + target
        if nxt >= end - 0.3:
            break
        cuts.append(nxt)
        t = nxt
    cuts.append(end)
    if finale_len and end - start > finale_len + 1.0:
        # closing payoff shot: one long final slot, its start snapped to a hit
        desired = end - finale_len
        keep = [c for c in cuts[:-1] if c <= desired - 0.4]
        near = [(abs(t - desired), t) for t, _ in onsets if abs(t - desired) <= 0.3 and t > keep[-1] + 0.4]
        keep.append(min(near)[1] if near else desired)
        cuts = keep + [end]
    elif len(cuts) > 2 and cuts[-1] - cuts[-2] < 0.7:
        cuts.pop(-2)
    frames = [round((c - start) * FPS) for c in cuts]
    return [f / FPS for f in frames]


class Song:
    """Helpers over the song analysis: onset lookup and normalised intensity."""

    def __init__(self, analysis, start, end):
        on = analysis["onsets"]
        self.times = [t for t, _ in on]
        inr = sorted(s for t, s in on if start <= t <= end) or [1.0]
        top = inr[int(0.9 * (len(inr) - 1))] or 1.0
        self.strength = [min(1.0, s / top) for _, s in on]
        e = [x for x in analysis["energy"] if x > 0.05] or [0.0, 1.0]
        self.energy, self.rate = analysis["energy"], analysis["energyRate"]
        self.p10, self.p90 = float(np.percentile(e, 10)), float(np.percentile(e, 90))

    def intensity(self, a, b):
        i0, i1 = int(a * self.rate), max(int(a * self.rate) + 1, int(b * self.rate))
        seg = self.energy[i0:i1] or [self.p10]
        m = sum(seg) / len(seg)
        return float(min(1.0, max(0.0, (m - self.p10) / ((self.p90 - self.p10) or 1.0))))

    def nearest(self, t):
        j = bisect.bisect_left(self.times, t)
        best = None
        for k in (j - 1, j):
            if 0 <= k < len(self.times):
                d = abs(self.times[k] - t)
                if best is None or d < best[0]:
                    best = (d, self.strength[k])
        return best or (9.0, 0.0)


def target_energy(song, a, d):
    """Desired clip energy: half the song's intensity, half the pacing (short slot = high energy)."""
    pace = 1.0 - min(1.0, max(0.0, (d - 0.35) / 1.85))
    return 0.5 * song.intensity(a, a + d) + 0.5 * pace


def _align(clip, t_in, d, a, song, fast):
    """How well the clip's action peaks land on strong music hits (0..1)."""
    best = 0.0
    for pt, q in clip["peaks"]:
        if t_in <= pt <= t_in + d:
            r = pt - t_in
            dt, st = song.nearest(a + r)
            v = q * st * math.exp(-((dt / 0.07) ** 2))
            if fast and r > 0.4:
                v *= 0.6  # in a fast slot the action should come right after the cut
            best = max(best, v)
    return best


def _payoff(clip, t_in, d):
    """(peak strength inside the window with room to settle after it, strength of a peak right after the window).

    The second value flags a shot that is cut away just before its payoff.
    """
    inside = max((q for pt, q in clip["peaks"] if 0.3 <= (pt - t_in) / d <= 0.85), default=0.0)
    cutoff = max((q for pt, q in clip["peaks"] if t_in + d < pt <= t_in + d + 0.7 and q >= 0.7), default=0.0)
    return inside, cutoff


def _window(clip, t_in, d):
    return [s for s in clip["samples"] if t_in - 0.05 <= s["t"] <= t_in + d + 0.05]


def pick_photo_slots(durs, photo_mix, rng):
    """Choose which slots hold photos: never the first or last, favouring longer slots."""
    n = len(durs)
    cand = list(range(1, n - 1))
    k = min(len(cand), round(photo_mix * n))
    if k <= 0:
        return set()
    weights = {i: (1.0 if durs[i] >= 1.0 else 0.6) * rng.random() + 0.2 for i in cand}
    return set(sorted(cand, key=lambda i: -weights[i])[:k])


def merge_cuts(cuts, n):
    """Merge neighbouring shots (shortest pairs first, keeping the closing shot) until at most n shots remain."""
    cuts = list(cuts)
    while len(cuts) - 1 > max(1, n):
        d = [cuts[i + 1] - cuts[i] for i in range(len(cuts) - 1)]
        last = len(d) - 1
        pairs = [i for i in range(len(d) - 1) if i + 1 != last] or list(range(len(d) - 1))
        i = min(pairs, key=lambda k: d[k] + d[k + 1])
        del cuts[i + 1]
    return cuts


def usable_ranges(c):
    """[(lo, hi), ...]: the parts of the clip the user allows the planner to use."""
    if c["kind"] == "photo" or not c.get("segments"):
        return [(0.0, c["duration"])]
    out = []
    for sg in c["segments"]:
        lo, hi = max(0.0, float(sg["in"])), min(c["duration"], float(sg["out"]))
        if hi - lo >= 0.3:
            out.append((lo, hi))
    return out or [(0.0, c["duration"])]


def manual_sequence(order, n_slots):
    """Which clip index goes in each slot when the user chose the order.

    The first and last items open and close the reel; the ones between repeat in order if there are
    more slots than items. Returns (sequence, number of items that did not fit).
    """
    n = len(order)
    if n == 1:
        return [order[0]] * n_slots, 0
    mid = order[1:-1] or order
    seq = [order[0]]
    seq += [mid[i % len(mid)] for i in range(max(0, n_slots - 2))]
    if n_slots >= 2:
        seq.append(order[-1])
    seq = seq[:n_slots]
    return seq, max(0, len(order[1:-1]) - max(0, n_slots - 2))


def assign_clips(rel_cuts, clips, song, start, rng, pins=None, photo_mix=0.0, repeat_photos=False, order=None):
    pins = pins or {}
    n_slots = len(rel_cuts) - 1
    durs = [rel_cuts[i + 1] - rel_cuts[i] for i in range(n_slots)]
    has_video = any(c["kind"] == "video" for c in clips)
    has_photo = any(c["kind"] == "photo" for c in clips)
    if not has_video:
        photo_slots = set(range(n_slots))
    elif has_photo:
        photo_slots = pick_photo_slots(durs, photo_mix, rng)
        n_photos = sum(1 for c in clips if c["kind"] == "photo")
        if not repeat_photos and len(photo_slots) > n_photos:  # each photo once: keep the longest slots
            photo_slots = set(sorted(photo_slots, key=lambda i: -durs[i])[:n_photos])
    else:
        photo_slots = set()

    forced_seq = manual_sequence(order, n_slots)[0] if order else None
    slots, used, counts = [], {}, {}
    prev_ci, run_len, run_max = None, 0, rng.choice([2, 3])
    prev_in_end = None
    for i in range(n_slots):
        d = durs[i]
        a = start + rel_cuts[i]
        fast = d < 1.0
        key = "fast" if fast else "long"
        target = target_energy(song, a, d)
        first, last = i == 0, i == n_slots - 1
        pin = pins.get("finale") if last else pins.get("opener") if first else None
        want = "photo" if i in photo_slots else "video"
        forced = forced_seq[i] if forced_seq and not pin else None
        cands = []
        for ci, c in enumerate(clips):
            if pin and ci != pin[0]:
                continue
            if forced is not None and ci != forced:
                continue
            if not pin and forced is None and c["kind"] != want:
                continue
            if forced is None and c["kind"] == "photo" and not repeat_photos and counts.get(ci, 0) > 0:
                continue  # each photo is used once unless repeating is allowed
            fits = [(lo, hi) for lo, hi in usable_ranges(c) if hi - lo >= d + 0.1]
            if not fits:
                continue  # (a forced clip that is too short is handled below)
            if c["kind"] == "photo":
                tvals = [0.0]
            elif pin:  # keep the pinned moment's end (the payoff), trimming/extending its start to fit
                lo, hi = min(fits, key=lambda r: 0.0 if r[0] <= pin[2] <= r[1] else min(abs(pin[2] - r[0]), abs(pin[2] - r[1])))
                tvals = [max(lo, min(hi - d - 0.02, pin[2] - d))]
            else:
                tvals = []
                for lo, hi in fits:
                    t = lo + 0.05
                    while t + d <= hi - 0.05:
                        tvals.append(t)
                        t += T_STEP
            for t_in in tvals:
                ws = _window(c, t_in, d)
                if not ws:
                    continue
                quality = sum(s[key] for s in ws) / len(ws)
                act = sum(s["act"] for s in ws) / len(ws)
                faceavg = sum(min(1.0, s["face"] / 0.08) for s in ws) / len(ws)
                is_photo = c["kind"] == "photo"
                mood = 0.5 if is_photo else 1 - abs(act - target)
                align = 0.0 if is_photo else _align(c, t_in, d, a, song, fast)
                pay_in, cutoff = (0.0, 0.0) if is_photo else _payoff(c, t_in, d)
                pen = 0.0
                if not is_photo:
                    pen += (0.9 if not fast else 0.3) * max(0.0, ws[0]["act"] - 0.55)  # entering mid-movement
                    if not fast:
                        pen += 0.4 * max(0.0, ws[-1]["act"] - 0.6)                     # leaving mid-movement
                    pen += (0.25 if fast else 0.5) * cutoff                            # cut away just before the payoff
                if is_photo:
                    sc = 0.6 * quality + 0.4 * faceavg - pen
                elif last:
                    sc = 0.5 * quality + 0.3 * faceavg + 0.1 * align + 0.45 * pay_in - pen
                elif first:
                    sc = 0.5 * quality + 0.25 * (1 - act) + 0.15 * faceavg + 0.1 * align - pen
                else:
                    sc = 0.32 * quality + 0.28 * align + 0.25 * mood + (0 if fast else 0.2) * pay_in - pen
                if ci == prev_ci:
                    if is_photo:
                        sc -= 0.5
                    elif run_len >= run_max:
                        sc -= 0.6
                    else:
                        sc += 0.3
                    if prev_in_end is not None and not is_photo and abs(t_in - prev_in_end) < 0.5:
                        sc -= 0.5  # looks like a glitch, not a new moment
                elif prev_ci is not None and clips[prev_ci].get("cluster") == c.get("cluster"):
                    sc += 0.18
                sc -= (0.15 if is_photo else 0.04) * counts.get(ci, 0)
                if not pin and not is_photo:
                    for (ua, ub) in used.get(ci, []):
                        if t_in < ub and t_in + d > ua:
                            sc -= 0.7
                cands.append((sc, ci, round(t_in, 2), align, mood))
        speed = 1.0
        if not cands:  # e.g. every clip shorter than the slot: fall back to any clip (the user's pick if forced)
            for ci, c in enumerate(clips):
                if forced is not None and ci != forced:
                    continue
                lo, hi = max(usable_ranges(c), key=lambda r: r[1] - r[0]) if c["kind"] == "video" else (0.0, 0.0)
                cands.append((-1.0, ci, 0.0 if c["kind"] == "photo" else lo + 0.05, 0.0, 0.0))
        cands.sort(reverse=True)
        top = cands[:1] if pin else cands[:3]
        sc, ci, t_in, align, mood = rng.choices(top, weights=[max(0.05, c[0] - top[-1][0] + 0.1) for c in top])[0]
        c = clips[ci]
        if c["kind"] == "video":  # a clip shorter than its slot plays slower (down to half speed) instead of running out
            lo, hi = max((r for r in usable_ranges(c) if r[0] - 0.06 <= t_in <= r[1]), key=lambda r: r[1] - r[0], default=(0.0, c["duration"]))
            if hi - t_in < d:
                speed = round(max(0.5, (hi - t_in) / d), 3)
        if ci == prev_ci:
            run_len += 1
        else:
            prev_ci, run_len, run_max = ci, 1, rng.choice([2, 3])
        prev_in_end = t_in + d
        used.setdefault(ci, []).append((t_in, t_in + d))
        counts[ci] = counts.get(ci, 0) + 1
        if c["kind"] == "photo":
            if fast:
                zoom, pan = [1.0, 1.04], [0.0, 0.0]
            else:
                zoom = [1.0, round(rng.uniform(1.08, 1.14), 3)] if rng.random() < 0.6 else [round(rng.uniform(1.08, 1.14), 3), 1.0]
                pan = [round(rng.uniform(-0.03, 0.03), 3), round(rng.uniform(-0.03, 0.03), 3)]
        else:
            pan = [0.0, 0.0]
            zoom = [1.0, round(rng.uniform(1.06, 1.1), 3)] if d >= 1.0 else ([1.0, 1.0] if i % 2 == 0 else [1.12, 1.12])
        note = ("photo" if c["kind"] == "photo" else f"action on hit {align:.0%}") + (" · pinned" if pin else "")
        slots.append({
            "id": i + 1, "kind": c["kind"], "mediaId": c["id"], "name": c["name"],
            "start": round(rel_cuts[i], 3), "dur": round(d, 3), "in": t_in, "speed": speed,
            "zoom": zoom, "pan": pan, "pin": "finale" if pin and last else "opener" if pin else None,
            "note": note,
        })
    return slots


def assign_fx(slots, rng):
    """Give every layer in/out effects, a beat effect and a transition that suit its length."""

    def pick(options):
        r, acc = rng.random() * sum(w for _, w in options), 0.0
        for v, w in options:
            acc += w
            if r <= acc:
                return v
        return options[-1][0]

    n = len(slots)
    for i, s in enumerate(slots):
        d = s["dur"]
        fx = {"in": {"type": "none", "dur": 0.2}, "out": {"type": "none", "dur": 0.2},
              "loop": {"type": "none", "amp": 0.0}, "transition": {"type": "cut", "dur": 0.2}}
        if i == 0:
            fx["in"] = {"type": "fade", "dur": 0.25}
        elif i == n - 1:
            fx["transition"] = {"type": "crossfade", "dur": 0.3}
            fx["out"] = {"type": "fade", "dur": round(min(1.0, d * 0.6), 2)}
        elif d < 0.7:
            kind = pick([("bounce", 0.5), ("shake", 0.22), ("wobble", 0.13), ("flash", 0.15)])
            amp = {"bounce": rng.uniform(0.05, 0.09), "shake": rng.uniform(0.03, 0.05),
                   "wobble": rng.uniform(0.04, 0.07), "flash": rng.uniform(0.08, 0.14)}[kind]
            fx["loop"] = {"type": kind, "amp": round(amp, 3)}
            if rng.random() < 0.1:
                fx["transition"] = {"type": "flash", "dur": 0.14}
        elif d < 1.6:
            fx["in"] = {"type": pick([("none", 0.3), ("zoom", 0.3), ("pop", 0.25), ("slide_up", 0.15)]),
                        "dur": round(rng.uniform(0.18, 0.3), 2)}
            if rng.random() < 0.5:
                fx["loop"] = {"type": "bounce", "amp": round(rng.uniform(0.04, 0.07), 3)}
            if rng.random() < 0.3:
                fx["transition"] = {"type": pick([("whip", 0.4), ("zoom", 0.3), ("flash", 0.3)]),
                                    "dur": round(rng.uniform(0.16, 0.24), 2)}
        else:
            # no "fade" here: on a hard cut it would dip to black (crossfade transitions handle softness)
            fx["in"] = {"type": pick([("zoom", 0.45), ("slide_left", 0.25), ("none", 0.3)]),
                        "dur": round(rng.uniform(0.25, 0.4), 2)}
            if rng.random() < 0.6:
                fx["transition"] = {"type": "crossfade", "dur": round(rng.uniform(0.3, 0.4), 2)}
        if s["kind"] == "photo" and fx["loop"]["type"] == "none" and i not in (0, n - 1):
            fx["loop"] = {"type": "punch", "amp": 0.05}  # a photo needs a kick on arrival
        s["fx"] = fx
    return slots


def make_plan(analysis, clips, start, end, arc, seed, photo_mix=0.0, finale_len=1.8, pins=None, repeat_photos=False, order=None):
    """pins: {"finale"|"opener": (clip_index, src_start, src_end)}; order: clip indices in the user's chosen order"""
    rng = random.Random(seed)
    song = Song(analysis, start, end)
    pins = pins or {}
    if pins.get("finale"):
        finale_len = pins["finale"][2] - pins["finale"][1]
    cuts = plan_cuts(analysis["onsets"], start, end, arc, rng, finale_len, analysis)
    photos = [c for c in clips if c["kind"] == "photo"]
    has_video = any(c["kind"] == "video" for c in clips)
    notice = None
    if not order and not has_video and photos and not repeat_photos and len(cuts) - 1 > len(photos):
        cuts = merge_cuts(cuts, len(photos))
        notice = (f"{len(photos)} photo{'s' if len(photos) != 1 else ''} cover {end - start:.0f} s at about "
                  f"{(end - start) / len(photos):.1f} s each. Tick \"Allow repeating photos\" or add more photos for faster cuts.")
    slots = assign_clips(cuts, clips, song, start, rng, pins, photo_mix, repeat_photos, order)
    assign_fx(slots, rng)
    if order:
        n_slots = len(slots)
        dropped = manual_sequence(order, n_slots)[1]
        if dropped:
            notice = (f"Your order has {len(order)} items but this reel only has {n_slots} cuts, so {dropped} in the middle "
                      f"{'was' if dropped == 1 else 'were'} left out. Choose a faster style, a longer song section or fewer items.")
        elif len(order) < n_slots:
            notice = f"Your {len(order)} items fill {n_slots} cuts, so the middle ones repeat in your order."
    elif has_video and photos and not repeat_photos:
        wanted = min(max(0, len(slots) - 2), round(photo_mix * len(slots)))
        if wanted > len(photos):
            notice = (f"Only {len(photos)} photo{'s' if len(photos) != 1 else ''}, so the reel shows {len(photos)} photo moment"
                      f"{'s' if len(photos) != 1 else ''} instead of {wanted}. Tick \"Allow repeating photos\" to use more.")
    result = {"arc": arc, "seed": seed, "range": {"start": start, "end": end}, "layers": slots}
    if notice:
        result["notice"] = notice
    return result
