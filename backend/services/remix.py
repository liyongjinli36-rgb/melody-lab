from __future__ import annotations

import importlib.util
from pathlib import Path
from typing import Any, Dict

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
    vocal_features: Dict[str, Any],
    inst_features: Dict[str, Any],
    out_wav: Path,
    start_sec: float = 0.0,
    duration_sec: float = 16.0,
    force_incompatible: bool = False,
) -> Dict[str, Any]:
    """
    Renders a 10-20s cross-version experimental phrase mix by shifting/stretching
    the instrumental stem to match the vocal track's tonic and tempo.
    Explicitly reports incompatibility when key/tempo mismatch is excessive.
    """
    duration_sec = max(5.0, min(22.0, float(duration_sec)))

    semitone_shift = _signed_semitone_diff(
        int(vocal_features["tonicSemitone"]),
        int(inst_features["tonicSemitone"]),
    )
    bpm_v = max(40.0, float(vocal_features["bpm"]))
    bpm_i = max(40.0, float(inst_features["bpm"]))
    tempo_ratio = bpm_v / bpm_i

    mode_match = vocal_features.get("mode") == inst_features.get("mode")
    compatible = abs(semitone_shift) <= 5 and 0.80 <= tempo_ratio <= 1.25 and mode_match

    warnings = []
    if not mode_match:
        warnings.append(
            f"Mode mismatch ({vocal_features.get('mode')} vocal vs {inst_features.get('mode')} instrumental)."
        )
    if abs(semitone_shift) > 5:
        warnings.append(f"Large pitch shift required ({semitone_shift:+d} semitones), which can degrade instrumental fidelity.")
    if not (0.80 <= tempo_ratio <= 1.25):
        warnings.append(f"Large tempo ratio ({tempo_ratio:.2f}x) between {bpm_v:.1f} BPM and {bpm_i:.1f} BPM.")

    if not compatible and not force_incompatible:
        return {
            "status": "incompatible",
            "compatible": False,
            "semitoneShift": semitone_shift,
            "tempoRatio": round(tempo_ratio, 3),
            "warnings": warnings,
            "engine": "none",
            "message": "Tracks are harmonically or rhythmically incompatible for clean cross-mixing. Use individual stem players or force experimental render.",
        }

    sr = 44100
    vox, _ = librosa.load(str(vocal_audio_path), sr=sr, mono=False, offset=max(0.0, start_sec), duration=duration_sec)
    # Load slightly longer instrumental slice to accommodate time stretching
    inst, _ = librosa.load(
        str(inst_audio_path),
        sr=sr,
        mono=False,
        offset=max(0.0, start_sec),
        duration=duration_sec * max(1.0, tempo_ratio) + 2.0,
    )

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
            if abs(tempo_ratio - 1.0) > 0.01:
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
        if abs(tempo_ratio - 1.0) > 0.01:
            inst_proc = np.vstack([librosa.effects.time_stretch(ch, rate=tempo_ratio) for ch in inst_proc])

    min_len = min(vox.shape[1], inst_proc.shape[1])
    mix = 0.92 * vox[:, :min_len] + 0.72 * inst_proc[:, :min_len]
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
        "warnings": warnings,
        "engine": used_engine,
        "durationSec": round(min_len / sr, 3),
        "message": f"Experimental phrase mix rendered via {used_engine} ({semitone_shift:+d} st, {tempo_ratio:.2f}x).",
    }
