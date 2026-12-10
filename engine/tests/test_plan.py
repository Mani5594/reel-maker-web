import random

import pytest

from reel_engine.plan import ARC_IDS, ARCS, make_plan

FX_IN = {"none", "fade", "zoom", "pop", "slide_up", "slide_left", "whip", "glitch"}
FX_LOOP = {"none", "bounce", "shake", "punch", "flash", "wobble"}
FX_TR = {"cut", "crossfade", "whip", "zoom", "flash", "glitch"}


def make_song(duration=60.0, seed=0):
    r = random.Random(seed)
    onsets = [[round(i * 0.25 + r.uniform(-0.02, 0.02), 3), round(r.uniform(0.3, 1.2), 3)] for i in range(int(duration / 0.25))]
    return {"duration": duration, "bpm": 100, "beats": [i * 0.6 for i in range(int(duration / 0.6))],
            "onsets": onsets, "energy": [0.5 + 0.3 * ((i // 100) % 2) for i in range(int(duration * 10))], "energyRate": 10}


def make_clip(cid, kind="video", dur=10.0, cluster=0):
    if kind == "photo":
        samples = [{"t": 0.0, "motion": 0, "sharp": 100, "face": 0.05, "bright": 90, "long": 0.5, "fast": 0.3, "act": 0.0}]
        return {"id": cid, "kind": "photo", "name": cid, "duration": 3600.0, "samples": samples, "peaks": [], "cluster": cluster}
    samples = [{"t": round(i * 0.1, 2), "motion": 5, "sharp": 100, "face": 0.04, "bright": 90,
                "long": 0.6, "fast": 0.6, "act": 0.3 + 0.5 * ((i % 20) > 15)} for i in range(int(dur * 10))]
    peaks = [[round(i * 0.1, 2), 0.8] for i in range(16, int(dur * 10), 20)]
    return {"id": cid, "kind": "video", "name": cid, "duration": dur, "samples": samples, "peaks": peaks, "cluster": cluster}


VIDEOS = [make_clip(f"v{i}", cluster=i // 2) for i in range(6)]
PHOTOS = [make_clip(f"p{i}", "photo", cluster=i) for i in range(4)]
SONG = make_song()


@pytest.mark.parametrize("arc", ARC_IDS)
def test_layers_are_contiguous_and_cover_the_range(arc):
    p = make_plan(SONG, VIDEOS, 10.0, 30.0, arc, seed=3)
    L = p["layers"]
    assert L[0]["start"] == 0
    for a, b in zip(L, L[1:]):
        assert b["start"] == pytest.approx(a["start"] + a["dur"], abs=0.02)
    assert sum(x["dur"] for x in L) == pytest.approx(20.0, abs=0.05)


def test_same_seed_same_plan_different_seed_differs():
    a = make_plan(SONG, VIDEOS, 10, 30, "wave", 1)
    b = make_plan(SONG, VIDEOS, 10, 30, "wave", 1)
    c = make_plan(SONG, VIDEOS, 10, 30, "wave", 2)
    assert a == b
    assert a != c


def test_closing_shot_is_long():
    L = make_plan(SONG, VIDEOS, 10, 30, "wave", 1)["layers"]
    assert L[-1]["dur"] >= 1.5


def test_photos_are_mixed_in_but_never_open_or_close_the_reel():
    L = make_plan(SONG, VIDEOS + PHOTOS, 10, 30, "wave", 1, photo_mix=0.3)["layers"]
    photos = [i for i, x in enumerate(L) if x["kind"] == "photo"]
    assert 0 < len(photos) <= round(0.3 * len(L)) + 1
    assert 0 not in photos and len(L) - 1 not in photos


def test_no_photos_when_mix_is_zero():
    L = make_plan(SONG, VIDEOS + PHOTOS, 10, 30, "wave", 1, photo_mix=0.0)["layers"]
    assert all(x["kind"] == "video" for x in L)


def test_only_photos_still_works():
    L = make_plan(SONG, PHOTOS, 10, 30, "build", 1)["layers"]
    assert L and all(x["kind"] == "photo" for x in L)


def test_finale_pin_is_honoured():
    pin = {"finale": (2, 3.0, 5.0)}
    L = make_plan(SONG, VIDEOS, 10, 30, "bookend", 1, pins=pin)["layers"]
    last = L[-1]
    assert last["mediaId"] == "v2" and last["pin"] == "finale"
    assert last["dur"] == pytest.approx(2.0, abs=0.05)
    assert last["in"] + last["dur"] == pytest.approx(5.0, abs=0.05)  # the payoff end is kept


def test_effects_are_valid_and_scaled_to_slot_length():
    L = make_plan(SONG, VIDEOS + PHOTOS, 10, 30, "wave", 5, photo_mix=0.3)["layers"]
    for x in L:
        fx = x["fx"]
        assert fx["in"]["type"] in FX_IN and fx["loop"]["type"] in FX_LOOP and fx["transition"]["type"] in FX_TR
        assert fx["transition"]["dur"] <= x["dur"] + 1e-6 or fx["transition"]["type"] == "cut" or x["dur"] > 0.5
        if x["dur"] < 0.7 and x is not L[0]:
            assert fx["in"]["type"] == "none"  # fast cuts get beat effects, not slow intros
    assert L[0]["fx"]["in"]["type"] == "fade" and L[-1]["fx"]["out"]["type"] == "fade"
    # nothing but the opener may fade in from black, and nothing but the finale may fade out to it
    assert all(x["fx"]["in"]["type"] != "fade" for x in L[1:])
    assert all(x["fx"]["out"]["type"] == "none" for x in L[:-1])


def test_videos_stay_inside_their_clips():
    for x in make_plan(SONG, VIDEOS, 10, 30, "wave", 9)["layers"]:
        clip = next(c for c in VIDEOS if c["id"] == x["mediaId"])
        assert x["in"] >= 0 and x["in"] + x["dur"] <= clip["duration"] + 0.05


def test_follow_speeds_up_on_busy_parts_and_slows_in_calm_parts():
    # 0-30s calm (sparse, quiet hits), 30-60s busy (dense, loud hits)
    r = random.Random(1)
    onsets = [[round(t, 3), 0.3] for t in [i * 1.0 for i in range(30)]]
    onsets += [[round(30 + i * 0.2, 3), round(r.uniform(0.8, 1.2), 3)] for i in range(150)]
    song = {"duration": 60.0, "bpm": 100, "beats": [i * 0.6 for i in range(100)], "onsets": onsets,
            "energy": [0.15] * 300 + [0.9] * 300, "energyRate": 10}
    p = make_plan(song, VIDEOS, 0.0, 60.0, "follow", seed=2)
    calm = [l["dur"] for l in p["layers"] if l["start"] < 25]
    busy = [l["dur"] for l in p["layers"] if 33 < l["start"] < 55]
    assert calm and busy
    assert sum(calm) / len(calm) > 1.8 * sum(busy) / len(busy)


def test_planner_only_uses_the_range_the_user_allowed():
    clips = [dict(c) for c in VIDEOS]
    for c in clips:
        c["segments"] = [{"in": 4.0, "out": 7.0}]
    p = make_plan(SONG, clips, 10.0, 30.0, "follow", seed=5)
    for l in p["layers"]:
        assert l["in"] >= 4.0 - 1e-6 and l["in"] + l["dur"] <= 7.0 + 1e-6, l


def test_a_range_shorter_than_the_slot_is_skipped_for_clips_that_fit():
    clips = [dict(c) for c in VIDEOS]
    clips[0]["segments"] = [{"in": 1.0, "out": 1.4}]  # too short for most slots
    p = make_plan(SONG, clips, 10.0, 30.0, "wave", seed=2)
    for l in p["layers"]:
        if l["mediaId"] == clips[0]["id"] and l["dur"] > 0.3:
            assert False, "short range should not be picked for a longer slot"


def test_several_segments_of_one_video_are_each_used_and_never_between_them():
    clips = [dict(VIDEOS[0])]
    clips[0]["segments"] = [{"in": 1.0, "out": 3.0}, {"in": 6.0, "out": 9.0}]
    p = make_plan(SONG, clips, 10.0, 30.0, "wave", seed=4)
    hits = {0: 0, 1: 0}
    for l in p["layers"]:
        a, b = l["in"], l["in"] + l["dur"]
        inside = [i for i, (lo, hi) in enumerate([(1.0, 3.0), (6.0, 9.0)]) if a >= lo - 1e-6 and b <= hi + 1e-6]
        assert inside, l
        hits[inside[0]] += 1
    assert hits[0] > 0 and hits[1] > 0
