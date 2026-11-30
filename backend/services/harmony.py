from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List, Tuple

import librosa
import numpy as np

PITCH_CLASSES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]

# Simple triad & seventh templates
CHORD_TEMPLATES: List[Tuple[str, np.ndarray]] = []
for root in range(12):
    maj = np.zeros(12)
    maj[[root, (root + 4) % 12, (root + 7) % 12]] = [1.0, 0.85, 0.9]
    CHORD_TEMPLATES.append((PITCH_CLASSES[root], maj))

    min_t = np.zeros(12)
    min_t[[root, (root + 3) % 12, (root + 7) % 12]] = [1.0, 0.85, 0.9]
    CHORD_TEMPLATES.append((f"{PITCH_CLASSES[root]}m", min_t))

    dom7 = np.zeros(12)
    dom7[[root, (root + 4) % 12, (root + 7) % 12, (root + 10) % 12]] = [1.0, 0.8, 0.85, 0.7]
    CHORD_TEMPLATES.append((f"{PITCH_CLASSES[root]}7", dom7))

ROMAN_MAJOR = {
    0: "I",
    1: "♭II",
    2: "ii",
    3: "♭III",
    4: "iii",
    5: "IV",
    6: "♯IV",
    7: "V",
    8: "♭VI",
    9: "vi",
    10: "♭VII",
    11: "vii°",
}


def chord_to_roman(chord_name: str, tonic_semitone: int) -> str:
    is_minor = "m" in chord_name
    base = chord_name.replace("m", "").replace("7", "")
    if base not in PITCH_CLASSES:
        return "?"
    root_idx = PITCH_CLASSES.index(base)
    degree = (root_idx - tonic_semitone) % 12
    roman = ROMAN_MAJOR[degree]
    if is_minor and roman.isupper():
        roman = roman.lower()
    if "7" in chord_name:
        roman += "7"
    return roman


def analyze_harmony(audio_path: Path, tonic_semitone: int, beat_timestamps: List[float]) -> Dict[str, Any]:
    y, sr = librosa.load(str(audio_path), sr=22050, mono=True)
    duration = float(librosa.get_duration(y=y, sr=sr))

    chroma = librosa.feature.chroma_cqt(y=y, sr=sr)
    n_frames = chroma.shape[1]

    # Group into ~2-second / 4-beat windows for readable chord timeline
    if len(beat_timestamps) >= 8:
        grid = beat_timestamps[::4]
        if grid[-1] < duration - 0.5:
            grid.append(duration)
    else:
        step = 2.0
        grid = list(np.arange(0.0, duration, step))
        if not grid or grid[-1] < duration - 0.25:
            grid.append(duration)

    chords: List[Dict[str, Any]] = []
    for i in range(len(grid) - 1):
        s_sec = float(grid[i])
        e_sec = float(grid[i + 1])
        s_idx = min(n_frames - 1, max(0, int((s_sec / max(0.1, duration)) * n_frames)))
        e_idx = min(n_frames, max(s_idx + 1, int((e_sec / max(0.1, duration)) * n_frames)))
        seg_chroma = np.mean(chroma[:, s_idx:e_idx], axis=1)
        norm = np.linalg.norm(seg_chroma) + 1e-6

        best_label = "N.C."
        best_score = -1.0
        for name, tmpl in CHORD_TEMPLATES:
            score = float(np.dot(seg_chroma, tmpl) / (norm * (np.linalg.norm(tmpl) + 1e-6)))
            if score > best_score:
                best_score = score
                best_label = name

        roman = chord_to_roman(best_label, tonic_semitone)
        # Merge consecutive identical chords
        if chords and chords[-1]["chord"] == best_label:
            chords[-1]["endSec"] = round(e_sec, 3)
            chords[-1]["confidence"] = round(0.5 * (chords[-1]["confidence"] + best_score), 3)
        else:
            chords.append(
                {
                    "id": f"c{len(chords) + 1}",
                    "startSec": round(s_sec, 3),
                    "endSec": round(e_sec, 3),
                    "chord": best_label,
                    "roman": roman,
                    "confidence": round(best_score, 3),
                }
            )

    # Key-normalized 12-bin chroma vector
    mean_chroma = np.mean(chroma, axis=1)
    rolled = np.roll(mean_chroma, -tonic_semitone)
    if np.max(rolled) > 0:
        rolled = rolled / np.max(rolled)

    return {
        "pitchClasses": PITCH_CLASSES,
        "normalizedChroma": [round(float(v), 4) for v in rolled],
        "chords": chords[:120],
        "methodNote": (
            "Beat-synchronous 12-bin CQT chroma matched against major/minor/dominant-7th templates. "
            "Template matching approximates harmonic function and is not a substitute for full polyphonic transcription; manual correction is supported."
        ),
    }
