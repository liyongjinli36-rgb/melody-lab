from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List, Tuple

import librosa
import numpy as np

PITCH_CLASSES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]

# Explicit (root, quality, suffix, template_weights)
CHORD_TEMPLATES: List[Tuple[int, str, str, np.ndarray]] = []
for root in range(12):
    maj = np.zeros(12)
    maj[[root, (root + 4) % 12, (root + 7) % 12]] = [1.0, 0.85, 0.9]
    CHORD_TEMPLATES.append((root, "major", "", maj))

    min_t = np.zeros(12)
    min_t[[root, (root + 3) % 12, (root + 7) % 12]] = [1.0, 0.85, 0.9]
    CHORD_TEMPLATES.append((root, "minor", "m", min_t))

    dom7 = np.zeros(12)
    dom7[[root, (root + 4) % 12, (root + 7) % 12, (root + 10) % 12]] = [1.0, 0.8, 0.85, 0.7]
    CHORD_TEMPLATES.append((root, "dom7", "7", dom7))

    min7 = np.zeros(12)
    min7[[root, (root + 3) % 12, (root + 7) % 12, (root + 10) % 12]] = [1.0, 0.8, 0.85, 0.7]
    CHORD_TEMPLATES.append((root, "min7", "m7", min7))

    dim = np.zeros(12)
    dim[[root, (root + 3) % 12, (root + 6) % 12]] = [1.0, 0.85, 0.85]
    CHORD_TEMPLATES.append((root, "dim", "dim", dim))

    aug = np.zeros(12)
    aug[[root, (root + 4) % 12, (root + 8) % 12]] = [1.0, 0.85, 0.85]
    CHORD_TEMPLATES.append((root, "aug", "aug", aug))

DEGREE_NUMERALS = {
    0: "I",
    1: "♭II",
    2: "II",
    3: "♭III",
    4: "III",
    5: "IV",
    6: "♯IV",
    7: "V",
    8: "♭VI",
    9: "VI",
    10: "♭VII",
    11: "VII",
}


def chord_to_roman(root: int | None, quality: str, tonic_semitone: int) -> str:
    """
    Converts (root, quality) into Roman numeral notation strictly preserving
    the chord's detected quality (uppercase for major/dom7/aug, lowercase for minor/min7/dim).
    """
    if root is None or quality == "nc":
        return "N.C."
    degree = (root - tonic_semitone) % 12
    base = DEGREE_NUMERALS[degree]
    if quality in ("minor", "min7", "dim"):
        # Lowercase only the Roman letter part, preserving accidental prefix (♭/♯)
        if base.startswith(("♭", "♯")):
            base = base[0] + base[1:].lower()
        else:
            base = base.lower()
    if quality == "dom7":
        return f"{base}7"
    if quality == "min7":
        return f"{base}7"
    if quality == "dim":
        return f"{base}°"
    if quality == "aug":
        return f"{base}+"
    return base


def transpose_chord_label(root: int | None, quality: str, semitones: int) -> str:
    if root is None or quality == "nc":
        return "N.C."
    new_root = (root + semitones) % 12
    suffix = {"major": "", "minor": "m", "dom7": "7", "min7": "m7", "dim": "dim", "aug": "aug"}.get(quality, "")
    return f"{PITCH_CLASSES[new_root]}{suffix}"


