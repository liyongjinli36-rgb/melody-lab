from __future__ import annotations

import importlib.util
import shutil
import threading
import time
from pathlib import Path
from typing import Callable, Dict, Optional

import numpy as np
import soundfile as sf

from backend.config import CACHE_DIR

_MODEL_LOCK = threading.Lock()
_CACHED_MODEL = None
_CACHED_DEVICE = None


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


def _get_cached_model(device: str):
    global _CACHED_MODEL, _CACHED_DEVICE
    from demucs.pretrained import get_model

    with _MODEL_LOCK:
        if _CACHED_MODEL is None:
            model = get_model("htdemucs")
            model.eval()
            _CACHED_MODEL = model
        if _CACHED_DEVICE != device:
            _CACHED_MODEL.to(device)
            _CACHED_DEVICE = device
        return _CACHED_MODEL


ProgressCallback = Callable[[float, float, float, float, int, int, str], None]


def separate_stems(
    working_wav: Path,
    stems_dir: Path,
    file_hash: Optional[str] = None,
    progress_cb: Optional[ProgressCallback] = None,
    cancel_event: Optional[threading.Event] = None,
) -> Dict[str, object]:
    """
    Runs real Demucs (htdemucs) 4-stem separation in 20s context-padded chunks
    with live progress callbacks, cancel support, model singleton caching, and
    SHA-256 stem disk caching. Never fakes separation with EQ.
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

    stems_dir.mkdir(parents=True, exist_ok=True)
    device = detect_compute_device()

    # Check SHA-256 stem cache first
    if file_hash:
        cache_stem_dir = CACHE_DIR / f"stems_{file_hash}"
        required = ("vocals.wav", "drums.wav", "bass.wav", "other.wav", "instrumental.wav")
        if cache_stem_dir.exists() and all((cache_stem_dir / fn).exists() for fn in required):
            for fn in required:
                shutil.copy2(cache_stem_dir / fn, stems_dir / fn)
            info = sf.info(str(working_wav))
            if progress_cb:
                progress_cb(1.0, info.duration, info.duration, 99.0, 1, 1, device)
            return {
                "status": "ready",
                "device": device,
                "cacheHit": True,
                "stems": ["original", "working", "vocals", "drums", "bass", "other", "instrumental"],
                "message": "Loaded separated stems from SHA-256 cache",
            }

    import torch
    from demucs.apply import apply_model

    try:
        audio_np, sr = sf.read(str(working_wav), dtype="float32", always_2d=True)
        if audio_np.shape[1] == 1:
            audio_np = np.repeat(audio_np, 2, axis=1)
        elif audio_np.shape[1] > 2:
            audio_np = audio_np[:, :2]

        model = _get_cached_model(device)
        if sr != model.samplerate:
            import librosa

            audio_np = np.vstack(
                [librosa.resample(audio_np[:, ch], orig_sr=sr, target_sr=model.samplerate) for ch in range(2)]
            ).T
            sr = model.samplerate

        total_samples = audio_np.shape[0]
        total_sec = total_samples / sr
        chunk_samples = int(20.0 * sr)
        pad_samples = int(0.5 * sr)
        total_chunks = max(1, int(np.ceil(total_samples / chunk_samples)))

        out_sources = np.zeros((len(model.sources), total_samples, 2), dtype=np.float32)
        t_start = time.monotonic()

        for c_idx in range(total_chunks):
            if cancel_event and cancel_event.is_set():
                return {
                    "status": "cancelled",
                    "device": device,
                    "stems": ["original", "working"],
                    "message": "Demucs separation cancelled.",
                }

            core_start = c_idx * chunk_samples
            core_end = min(total_samples, core_start + chunk_samples)
            win_start = max(0, core_start - pad_samples)
            win_end = min(total_samples, core_end + pad_samples)

            seg = audio_np[win_start:win_end]
            wav_tensor = torch.from_numpy(seg.T.copy()).unsqueeze(0)  # (1, 2, L)
            ref = wav_tensor.mean(0)
            std = ref.std() + 1e-8
            wav_norm = (wav_tensor - ref.mean()) / std

            try:
                model = _get_cached_model(device)
                with torch.no_grad():
                    est = apply_model(
                        model,
                        wav_norm.to(device),
                        device=device,
                        shifts=0,
                        split=True,
                        overlap=0.1,
                        progress=False,
                    )[0]
            except Exception:
                if device == "cpu":
                    raise
                device = "cpu"
                model = _get_cached_model("cpu")
                with torch.no_grad():
                    est = apply_model(
                        model,
                        wav_norm.to("cpu"),
                        device="cpu",
                        shifts=0,
                        split=True,
                        overlap=0.1,
                        progress=False,
                    )[0]

            est = (est * std + ref.mean()).cpu().numpy()  # (4, 2, L)
            trim_left = core_start - win_start
            trim_right = trim_left + (core_end - core_start)
            for s_idx in range(len(model.sources)):
                out_sources[s_idx, core_start:core_end, :] = est[s_idx, :, trim_left:trim_right].T

            processed_sec = core_end / sr
            elapsed = max(0.05, time.monotonic() - t_start)
            speed_x = processed_sec / elapsed
            if progress_cb:
                progress_cb(
                    processed_sec / max(0.01, total_sec),
                    processed_sec,
                    total_sec,
                    speed_x,
                    c_idx + 1,
                    total_chunks,
                    device,
                )

        stem_map: Dict[str, np.ndarray] = {}
        for idx, name in enumerate(model.sources):
            stem_audio = np.clip(out_sources[idx], -1.0, 1.0)
            sf.write(str(stems_dir / f"{name}.wav"), stem_audio, sr, subtype="PCM_16")
            stem_map[name] = stem_audio

        inst = stem_map["drums"] + stem_map["bass"] + stem_map["other"]
        peak = float(np.max(np.abs(inst)))
        if peak > 0.98:
            inst = inst * (0.98 / peak)
        sf.write(str(stems_dir / "instrumental.wav"), inst, sr, subtype="PCM_16")

        if file_hash:
            cache_stem_dir = CACHE_DIR / f"stems_{file_hash}"
            cache_stem_dir.mkdir(parents=True, exist_ok=True)
            for fn in ("vocals.wav", "drums.wav", "bass.wav", "other.wav", "instrumental.wav"):
                shutil.copy2(stems_dir / fn, cache_stem_dir / fn)

        return {
            "status": "ready",
            "device": device,
            "cacheHit": False,
            "stems": ["original", "working", "vocals", "drums", "bass", "other", "instrumental"],
            "message": f"Separated via Demucs (htdemucs) on {device.upper()}",
        }
    except Exception as exc:
        return {
            "status": "failed",
            "device": device,
            "stems": ["original", "working"],
            "message": f"Demucs separation failed: {exc}",
        }
