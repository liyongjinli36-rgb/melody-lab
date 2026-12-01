from __future__ import annotations

import importlib.util
from pathlib import Path
from typing import Any, Dict, List, Optional

import librosa
import numpy as np
import soundfile as sf


def is_rubberband_available() -> bool:
    return importlib.util.find_spec("pyrubberband") is not None


def _signed_semitone_diff(tonic_a: int, tonic_b: int) -> int:
    diff = (tonic_a - tonic_b) % 12
    if diff > 6:
        diff -= 12
    return diff


def render_experimental_remix(
    vocal_audio_path: Path,
    inst_audio_path: Path,
    has_real_stems: bool,
    vocal_features: Dict[str, Any],
    inst_features: Dict[str, Any],
    out_wav: Path,
    vocal_start_sec: float = 0.0,
    vocal_end_sec: Optional[float] = None,
    inst_start_sec: Optional[float] = None,
    inst_end_sec: Optional[float] = None,
    duration_sec: float = 16.0,
    semitone_shift_override: Optional[int] = None,
    aligned_chords: Optional[List[Dict[str, Any]]] = None,
    force_incompatible: bool = False,
) -> Dict[str, Any]:
    """
    Renders a 10-20s cross-version experimental phrase mix ONLY when real Demucs
    vocal & instrumental stems exist, using aligned phrase timestamps and local
    harmonic compatibility checking. Never mixes two unseparated full tracks.
    """
    if not has_real_stems:
        return {
            "status": "stems_required",
            "compatible": False,
            "semitoneShift": 0,
            "tempoRatio": 1.0,
            "warnings": [
                "Demucs vocal and instrumental stems are required for cross-version remixing. Never mix two full unseparated tracks."
            ],
            "engine": "none",
            "message": "Run Demucs stem separation on both tracks before creating a cross-version phrase remix.",
        }

    v_start = max(0.0, float(vocal_start_sec))
    v_dur = (
        max(6.0, min(22.0, float(vocal_end_sec) - v_start))
        if vocal_end_sec is not None
        else max(6.0, min(22.0, float(duration_sec)))
    )

    i_start = max(0.0, float(inst_start_sec)) if inst_start_sec is not None else v_start
    i_dur = (
        max(6.0, min(24.0, float(inst_end_sec) - i_start))
        if inst_end_sec is not None
        else v_dur
    )

    # Prefer alignment-derived transposition over raw global Krumhansl key diff
    if semitone_shift_override is not None:
        semitone_shift = int(semitone_shift_override)
    else:
        semitone_shift = _signed_semitone_diff(
            int(vocal_features["tonicSemitone"]),
            int(inst_features["tonicSemitone"]),
        )

    # Local phrase tempo ratio from matched segment durations if available, else canonical BPM ratio
    bpm_v = max(40.0, float(vocal_features["bpm"]))
    bpm_i = max(40.0, float(inst_features["bpm"]))
    if inst_end_sec is not None and vocal_end_sec is not None and v_dur > 4.0 and i_dur > 4.0:
        # To make instrumental duration i_dur fit vocal duration v_dur: rate = i_dur / v_dur
        tempo_ratio = i_dur / v_dur
    else:
        tempo_ratio = bpm_v / bpm_i

    # Check local chord compatibility inside the selected phrase window
    local_chord_match: Optional[float] = None
    if aligned_chords:
        local = [
            c
            for c in aligned_chords
            if (c.get("startA", 0) >= v_start - 2.0 and c.get("endA", 0) <= v_start + v_dur + 2.0)
            or (c.get("startB", 0) >= v_start - 2.0 and c.get("endB", 0) <= v_start + v_dur + 2.0)
        ]
        if local:
            local_chord_match = round(sum(1.0 for c in local if c.get("rootMatch")) / len(local), 3)

    warnings: List[str] = []
    compatible = True
    if abs(semitone_shift) > 6:
        compatible = False
        warnings.append(f"Large pitch shift ({semitone_shift:+d} semitones) degrades instrumental timbre.")
    if not (0.78 <= tempo_ratio <= 1.28):
        compatible = False
        warnings.append(f"Large tempo stretch ratio ({tempo_ratio:.2f}x) risks rhythmic artifacts.")
    if local_chord_match is not None and local_chord_match < 0.50:
        compatible = False
        warnings.append(f"Local phrase chord root match is only {local_chord_match*100:.0f}%; accompaniment harmony may clash with vocals.")

    if not compatible and not force_incompatible:
        return {
            "status": "incompatible",
            "compatible": False,
            "semitoneShift": semitone_shift,
            "tempoRatio": round(tempo_ratio, 3),
            "localChordMatch": local_chord_match,
            "warnings": warnings,
            "engine": "none",
            "message": "Selected phrase shows pitch, tempo, or local chord incompatibility. Adjust phrase anchors or force experimental preview.",
        }

    sr = 44100
    vox, _ = librosa.load(str(vocal_audio_path), sr=sr, mono=False, offset=v_start, duration=v_dur)
    inst, _ = librosa.load(str(inst_audio_path), sr=sr, mono=False, offset=i_start, duration=i_dur + 0.25)

    if vox.ndim == 1:
        vox = np.vstack([vox, vox])
    if inst.ndim == 1:
        inst = np.vstack([inst, inst])

    used_engine = "librosa"
    if is_rubberband_available():
        try:
            import pyrubberband as pyrb

            inst_t = inst.T
            if abs(semitone_shift) > 0:
                inst_t = pyrb.pitch_shift(inst_t, sr, semitone_shift)
            if abs(tempo_ratio - 1.0) > 0.008:
                inst_t = pyrb.time_stretch(inst_t, sr, tempo_ratio)
            inst_proc = inst_t.T
            used_engine = "rubberband"
        except Exception:
            inst_proc = inst
    else:
        inst_proc = inst

    if used_engine == "librosa":
        if abs(semitone_shift) > 0:
            inst_proc = np.vstack([librosa.effects.pitch_shift(ch, sr=sr, n_steps=semitone_shift) for ch in inst_proc])
        if abs(tempo_ratio - 1.0) > 0.008:
            inst_proc = np.vstack([librosa.effects.time_stretch(ch, rate=tempo_ratio) for ch in inst_proc])

    min_len = min(vox.shape[1], inst_proc.shape[1])
    mix = 0.94 * vox[:, :min_len] + 0.72 * inst_proc[:, :min_len]
    # Gentle 40ms fade-in/out to prevent clicks
    fade = min(int(0.04 * sr), min_len // 4)
    if fade > 0:
        ramp = np.linspace(0.0, 1.0, fade)
        mix[:, :fade] *= ramp
        mix[:, -fade:] *= ramp[::-1]

    peak = float(np.max(np.abs(mix)))
    if peak > 0.96:
        mix = mix * (0.96 / peak)

    out_wav.parent.mkdir(parents=True, exist_ok=True)
    sf.write(str(out_wav), mix.T, sr, subtype="PCM_16")

    return {
        "status": "ready",
        "compatible": compatible,
        "semitoneShift": semitone_shift,
        "tempoRatio": round(tempo_ratio, 3),
        "localChordMatch": local_chord_match,
        "vocalWindow": [round(v_start, 2), round(v_start + min_len / sr, 2)],
        "instWindow": [round(i_start, 2), round(i_start + i_dur, 2)],
        "warnings": warnings,
        "engine": used_engine,
        "durationSec": round(min_len / sr, 3),
        "usedSeparatedStems": True,
        "message": f"Experimental aligned phrase mix rendered via {used_engine} ({semitone_shift:+d} st, {tempo_ratio:.2f}x).",
    }
