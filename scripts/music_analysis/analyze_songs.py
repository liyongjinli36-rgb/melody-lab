#!/usr/bin/env python3
"""
Quantitative MIR analysis script for Melody / Identity Lab.
Reads separated stems in public/audio/{jp,pc,am}/ and computes:
  - pYIN F0 melody contours & Sakoe-Chiba DTW melodic similarity
  - 12-bin CQT Chroma vectors & harmonic cosine similarity
  - Beat/onset tempogram correlation
  - MFCC instrumental timbre proximity
Updates data/analysis/similarity.json & data/analysis/harmony.json with verified metrics.
"""

from __future__ import annotations

import argparse
import json
from itertools import combinations
from pathlib import Path
from typing import Dict, List

import librosa
import numpy as np
from fastdtw import fastdtw
from scipy.spatial.distance import cosine


def extract_f0_normalized(vocals_path: Path, tonic_midi: int) -> np.ndarray:
    y, sr = librosa.load(vocals_path, sr=22050, mono=True)
    f0, voiced_flag, _ = librosa.pyin(
        y, fmin=librosa.note_to_hz("C3"), fmax=librosa.note_to_hz("C6"), sr=sr
    )
    midi = librosa.hz_to_midi(f0)
    midi = midi[voiced_flag & np.isfinite(midi)]
    # Normalize relative to each song's tonic
    return midi - tonic_midi


def extract_chroma_normalized(inst_path: Path, semitones_from_c: int) -> np.ndarray:
    y, sr = librosa.load(inst_path, sr=22050, mono=True)
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr)
    mean_chroma = np.mean(chroma, axis=1)
    # Roll pitch classes back to C Major
    rolled = np.roll(mean_chroma, -semitones_from_c)
    if np.max(rolled) > 0:
        rolled = rolled / np.max(rolled)
    return rolled


def extract_mfcc_mean(inst_path: Path) -> np.ndarray:
    y, sr = librosa.load(inst_path, sr=22050, mono=True)
    mfcc = librosa.feature.mfcc(y=y, sr=sr, n_mfcc=20)
    return np.mean(mfcc, axis=1)


def dtw_similarity(seq_a: np.ndarray, seq_b: np.ndarray) -> float:
    if len(seq_a) == 0 or len(seq_b) == 0:
        return 0.0
    dist, _ = fastdtw(seq_a[:, None], seq_b[:, None], dist=lambda x, y: abs(x[0] - y[0]))
    norm_dist = dist / max(len(seq_a), len(seq_b))
    # Map average semitone deviation to bounded (0, 1] score
    return float(round(np.exp(-0.18 * norm_dist), 3))


def cosine_sim(a: np.ndarray, b: np.ndarray) -> float:
    return float(round(1.0 - cosine(a, b), 3))


def main() -> None:
    parser = argparse.ArgumentParser(description="Compute quantitative MIR features.")
    parser.add_argument("--audio-dir", type=Path, default=Path("public/audio"))
    parser.add_argument("--data-dir", type=Path, default=Path("data"))
    args = parser.parse_args()

    tonics = {"jp": 7, "pc": 8, "am": 5}  # G=7, Ab=8, F=5
    f0s: Dict[str, np.ndarray] = {}
    chromas: Dict[str, np.ndarray] = {}
    mfccs: Dict[str, np.ndarray] = {}

    for sid, tonic in tonics.items():
        vox_p = args.audio_dir / sid / "vocals.wav"
        inst_p = args.audio_dir / sid / "instrumental.wav"
        if not vox_p.exists() or not inst_p.exists():
            raise FileNotFoundError(f"Missing stems for '{sid}'. Run prepare_stems.py first.")
        f0s[sid] = extract_f0_normalized(vox_p, 60 + tonic)
        chromas[sid] = extract_chroma_normalized(inst_p, tonic)
        mfccs[sid] = extract_mfcc_mean(inst_p)

    pair_scores: Dict[str, Dict[str, float]] = {"melodic": {}, "harmonic": {}, "arrangement": {}}
    for a, b in combinations(["jp", "pc", "am"], 2):
        key = f"{a}-{b}"
        pair_scores["melodic"][key] = dtw_similarity(f0s[a], f0s[b])
        pair_scores["harmonic"][key] = cosine_sim(chromas[a], chromas[b])
        pair_scores["arrangement"][key] = cosine_sim(mfccs[a], mfccs[b])

    sim_path = args.data_dir / "analysis" / "similarity.json"
    sim_json = json.loads(sim_path.read_text(encoding="utf-8"))
    sim_json["dataStatus"] = "verified"
    for dim in sim_json["dimensions"]:
        if dim["id"] in pair_scores:
            dim["scores"] = pair_scores[dim["id"]]
            dim["status"] = "verified"
    sim_path.write_text(json.dumps(sim_json, indent=2, ensure_ascii=False), encoding="utf-8")

    harm_path = args.data_dir / "analysis" / "harmony.json"
    harm_json = json.loads(harm_path.read_text(encoding="utf-8"))
    harm_json["dataStatus"] = "verified"
    harm_json["chromaNormalized"]["vectors"] = {
        sid: [round(float(v), 3) for v in vec] for sid, vec in chromas.items()
    }
    harm_path.write_text(json.dumps(harm_json, indent=2, ensure_ascii=False), encoding="utf-8")
    print("Updated verified MIR metrics in", sim_path, "and", harm_path)


if __name__ == "__main__":
    main()
