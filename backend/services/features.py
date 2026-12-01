from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List, Tuple

import librosa
import numpy as np

PITCH_CLASSES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]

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
    profile_corr = round(max(0.0, min(1.0, (best_corr + 1.0) / 2.0)), 3)
    return key_name, best_tonic, best_mode, profile_corr


def canonicalize_tempo(raw_bpm: float) -> Tuple[float, str]:
    """
    Pop ballads frequently trigger double-time beat tracking (~125-150 BPM instead of ~63-75 BPM)
    or half-time tracking (< 55 BPM). Normalizes into the primary [56, 114] rhythmic pulse band
    while preserving raw_bpm transparently.
    """
    if raw_bpm <= 0:
        return 0.0, "Unavailable"
    if raw_bpm > 114.0:
        half = round(raw_bpm / 2.0, 2)
        return half, f"Raw beat tracker detected double-time ({raw_bpm:.1f} BPM); canonical half-time pulse is {half:.1f} BPM."
    if raw_bpm < 56.0:
        dbl = round(raw_bpm * 2.0, 2)
        return dbl, f"Raw beat tracker detected half-time ({raw_bpm:.1f} BPM); canonical double-time pulse is {dbl:.1f} BPM."
    return round(raw_bpm, 2), f"Primary beat pulse ({raw_bpm:.1f} BPM)."


def extract_basic_features(working_wav: Path, vocal_wav: Path | None = None, inst_wav: Path | None = None) -> Dict[str, Any]:
    y, sr = librosa.load(str(working_wav), sr=16000, mono=True)
    duration = float(librosa.get_duration(y=y, sr=sr))

    # Tempo & Beats
    onset_env = librosa.onset.onset_strength(y=y, sr=sr)
    tempo, beat_frames = librosa.beat.beat_track(onset_envelope=onset_env, sr=sr)
    raw_bpm = float(np.atleast_1d(tempo)[0])
    canonical_bpm, tempo_note = canonicalize_tempo(raw_bpm)
    beat_times = [round(float(t), 3) for t in librosa.frames_to_time(beat_frames, sr=sr)]

    # Beat interval stability (1 - CV of inter-beat intervals)
    if len(beat_times) >= 4:
        ibis = np.diff(np.array(beat_times))
        cv = float(np.std(ibis) / max(1e-4, np.mean(ibis)))
        tempo_stability = round(max(0.0, min(1.0, 1.0 - cv)), 3)
    else:
        tempo_stability = 0.0

    # Key profile from instrumental stem if available (cleaner than vocal-heavy mix)
    key_audio_path = inst_wav if (inst_wav and inst_wav.exists()) else working_wav
    y_key, sr_key = (y, sr) if key_audio_path == working_wav else librosa.load(str(key_audio_path), sr=16000, mono=True)
    chroma = librosa.feature.chroma_cqt(y=y_key, sr=sr_key)
    chroma_mean = np.mean(chroma, axis=1)
    chroma_norm = chroma_mean / np.max(chroma_mean) if np.max(chroma_mean) > 0 else chroma_mean
    key_name, tonic_idx, mode_name, key_corr = estimate_key_krumhansl(chroma_mean)

    # Energy & Dynamics
    rms = librosa.feature.rms(y=y)[0]
    rms_mean = float(np.mean(rms))
    rms_db = round(float(20.0 * np.log10(max(1e-6, rms_mean))), 2)
    p95 = float(np.percentile(rms, 95))
    p10 = float(np.percentile(rms, 10))
    dynamic_range_db = round(float(20.0 * np.log10(max(1e-6, p95) / max(1e-6, p10))), 2)

    # Vocal vs Accompaniment energy balance when Demucs stems exist
    vocal_to_inst_db: float | None = None
    stem_energies: Dict[str, float] = {}
    if vocal_wav and vocal_wav.exists() and inst_wav and inst_wav.exists():
        yv, _ = librosa.load(str(vocal_wav), sr=16000, mono=True)
        yi, _ = librosa.load(str(inst_wav), sr=16000, mono=True)
        v_rms = float(np.sqrt(np.mean(np.square(yv))))
        i_rms = float(np.sqrt(np.mean(np.square(yi))))
        v_db = round(float(20.0 * np.log10(max(1e-6, v_rms))), 2)
        i_db = round(float(20.0 * np.log10(max(1e-6, i_rms))), 2)
        vocal_to_inst_db = round(v_db - i_db, 2)
        stem_energies = {"vocalsDb": v_db, "instrumentalDb": i_db}

    # Advanced spectral & MFCC descriptors (stored in advanced sub-object)
    centroid = float(np.mean(librosa.feature.spectral_centroid(y=y, sr=sr)))
    rolloff = float(np.mean(librosa.feature.spectral_rolloff(y=y, sr=sr)))
    bandwidth = float(np.mean(librosa.feature.spectral_bandwidth(y=y, sr=sr)))
    mfcc = librosa.feature.mfcc(y=y, sr=sr, n_mfcc=20)
    mfcc_mean = [round(float(v), 4) for v in np.mean(mfcc, axis=1)]

    # Candidate novelty segments (for waveform navigation anchors only)
    rec_feat = np.vstack([chroma, librosa.feature.mfcc(y=y_key, sr=sr_key, n_mfcc=10)])
    n_frames = rec_feat.shape[1]
    section_candidates: List[Dict[str, Any]] = []
    if n_frames > 32:
        hop_sec = duration / n_frames
        min_dist = max(4, int(10.0 / max(1e-3, hop_sec)))
        diffs = np.linalg.norm(np.diff(rec_feat, axis=1), axis=0)
        win = max(3, min(15, len(diffs) // 10))
        smooth = np.convolve(diffs, np.ones(win) / win, mode="same")
        boundaries = [0.0]
        last_idx = 0
        threshold = float(np.mean(smooth) + 0.7 * np.std(smooth))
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
        "bpm": canonical_bpm,
        "rawBpm": round(raw_bpm, 2),
        "tempoNote": tempo_note,
        "tempoStability": tempo_stability,
        "tempoStabilityNote": "Heuristic beat-interval regularity (1 - CV of inter-beat intervals); not a statistical p-value.",
        "beatTimestamps": beat_times[:600],
        "key": key_name,
        "tonicSemitone": tonic_idx,
        "mode": mode_name,
        "keyProfileCorrelation": key_corr,
        "keyProfileNote": "Krumhansl-Schmuckler major/minor profile correlation; relative major/minor (e.g. A Maj vs F# Min) share the same pitch set.",
        "rmsDb": rms_db,
        "dynamicRangeDb": dynamic_range_db,
        "vocalToInstrumentalDb": vocal_to_inst_db,
        "stemEnergies": stem_energies,
        "sections": section_candidates,
        "advanced": {
            "spectralCentroidHz": round(centroid, 1),
            "spectralRolloffHz": round(rolloff, 1),
            "spectralBandwidthHz": round(bandwidth, 1),
            "mfccMean": mfcc_mean,
            "chromaMean": [round(float(v), 4) for v in chroma_norm],
        },
    }
