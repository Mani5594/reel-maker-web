"""Beat analysis: audio file -> JSON with bpm, beats, duration, and a coarse energy envelope."""

import argparse
import json
import sys

import librosa
import numpy as np


def analyze(path: str) -> dict:
    y, sr = librosa.load(path, sr=22050, mono=True)
    duration = float(librosa.get_duration(y=y, sr=sr))

    tempo, beat_frames = librosa.beat.beat_track(y=y, sr=sr, units="frames")
    beats = librosa.frames_to_time(beat_frames, sr=sr)
    bpm = float(np.atleast_1d(tempo)[0])

    # Intensity envelope, 10 points/second, 0..1. Loudness alone is flat on compressed modern
    # tracks, so blend it with onset strength (how busy the music is).
    hop = 512
    rms = librosa.feature.rms(y=y, hop_length=hop)[0]
    onset = librosa.onset.onset_strength(y=y, sr=sr, hop_length=hop)
    n = min(len(rms), len(onset))
    rms, onset = rms[:n], onset[:n]
    norm = lambda a: np.clip(a / (np.percentile(a, 95) or 1.0), 0, 1)
    intensity = 0.5 * norm(rms) + 0.5 * norm(onset)
    t = librosa.frames_to_time(np.arange(n), sr=sr, hop_length=hop)
    bins = np.floor(t * 10).astype(int)
    sums = np.bincount(bins, weights=intensity)
    counts = np.maximum(np.bincount(bins), 1)
    energy = [round(float(v), 3) for v in sums / counts]

    # Onsets (individual hits/notes) with strength. Editors cut on these, not on the BPM grid.
    o_frames = librosa.onset.onset_detect(onset_envelope=onset, sr=sr, hop_length=hop)
    o_times = librosa.frames_to_time(o_frames, sr=sr, hop_length=hop)
    o_strength = onset[o_frames] / (np.percentile(onset, 95) or 1.0)
    onsets = [[round(float(t_), 3), round(float(s_), 3)] for t_, s_ in zip(o_times, o_strength)]

    return {
        "onsets": onsets,
        "duration": round(duration, 3),
        "bpm": round(bpm, 2),
        "beats": [round(float(b), 3) for b in beats],
        "energy": energy,
        "energyRate": 10,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Analyze an audio file for beats.")
    parser.add_argument("audio")
    args = parser.parse_args()
    json.dump(analyze(args.audio), sys.stdout)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
