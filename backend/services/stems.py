from __future__ import annotations

import importlib.util
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Dict, Tuple

import numpy as np
import soundfile as sf


def detect_compute_device() -> str:
    try:
        import torch

        if torch.cuda.is_available():
            return "cuda"
        if hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
            return "mps"
    except Exception:
        pass
    return "cpu"


def is_demucs_available() -> bool:
    return importlib.util.find_spec("demucs") is not None


def separate_stems(working_wav: Path, stems_dir: Path) -> Dict[str, object]:
    """
    Runs real Demucs (htdemucs) 4-stem separation and sums non-vocal stems into instrumental.wav.
    If Demucs is not installed, returns unavailable status with setup instructions.
    Never fakes separation with EQ filtering.
    """
    if not is_demucs_available():
        return {
            "status": "unavailable",
            "device": detect_compute_device(),
            "stems": ["original", "working"],
            "message": (
                "Demucs is not installed in the backend virtualenv. "
                "Install optional models with: .venv/bin/pip install -r backend/requirements-optional.txt"
            ),
        }

    device = detect_compute_device()
    tmp_out = stems_dir / "_demucs_tmp"
    tmp_out.mkdir(parents=True, exist_ok=True)
    stems_dir.mkdir(parents=True, exist_ok=True)

    cmd = [
        sys.executable,
        "-m",
        "demucs",
        "-n",
        "htdemucs",
        "-d",
        device,
        "-o",
        str(tmp_out),
        str(working_wav),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0 and device != "cpu":
        # Automatic CPU fallback if MPS/CUDA fails on specific ops
        device = "cpu"
        cmd[cmd.index("-d") + 1] = "cpu"
        proc = subprocess.run(cmd, capture_output=True, text=True)

    if proc.returncode != 0:
        shutil.rmtree(tmp_out, ignore_errors=True)
        return {
            "status": "failed",
            "device": device,
            "stems": ["original", "working"],
            "message": f"Demucs separation failed: {proc.stderr.strip()[-400:]}",
        }

    model_dir = tmp_out / "htdemucs" / working_wav.stem
    stem_files: Dict[str, Tuple[np.ndarray, int]] = {}
    for name in ("vocals", "drums", "bass", "other"):
        src = model_dir / f"{name}.wav"
        dst = stems_dir / f"{name}.wav"
        if not src.exists():
            shutil.rmtree(tmp_out, ignore_errors=True)
            return {
                "status": "failed",
                "device": device,
                "stems": ["original", "working"],
                "message": f"Missing separated stem '{name}.wav' from Demucs output.",
            }
        shutil.move(str(src), str(dst))
        audio, sr = sf.read(str(dst), dtype="float32", always_2d=True)
        stem_files[name] = (audio, sr)

    # Instrumental is strictly reconstructed by summing non-vocal Demucs stems
    drums, sr = stem_files["drums"]
    bass, _ = stem_files["bass"]
    other, _ = stem_files["other"]
    min_len = min(len(drums), len(bass), len(other))
    inst = drums[:min_len] + bass[:min_len] + other[:min_len]
    peak = float(np.max(np.abs(inst)))
    if peak > 0.98:
        inst = inst * (0.98 / peak)
    sf.write(str(stems_dir / "instrumental.wav"), inst, sr, subtype="PCM_16")

    shutil.rmtree(tmp_out, ignore_errors=True)
    return {
        "status": "ready",
        "device": device,
        "stems": ["original", "working", "vocals", "drums", "bass", "other", "instrumental"],
        "message": f"Separated via Demucs (htdemucs) on {device.upper()}",
    }
