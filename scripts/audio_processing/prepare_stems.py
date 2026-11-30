#!/usr/bin/env python3
"""
Offline Demucs stem separation, LUFS loudness normalization, and cross-version
time/pitch alignment exporter for Melody / Identity Research Lab.

Usage:
  python prepare_stems.py --jp raw/jp.mp3 --pc raw/pc.mp3 --am raw/am.mp3 --out-audio public/audio
"""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path
from typing import Dict, Tuple

import librosa
import numpy as np
import pyloudnorm as ln
import soundfile as sf


TARGET_SR = 44100
TARGET_LUFS = -14.0


def normalize_lufs(audio: np.ndarray, sr: int, target_lufs: float = TARGET_LUFS) -> np.ndarray:
    meter = ln.Meter(sr)
    loudness = meter.integrated_loudness(audio)
    if np.isfinite(loudness):
        audio = ln.normalize.loudness(audio, loudness, target_lufs)
    peak = np.max(np.abs(audio))
    if peak > 0.98:
        audio = audio * (0.98 / peak)
    return audio


def run_demucs(input_file: Path, temp_dir: Path) -> Path:
    cmd = [
        "demucs",
        "-n",
        "htdemucs",
        "-o",
        str(temp_dir),
        str(input_file),
    ]
    subprocess.run(cmd, check=True)
    return temp_dir / "htdemucs" / input_file.stem


def slice_and_save(
    src_wav: Path,
    dst_wav: Path,
    start_sec: float | None = None,
    end_sec: float | None = None,
) -> Tuple[np.ndarray, int]:
    y, sr = sf.read(src_wav, always_2d=True)
    if sr != TARGET_SR:
        y = librosa.resample(y.T, orig_sr=sr, target_sr=TARGET_SR).T
        sr = TARGET_SR
    if start_sec is not None and end_sec is not None:
        s_idx = max(0, int(start_sec * sr))
        e_idx = min(len(y), int(end_sec * sr))
        y = y[s_idx:e_idx]
    y = normalize_lufs(y, sr)
    dst_wav.parent.mkdir(parents=True, exist_ok=True)
    sf.write(dst_wav, y, sr, subtype="PCM_16")
    return y, sr


def build_reconstruction_mix(
    jp_inst_path: Path,
    pc_vox_path: Path,
    out_path: Path,
    semitone_shift: float = 1.0,
    tempo_ratio: float = 76.0 / 74.0,
) -> Dict[str, float]:
    """
    Stage 1/2 offline experimental reconstruction:
    Shifts JP instrumental (+1 semitone G -> Ab, time-stretched 74 -> 76 BPM)
    to preserve Priscilla Chan's original Cantonese vocal timbre without vocal artifacts.
    """
    inst, sr = librosa.load(jp_inst_path, sr=TARGET_SR, mono=False)
    vox, _ = librosa.load(pc_vox_path, sr=TARGET_SR, mono=False)

    if inst.ndim == 1:
        inst = np.vstack([inst, inst])
    if vox.ndim == 1:
        vox = np.vstack([vox, vox])

    inst_shifted = np.vstack([
        librosa.effects.pitch_shift(ch, sr=sr, n_steps=semitone_shift) for ch in inst
    ])
    inst_aligned = np.vstack([
        librosa.effects.time_stretch(ch, rate=tempo_ratio) for ch in inst_shifted
    ])

    min_len = min(inst_aligned.shape[1], vox.shape[1])
    mix = 0.72 * inst_aligned[:, :min_len] + 0.92 * vox[:, :min_len]
    mix = normalize_lufs(mix.T, sr)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sf.write(out_path, mix, sr, subtype="PCM_16")

    return {
        "semitoneShiftOnInstrumental": semitone_shift,
        "tempoRatio": tempo_ratio,
        "durationSec": round(min_len / sr, 3),
        "targetLufs": TARGET_LUFS,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Prepare Demucs stems and aligned clips.")
    parser.add_argument("--jp", type=Path, required=True)
    parser.add_argument("--pc", type=Path, required=True)
    parser.add_argument("--am", type=Path, required=True)
    parser.add_argument("--out-audio", type=Path, default=Path("public/audio"))
    parser.add_argument("--chorus-window", type=float, nargs=2, default=None, help="Optional start end seconds")
    args = parser.parse_args()

    temp_dir = Path(".demucs_tmp")
    songs = {"jp": args.jp, "pc": args.pc, "am": args.am}
    manifest: Dict[str, dict] = {}

    win_start, win_end = (args.chorus_window[0], args.chorus_window[1]) if args.chorus_window else (None, None)

    for song_id, raw_path in songs.items():
        stem_dir = run_demucs(raw_path, temp_dir)
        out_song_dir = args.out_audio / song_id
        out_song_dir.mkdir(parents=True, exist_ok=True)

        slice_and_save(raw_path, out_song_dir / "full.wav", win_start, win_end)

        stems_data = {}
        for stem_name in ["vocals", "drums", "bass", "other"]:
            y, sr = slice_and_save(stem_dir / f"{stem_name}.wav", out_song_dir / f"{stem_name}.wav", win_start, win_end)
            stems_data[stem_name] = y

        inst = stems_data["drums"] + stems_data["bass"] + stems_data["other"]
        inst = normalize_lufs(inst, sr)
        sf.write(out_song_dir / "instrumental.wav", inst, sr, subtype="PCM_16")

        manifest[song_id] = {
            "sourceType": "verified_local",
            "durationSec": round(len(inst) / sr, 3),
        }

    recon_meta = build_reconstruction_mix(
        args.out_audio / "jp" / "instrumental.wav",
        args.out_audio / "pc" / "vocals.wav",
        args.out_audio / "reconstruction" / "jp_inst_pc_vox.wav",
    )
    manifest["reconstruction"] = recon_meta

    (args.out_audio / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print("Stem separation and normalization complete ->", args.out_audio / "manifest.json")


if __name__ == "__main__":
    main()
