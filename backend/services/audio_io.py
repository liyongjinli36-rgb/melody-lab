from __future__ import annotations

import hashlib
import shutil
import subprocess
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
import soundfile as sf
from mutagen import File as MutagenFile

ALLOWED_EXTENSIONS = {".mp3", ".wav", ".flac", ".m4a"}


def resolve_ffmpeg_exe() -> Optional[str]:
    sys_ffmpeg = shutil.which("ffmpeg")
    if sys_ffmpeg:
        return sys_ffmpeg
    try:
        import imageio_ffmpeg

        exe = imageio_ffmpeg.get_ffmpeg_exe()
        if exe and Path(exe).exists():
            return exe
    except Exception:
        pass
    return None


def compute_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def transcode_to_working_wav(src_path: Path, dst_wav: Path) -> None:
    ffmpeg = resolve_ffmpeg_exe()
    if ffmpeg:
        cmd = [
            ffmpeg,
            "-y",
            "-v",
            "error",
            "-i",
            str(src_path),
            "-vn",
            "-acodec",
            "pcm_s16le",
            "-ar",
            "44100",
            "-ac",
            "2",
            str(dst_wav),
        ]
        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode == 0 and dst_wav.exists() and dst_wav.stat().st_size > 44:
            return
        raise ValueError(f"FFmpeg failed to decode audio file: {res.stderr.strip() or 'invalid audio stream'}")

    # macOS afconvert fallback if ffmpeg binary unavailable
    afconvert = shutil.which("afconvert")
    if afconvert:
        cmd = [afconvert, "-f", "WAVE", "-d", "LEI16@44100", str(src_path), str(dst_wav)]
        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode == 0 and dst_wav.exists():
            return

    # Direct soundfile fallback (WAV/FLAC)
    data, sr = sf.read(str(src_path), always_2d=True)
    sf.write(str(dst_wav), data, sr, subtype="PCM_16")


def extract_metadata_and_cover(audio_path: Path, cover_out_dir: Path) -> Dict[str, object]:
    title = audio_path.stem
    artist = "Unknown Artist"
    language = "Unknown"
    cover_path: Optional[Path] = None

    try:
        mf = MutagenFile(str(audio_path))
        if mf is not None:
            tags = mf.tags or {}
            # ID3 / MP4 / FLAC tag helpers
            for key in ("TIT2", "title", "\xa9nam"):
                if key in tags and tags[key]:
                    val = tags[key]
                    title = str(val.text[0] if hasattr(val, "text") else val[0] if isinstance(val, list) else val)
                    break
            for key in ("TPE1", "artist", "\xa9ART"):
                if key in tags and tags[key]:
                    val = tags[key]
                    artist = str(val.text[0] if hasattr(val, "text") else val[0] if isinstance(val, list) else val)
                    break

            # Extract embedded cover art
            raw_cover: Optional[bytes] = None
            cover_ext = ".jpg"
            # ID3 APIC
            for k in list(tags.keys()):
                if str(k).startswith("APIC"):
                    pic = tags[k]
                    raw_cover = pic.data
                    if "png" in getattr(pic, "mime", "").lower():
                        cover_ext = ".png"
                    break
            # MP4 covr
            if raw_cover is None and "covr" in tags and tags["covr"]:
                raw_cover = bytes(tags["covr"][0])
            # FLAC pictures
            if raw_cover is None and hasattr(mf, "pictures") and mf.pictures:
                pic = mf.pictures[0]
                raw_cover = pic.data
                if "png" in getattr(pic, "mime", "").lower():
                    cover_ext = ".png"

            if raw_cover:
                cover_path = cover_out_dir / f"cover{cover_ext}"
                cover_path.write_bytes(raw_cover)
    except Exception:
        pass

    return {
        "title": title.strip() or audio_path.stem,
        "artist": artist.strip() or "Unknown Artist",
        "language": language,
        "coverPath": cover_path,
    }


def compute_waveform_peaks(wav_path: Path, num_bins: int = 220) -> Tuple[List[float], float, int, int]:
    info = sf.info(str(wav_path))
    duration = float(info.duration)
    sr = int(info.samplerate)
    channels = int(info.channels)
    if duration <= 0.05:
        raise ValueError("Audio duration is too short or empty.")

    data, _ = sf.read(str(wav_path), dtype="float32", always_2d=True)
    mono = np.mean(data, axis=1)
    n = len(mono)
    block = max(1, n // num_bins)
    peaks: List[float] = []
    for i in range(num_bins):
        start = i * block
        end = min(n, start + block)
        if start >= n:
            peaks.append(0.0)
            continue
        rms = float(np.sqrt(np.mean(np.square(mono[start:end]))))
        peaks.append(rms)

    max_rms = max(peaks) if peaks else 1.0
    if max_rms > 1e-6:
        peaks = [round(min(1.0, p / max_rms), 4) for p in peaks]
    return peaks, round(duration, 3), sr, channels
