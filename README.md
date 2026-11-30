# Does a Melody Have a Nationality? — *One Melody, Three Songs, Two Cultures*

**HKUST(GZ) UCUG 2603 · East Asian Popular Music Final Project**  
Interactive Music Research Laboratory examining the 1989 transnational journey of a single ballad melody across Japan and Hong Kong:

- **近藤真彦《夕焼けの歌》** (*Yūyake no Uta*, CBS/Sony, Feb 1989) — Steel Blue (`#6189A8`)
- **陳慧嫻《千千闕歌》** (*Cin1 Cin1 Kyut3 Go1*, PolyGram HK, Jul 1989) — Jade Green (`#56927A`)
- **梅艷芳《夕陽之歌》** (*Zik6 Joeng4 Zi1 Go1*, Capital Artists HK, Sep 1989) — Amber Orange (`#C8844B`)

---

## 1. Key Capabilities & Research Modules

| Chapter | Focus | Key Interactive Features |
|---|---|---|
| **01 · Prologue** | Blind Entry & Research Question | Unlabeled melody stimulus, blind origin choice (`Japanese / Hong Kong / Other / Cannot Determine`), archival sleeve reveal |
| **02 · Music Genealogy** | Transnational Lineage | Interactive SVG adaptation tree, verified archival credits & sources, 1970s–1990s Japan–HK pop exchange timeline |
| **03 · Listening Lab** | Comparative Studio Player | 3-version A/B/C player (Original vs. Aligned Mode), 4×3 Layer Matrix, 5-track DAW (Mute/Solo/Faders) with real computed PCM waveforms |
| **04 · Music Forensics** | Quantitative & Linguistic Analysis | 7-dimension similarity radar & matrix (never artificially aggregated) with full methodology drawer, Piano Roll F0 overlay, interactive chord progression + Chroma heatmap, parallel lyrics, **Cantonese Chao Tone–Melody Mapping** |
| **05 · Reconstruction Lab** | Cross-Version Mixing | Recombine Vocals × Instrumental × Shared Melody Reference (Core preset: **JP Instrumental + Priscilla Chan Cantonese Vocals**), A/B toggle, alignment telemetry |
| **06 · Research & Culture** | Empirical Survey & Scholarship | Randomized anonymous blind listening survey (`localStorage` + JSON/CSV export), honest empty-state findings + opt-in demo preview, Hoi Yan Yau cultural essays, bibliography & contribution matrix |

Plus: **Bilingual EN / 简体中文 switcher**, **Classroom Presentation Mode** (`P` key or top button, with 6 timed presenter cues and fullscreen), and **Global Keyboard Shortcuts** (`Space` play/pause, `1/2/3` switch A/B/C, `L` loop, `←/→` seek).

---

## 2. Quick Start (Development & Build)

```bash
# Install dependencies
npm install

# Type-check & run local dev server
npm run typecheck
npm run dev

# Build static production bundle into dist/
npm run build
npm run preview
```

Static deployment works directly on Vercel, Netlify, GitHub Pages, or Cloudflare Pages (`npm run build` -> `dist/`).

---

## 3. Data Provenance & Integrity Design

This lab strictly separates **verified archival records**, **synthesized studio audio references**, **demo analytical placeholders**, and **live local survey data**:

- **Zero fake waveforms**: All waveform displays (`WaveformCanvas`) and VU meters (`VUMeter`) are computed directly from rendered or decoded Web Audio `AudioBuffer` PCM samples and real-time `AnalyserNode` readings.
- **Zero fabricated survey results**: `Chapter 06` starts at `N = 0` (`AWAITING DATA`) until real responses are submitted in-browser or the user explicitly toggles the labeled *Demo Sample Preview*.
- **Copyright-safe default**: Commercial recordings are not bundled publicly. Out-of-the-box, `src/audio/synthReference.ts` deterministically synthesizes the 16-second chorus stems via `OfflineAudioContext` so every playback feature works immediately for testing and presentation.

---

## 4. Integrating Real Local Recordings & Python MIR Outputs

For offline classroom demonstration with legally acquired local audio files:

1. Place full tracks in a private folder (outside git) and run the offline Python pipeline (`scripts/audio_processing/README.md`):
   ```bash
   python3 -m venv .venv && source .venv/bin/activate
   pip install -r scripts/audio_processing/requirements.txt

   # 1. Separate stems with Demucs, normalize LUFS, and render aligned JP+PC reconstruction
   python scripts/audio_processing/prepare_stems.py \
     --jp raw/jp.mp3 --pc raw/pc.mp3 --am raw/am.mp3 \
     --out-audio public/audio --chorus-window 60 76

   # 2. Compute DTW melodic contour, CQT chroma, and MFCC similarity into /data/analysis/
   python scripts/music_analysis/analyze_songs.py \
     --audio-dir public/audio --data-dir data
   ```
2. Update `data/songs/songs.json` (`audio.sourceType = "verified_local"`) and pass the file URLs in `AudioEngine.ts` when deploying locally—`AudioEngine` automatically prefers real local files when present and falls back to the synthesized studio reference otherwise.

---

## 5. Project Directory Structure

```
├── data/
│   ├── songs/songs.json            # Archival metadata, credits, audio manifest
│   ├── analysis/
│   │   ├── similarity.json         # 7-dimension metrics, formulas & limitations
│   │   ├── harmony.json            # Chord progressions & normalized chroma
│   │   ├── lyrics.json             # Parallel excerpts & Cantonese Chao tone mapping
│   │   └── arrangement.json        # BPM, key, vocal range, instrumentation
│   ├── alignment/phrases.json      # Phrase anchors & Piano Roll notes
│   ├── research/                   # Timeline, survey stimuli & cultural essays
│   └── references/archive.json     # Bibliography, MIR methods & team roles
├── public/artwork/                 # Bespoke archival 1989 vinyl sleeve SVGs
├── public/audio/                   # Local classroom stem directory (git-ignored audio)
├── scripts/
│   ├── audio_processing/           # Demucs stem separation & alignment scripts
│   └── music_analysis/             # Librosa/DTW MIR analysis JSON generator
└── src/
    ├── audio/                      # Unified Web Audio engine & OfflineAudioContext synth
    ├── chapters/                   # Chapters 01–06
    ├── components/                 # Global transport, Presentation Bar, Canvas/SVG viz
    ├── i18n/                       # EN / 简体中文 dictionary & context
    └── styles/                     # Dark studio color tokens & editorial CSS
```
