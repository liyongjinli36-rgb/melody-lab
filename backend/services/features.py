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


def estimate_tempo_candidates(raw_bpm: float, onset_env: np.ndarray, sr: int) -> Tuple[float, str, List[Dict[str, Any]], str]:
    """
    Replaces rigid >114/<56 cutoff with onset tempogram energy inspection across
    half-time, detected, and double-time metrical levels.
    Preserves genuine fast tracks (e.g. ~138 BPM synth/dance) while identifying
    half-time lyrical pulse when sub-beat accents dominate the tempogram.
    """
    if raw_bpm <= 0:
        return 0.0, "Unavailable", [], "uncertain"

    tempogram = librosa.feature.tempogram(onset_envelope=onset_env, sr=sr)
    tempo_freqs = librosa.tempo_frequencies(tempogram.shape[0], sr=sr)
    mean_tg = np.mean(tempogram, axis=1)

    def _tg_energy(target_bpm: float) -> float:
        if target_bpm < 35.0 or target_bpm > 230.0:
            return 0.0
        idx = int(np.argmin(np.abs(tempo_freqs - target_bpm)))
        lo = max(1, idx - 2)
        hi = min(len(mean_tg), idx + 3)
        return float(np.max(mean_tg[lo:hi]))

    cand_raw = round(raw_bpm, 2)
    candidates: List[Dict[str, Any]] = []
    if raw_bpm >= 92.0:
        half_bpm = round(raw_bpm / 2.0, 2)
        candidates.append({"level": "half", "bpm": half_bpm, "strength": round(_tg_energy(half_bpm), 3)})
    candidates.append({"level": "detected", "bpm": cand_raw, "strength": round(_tg_energy(cand_raw), 3)})
    if raw_bpm <= 95.0:
        dbl_bpm = round(raw_bpm * 2.0, 2)
        candidates.append({"level": "double", "bpm": dbl_bpm, "strength": round(_tg_energy(dbl_bpm), 3)})

    max_str = max((c["strength"] for c in candidates), default=1.0) or 1.0
    for c in candidates:
        c["relativeSupport"] = round(c["strength"] / max_str, 3)

    # Check if detected > 110 has genuinely strong half-time metrical pulse (>= 0.88 of detected)
    # Wait: dense electronic percussion hits every eighth/quarter note sharply at fast tempo;
    # pop ballads with eighth-note hi-hats have equal or stronger half-time tempogram support.
    chosen = cand_raw
    certainty = "clear"
    half_cand = next((c for c in candidates if c["level"] == "half"), None)
    det_cand = next(c for c in candidates if c["level"] == "detected")

    if half_cand and half_cand["bpm"] >= 54.0 and half_cand["relativeSupport"] >= 0.90:
        chosen = half_cand["bpm"]
        certainty = "ambiguous_octave"
        note = (
            f"Candidate BPM {chosen:.1f} (half-time of raw {cand_raw:.1f} BPM, tempogram support {half_cand['relativeSupport']:.2f}); "
            "metrical octave level can vary with percussion subdivision."
        )
    elif half_cand and half_cand["relativeSupport"] >= 0.72:
        certainty = "ambiguous_octave"
        note = (
            f"Detected primary pulse {chosen:.1f} BPM with notable half-time candidate {half_cand['bpm']:.1f} BPM "
            f"(support {half_cand['relativeSupport']:.2f})."
        )
    else:
        note = f"Clear detected pulse at {chosen:.1f} BPM (tempogram peak)."

    return chosen, note, candidates, certainty


def _rms_db(y: np.ndarray) -> float:
    r = float(np.sqrt(np.mean(np.square(y)))) if len(y) > 0 else 1e-6
    return round(float(20.0 * np.log10(max(1e-6, r))), 2)


def _compute_energy_timeline(
    y: np.ndarray,
    sr: int,
    stem_arrays: Dict[str, np.ndarray],
    n_bins: int = 48,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, float]]]:
    duration = float(len(y) / sr)
    if duration <= 0.1 or len(y) < 100:
        return [], []
    timeline: List[Dict[str, Any]] = []
    loudness: List[Dict[str, float]] = []
    block = max(1, len(y) // n_bins)
    for i in range(n_bins):
        s = i * block
        e = min(len(y), s + block)
        if s >= len(y):
            break
        t_mid = round(0.5 * (s + e) / sr, 2)
        tot_db = _rms_db(y[s:e])
        row: Dict[str, Any] = {"t": t_mid, "totalDb": tot_db}
        loudness.append({"t": t_mid, "db": tot_db})
        for name, arr in stem_arrays.items():
            if len(arr) >= e:
                row[f"{name}Db"] = _rms_db(arr[s:e])
        timeline.append(row)
    return timeline, loudness


def extract_basic_features(
    working_wav: Path,
    vocal_wav: Path | None = None,
    inst_wav: Path | None = None,
    drums_wav: Path | None = None,
    bass_wav: Path | None = None,
    other_wav: Path | None = None,
) -> Dict[str, Any]:
    y, sr = librosa.load(str(working_wav), sr=16000, mono=True)
    duration = float(librosa.get_duration(y=y, sr=sr))

    # Tempo & Multi-level Candidates
    onset_env = librosa.onset.onset_strength(y=y, sr=sr)
    tempo, beat_frames = librosa.beat.beat_track(onset_envelope=onset_env, sr=sr)
    raw_bpm = float(np.atleast_1d(tempo)[0])
    canonical_bpm, tempo_note, tempo_candidates, tempo_certainty = estimate_tempo_candidates(raw_bpm, onset_env, sr)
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

    # Demucs stem energies (never equates Other stem to a specific instrument)
    vocal_to_inst_db: float | None = None
    stem_energies: Dict[str, float] = {}
    stem_arrays: Dict[str, np.ndarray] = {}
    for stem_name, stem_path in (
        ("vocals", vocal_wav),
        ("instrumental", inst_wav),
        ("drums", drums_wav),
        ("bass", bass_wav),
        ("other", other_wav),
    ):
        if stem_path and stem_path.exists():
            arr, _ = librosa.load(str(stem_path), sr=16000, mono=True)
            stem_arrays[stem_name] = arr
            stem_energies[f"{stem_name}Db"] = _rms_db(arr)

    if "vocalsDb" in stem_energies and "instrumentalDb" in stem_energies:
        vocal_to_inst_db = round(stem_energies["vocalsDb"] - stem_energies["instrumentalDb"], 2)

    energy_timeline, loudness_curve = _compute_energy_timeline(y, sr, stem_arrays)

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
        "tempoCandidates": tempo_candidates,
        "tempoCertainty": tempo_certainty,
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
        "energyTimeline": energy_timeline,
        "loudnessCurve": loudness_curve,
        "stemNote": "Stem energy proportions show signal loudness distribution, not artistic importance or specific instruments inside the 'Other' residual stem.",
        "sections": section_candidates,
        "advanced": {
            "spectralCentroidHz": round(centroid, 1),
            "spectralRolloffHz": round(rolloff, 1),
            "spectralBandwidthHz": round(bandwidth, 1),
            "mfccMean": mfcc_mean,
            "chromaMean": [round(float(v), 4) for v in chroma_norm],
        },
    }
