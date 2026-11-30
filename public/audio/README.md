# Local Audio Assets Directory

By default, commercial recordings and experimental reconstructions are **not** bundled into public deployments for copyright compliance.

Instead, the web application runs out-of-the-box with a deterministic **Synthesized Studio Reference** rendered in-browser via `OfflineAudioContext`, and automatically switches to real audio files whenever you place them here for local classroom demonstration and update `data/songs/songs.json` (`audio.sourceType = "verified_local"`).

## Expected Local File Layout

```
public/audio/
├── jp/
│   ├── full.mp3            # 近藤真彦《夕焼けの歌》Full Recording
│   ├── vocals.wav          # Demucs isolated vocals
│   ├── drums.wav           # Demucs isolated drums
│   ├── bass.wav            # Demucs isolated bass
│   ├── other.wav           # Demucs isolated other instruments
│   └── instrumental.wav    # Combined non-vocal accompaniment
├── pc/
│   ├── full.mp3            # 陈慧娴《千千闕歌》Full Recording
│   ├── vocals.wav
│   ├── drums.wav
│   ├── bass.wav
│   ├── other.wav
│   └── instrumental.wav
├── am/
│   ├── full.mp3            # 梅艳芳《夕陽之歌》Full Recording
│   ├── vocals.wav
│   ├── drums.wav
│   ├── bass.wav
│   ├── other.wav
│   └── instrumental.wav
├── shared/
│   └── melody_ref.wav      # Unified key- & tempo-normalized shared melody reference
└── reconstruction/
    └── jp_inst_pc_vox.wav  # Optional offline-rendered experimental mix (Stage 1/2)
```

See `scripts/audio_processing/README.md` for automated stem separation, pitch/time alignment, and manifest export.
