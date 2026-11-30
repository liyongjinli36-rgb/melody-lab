from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List, Tuple

import librosa
import numpy as np

PITCH_CLASSES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]

# Krumhansl-Schmuckler tonal profiles
MAJOR_PROFILE = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
MINOR_PROFILE = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])


def estimate_key_krumhansl(chroma_mean: np.ndarray) -> Tuple[str, int, str, float]:
    best_corr = -1.0
    best_tonic = 0
    best_mode = "Major"

    for shift in range(12):
        rolled = np.roll(chroma_mean, -shift)
        maj_corr = float(np.corrcoef(rolled, MAJOR_PROFILE)[0, 1])
        min_corr = float(np.corrcoef(rolled, MINOR_PROFILE)[0, 1])
        if np.isfinite(maj_corr) and maj_corr > best_corr:
            best_corr = maj_corr
            best_tonic = shift
            best_mode = "Major"
        if np.isfinite(min_corr) and min_corr > best_corr:
            best_corr = min_corr
            best_tonic = shift
            best_mode = "Minor"

    key_name = f"{PITCH_CLASSES[best_tonic]} {best_mode}"
    confidence = round(max(0.0, min(1.0, (best_corr + 1.0) / 2.0)), 3)
    return key_name, best_tonic, best_mode, confidence


def extract_basic_features(working_wav: Path) -> Dict[str, Any]:
    y, sr = librosa.load(str(working_wav), sr=22050, mono=True)
    duration = float(librosa.get_duration(y=y, sr=sr))

    # Tempo & Beats
    onset_env = librosa.onset.onset_strength(y=y, sr=sr)
    tempo, beat_frames = librosa.beat.beat_track(onset_envelope=onset_env, sr=sr)
    bpm = float(np.atleast_1d(tempo)[0])
    beat_times = [round(float(t), 3) for t in librosa.frames_to_time(beat_frames, sr=sr)]

    # Beat strength / rhythmic regularity heuristic (onset autocorrelation peak)
    tempogram = librosa.feature.tempogram(onset_envelope=onset_env, sr=sr)
    tempogram_mean = np.mean(tempogram, axis=1)
    bpm_confidence = round(float(np.max(tempogram_mean) / (np.sum(tempogram_mean) + 1e-6) * 6.0), 3)
    bpm_confidence = min(1.0, max(0.0, bpm_confidence))

    # Chroma & Key
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr)
    chroma_mean = np.mean(chroma, axis=1)
    if np.max(chroma_mean) > 0:
        chroma_norm = chroma_mean / np.max(chroma_mean)
    else:
        chroma_norm = chroma_mean
    key_name, tonic_idx, mode_name, key_conf = estimate_key_krumhansl(chroma_mean)

    # Energy & Dynamics
    rms = librosa.feature.rms(y=y)[0]
    rms_mean = float(np.mean(rms))
    rms_db = round(float(20.0 * np.log10(max(1e-6, rms_mean))), 2)
    p95 = float(np.percentile(rms, 95))
    p10 = float(np.percentile(rms, 10))
    dynamic_range_db = round(float(20.0 * np.log10(max(1e-6, p95) / max(1e-6, p10))), 2)

    # Spectral & Timbre
    centroid = float(np.mean(librosa.feature.spectral_centroid(y=y, sr=sr)))
    rolloff = float(np.mean(librosa.feature.spectral_rolloff(y=y, sr=sr)))
    bandwidth = float(np.mean(librosa.feature.spectral_bandwidth(y=y, sr=sr)))
    mfcc = librosa.feature.mfcc(y=y, sr=sr, n_mfcc=20)
    mfcc_mean = [round(float(v), 4) for v in np.mean(mfcc, axis=1)]

    # Structural Segmentation Candidates via novelty / checkerboard on chroma+mfcc
    rec_feat = np.vstack([chroma, mfcc[:10]])
    n_frames = rec_feat.shape[1]
    section_candidates: List[Dict[str, Any]] = []
    if n_frames > 32:
        step_sec = 8.0
        # Compute spectral novelty peaks spaced at least 8s apart
        hop_sec = duration / n_frames
        min_dist = max(4, int(step_sec / max(1e-3, hop_sec)))
        diffs = np.linalg.norm(np.diff(rec_feat, axis=1), axis=0)
        # Smooth diffs
        win = max(3, min(15, len(diffs) // 10))
        smooth = np.convolve(diffs, np.ones(win) / win, mode="same")
        boundaries = [0.0]
        last_idx = 0
        threshold = float(np.mean(smooth) + 0.65 * np.std(smooth))
        for idx in range(min_dist, len(smooth) - min_dist):
            if smooth[idx] > threshold and smooth[idx] == np.max(smooth[idx - min_dist // 2 : idx + min_dist // 2 + 1]):
                if idx - last_idx >= min_dist:
                    boundaries.append(round(idx * hop_sec, 2))
                    last_idx = idx
        boundaries.append(round(duration, 2))
        for i in range(len(boundaries) - 1):
            section_candidates.append(
                {
                    "index": i + 1,
                    "label": f"Segment {i + 1}",
                    "startSec": boundaries[i],
                    "endSec": boundaries[i + 1],
                }
            )
    else:
        section_candidates.append({"index": 1, "label": "Segment 1", "startSec": 0.0, "endSec": round(duration, 2)})

    return {
        "durationSec": round(duration, 3),
        "bpm": round(bpm, 2),
        "bpmConfidence": bpm_confidence,
        "bpmConfidenceNote": "Derived from peak prominence in normalized onset tempogram (not absolute ground truth).",
        "beatTimestamps": beat_times[:400],
        "key": key_name,
        "tonicSemitone": tonic_idx,
        "mode": mode_name,
        "keyConfidence": key_conf,
        "keyConfidenceNote": "Pearson correlation against Krumhansl-Schmuckler major/minor profiles.",
        "rmsDb": rms_db,
        "dynamicRangeDb": dynamic_range_db,
        "spectralCentroidHz": round(centroid, 1),
        "spectralRolloffHz": round(rolloff, 1),
        "spectralBandwidthHz": round(bandwidth, 1),
        "mfccMean": mfcc_mean,
        "chromaMean": [round(float(v), 4) for v in chroma_norm],
        "tempogramVector": [round(float(v), 4) for v in (tempogram_mean[:60] / (np.max(tempogram_mean[:60]) + 1e-6))],
        "sections": section_candidates,
    }
