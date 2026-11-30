# Offline Audio Processing & Music Information Retrieval (MIR) Pipeline

Complex source separation, F0 pitch tracking, key/BPM estimation, and cross-version alignment run **offline in Python**, exporting structured JSON into `/data/` and separated stems into `/public/audio/`. The React frontend reads these outputs directly without running heavy ML models in the browser.

## 1. Setup

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r scripts/audio_processing/requirements.txt
```

## 2. Stem Separation, Normalization & Reconstruction Preparation

Place full legal local recordings (for classroom demo only) in a private directory (e.g. `raw_audio/jp.mp3`, `raw_audio/pc.mp3`, `raw_audio/am.mp3`), then run:

```bash
python scripts/audio_processing/prepare_stems.py \
  --jp raw_audio/jp.mp3 \
  --pc raw_audio/pc.mp3 \
  --am raw_audio/am.mp3 \
  --out-audio public/audio \
  --chorus-window 60 76
```

This script performs:
1. **Demucs (`htdemucs`)** 4-stem separation (`vocals.wav`, `drums.wav`, `bass.wav`, `other.wav`) + `instrumental.wav` mixdown.
2. **LUFS Loudness Normalization** (`-14.0 LUFS` via `pyloudnorm`) so A/B/C comparisons are never skewed by 1989 vs remaster loudness bias.
3. **Stage-1/2 Reconstruction Pre-render**: Time-stretches & pitch-shifts JP instrumental to match PC's key (+1 semitone) and tempo (`74 -> 76 BPM`), exporting `public/audio/reconstruction/jp_inst_pc_vox.wav` with harmonic compatibility metadata.

## 3. Quantitative MIR Analysis

```bash
python scripts/music_analysis/analyze_songs.py \
  --audio-dir public/audio \
  --data-dir data
```

Outputs verified acoustic telemetry into `data/analysis/similarity.json`, `data/analysis/harmony.json`, and `data/analysis/arrangement.json` and flips `dataStatus` from `"demo"` to `"verified"`.