def analyze_harmony(
    audio_path: Path,
    tonic_semitone: int,
    beat_timestamps: List[float],
    used_inst_stem: bool = False,
) -> Dict[str, Any]:
    sr = 16000
    y, _ = librosa.load(str(audio_path), sr=sr, mono=True)
    duration = float(librosa.get_duration(y=y, sr=sr))

    hop_length = 1024
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr, hop_length=hop_length)
    rms = librosa.feature.rms(y=y, hop_length=hop_length)[0]
    n_frames = min(chroma.shape[1], len(rms))
    chroma = chroma[:, :n_frames]
    rms = rms[:n_frames]

    med_rms = float(np.median(rms[rms > 1e-5])) if np.any(rms > 1e-5) else 0.0

    # Use ~2.0s musical grid (every 4 beats when canonical BPM, or every 2.0s fallback)
    if len(beat_timestamps) >= 8:
        avg_ibi = float(np.median(np.diff(np.array(beat_timestamps))))
        step_beats = 4 if avg_ibi >= 0.65 else 8  # handles double-time beat trackers cleanly
        grid = beat_timestamps[::step_beats]
        if grid[-1] < duration - 0.5:
            grid.append(duration)
    else:
        grid = list(np.arange(0.0, duration, 2.0))
        if not grid or grid[-1] < duration - 0.25:
            grid.append(duration)

    raw_chords: List[Dict[str, Any]] = []
    nc_count = 0

    for i in range(len(grid) - 1):
        s_sec = float(grid[i])
        e_sec = float(grid[i + 1])
        s_idx = min(n_frames - 1, max(0, int((s_sec / max(0.1, duration)) * n_frames)))
        e_idx = min(n_frames, max(s_idx + 1, int((e_sec / max(0.1, duration)) * n_frames)))

        seg_rms = float(np.mean(rms[s_idx:e_idx]))
        seg_chroma = np.mean(chroma[:, s_idx:e_idx], axis=1)
        norm = float(np.linalg.norm(seg_chroma))

        if seg_rms < 0.10 * med_rms or norm < 1e-6:
            root_idx = None
            quality = "nc"
            label = "N.C."
            best_score = 0.0
        else:
            best_root = 0
            best_qual = "major"
            best_label = "C"
            best_score = -1.0
            for r_idx, qual, suffix, tmpl in CHORD_TEMPLATES:
                raw_cos = float(np.dot(seg_chroma, tmpl) / (norm * (np.linalg.norm(tmpl) + 1e-6)))
                # Parsimony bias: prefer major/minor triads unless 7th/dim/aug has noticeably stronger evidence
                score = raw_cos if qual in ("major", "minor") else raw_cos - 0.06
                if score > best_score:
                    best_score = score
                    best_root = r_idx
                    best_qual = qual
                    best_label = f"{PITCH_CLASSES[r_idx]}{suffix}"

            if best_score < 0.58:
                root_idx = None
                quality = "nc"
                label = "N.C."
            else:
                root_idx = best_root
                quality = best_qual
                label = best_label

        if quality == "nc":
            nc_count += 1

        roman = chord_to_roman(root_idx, quality, tonic_semitone)
        if raw_chords and raw_chords[-1]["chord"] == label:
            raw_chords[-1]["endSec"] = round(e_sec, 3)
            raw_chords[-1]["templateMatch"] = round(0.5 * (raw_chords[-1]["templateMatch"] + best_score), 3)
        else:
            raw_chords.append(
                {
                    "id": f"c{len(raw_chords) + 1}",
                    "startSec": round(s_sec, 3),
                    "endSec": round(e_sec, 3),
                    "root": root_idx,
                    "quality": quality,
                    "chord": label,
                    "roman": roman,
                    "templateMatch": round(best_score, 3),
                }
            )

    nc_ratio = round(nc_count / max(1, len(grid) - 1), 3)

    mean_chroma = np.mean(chroma, axis=1)
    rolled = np.roll(mean_chroma, -tonic_semitone)
    if np.max(rolled) > 0:
        rolled = rolled / np.max(rolled)

    return {
        "sourceStem": "instrumental" if used_inst_stem else "working_mix",
        "pitchClasses": PITCH_CLASSES,
        "normalizedChroma": [round(float(v), 4) for v in rolled],
        "ncRatio": nc_ratio,
        "chords": raw_chords,
        "methodNote": (
            "Beat-synchronous 12-bin CQT chroma matched against major/minor/7th/dim/aug triad templates; "
            "low-energy or ambiguous windows (<0.58 template cosine) are explicitly marked N.C. "
            "Automated chord estimates approximate harmonic function and are not a substitute for human score transcription."
        ),
    }
