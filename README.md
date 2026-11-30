# Melody Lab — Universal Dual-Song Music Analysis Platform

**HKUST(GZ) UCUG 2603 · East Asian Popular Music Final Project**  
*Universal Dual-Song Music Analysis Studio + Built-in 1989 Case Study (*《夕焼けの歌》 / 《千千闕歌》 / 《夕陽之歌》*)*

---

## 1. Information Architecture

The application provides **two primary entries**:

1. **`Music Lab`** *(Default Home — Unified Single-Page Workbench)*:
   - Upload any two (or optional third) audio files (`MP3`, `WAV`, `FLAC`, `M4A`) via drag-and-drop, automatic `mutagen` metadata & cover-art extraction, inline tag editing, and `FFmpeg` validation/transcoding (original files are preserved untouched).
   - Real PCM waveform player with instant A/B cursor toggle and loop control.
   - Progressive background analysis job pipeline (`audio_read → basic_features → optional stems → melody → harmony → similarity`) with SHA-256 + `ANALYSIS_VERSION` caching, cancel, and recompute controls.
   - Five shared in-page analysis views:
     - **Overview**: Real BPM, Key (+ Krumhansl-Schmuckler correlation confidence), Pitch Range, RMS/Dynamics, Spectral Centroid, and 7 independent similarity metrics (never collapsed into a fabricated composite score) + unrelated-song guard.
     - **Melody & Harmony**: Real pYIN F0 overlay (native MIDI & key-normalized), editable melody notes with `.mid` export, editable chord timeline + Roman numerals, and 12-bin normalized Chroma heatmap.
     - **Lyrics & Language**: Manual paste/proofread, `.txt` / `.lrc` import, optional local Whisper or consented external ASR (marked `Needs Proofreading`), and lexical overlap scoring.
     - **Stems & Mixing**: On-demand Demucs (`htdemucs`) 4-stem + instrumental separation & multi-stem playback, plus 10–20s experimental phrase remixing with key/tempo compatibility checks.
     - **Research Report**: Provenance metadata, methodological boundaries, and JSON / Markdown report export.
   - **AI Assistant**: Optional DeepSeek assistant grounded strictly in structured Python MIR JSON outputs.

2. **`Case Study`** *(Built-in UCUG 2603 Course Research)*:
   - Preserves the complete precomputed historical, musicological, linguistic (Cantonese Chao-contour Tone–Melody Mapping), cultural authenticity (Hoi Yan Yau), blind listening experiment, and archival dossier for 近藤真彦《夕焼けの歌》, 陈慧娴《千千闕歌》, and 梅艳芳《夕陽之歌》.

*(Git snapshot `f7ce705` preserves the original v1 6-chapter state prior to the v2 refactor.)*

---

## 2. Installation & Model Setup

### 2.1 Frontend (Node.js 20+)
```bash
npm install
```

### 2.2 Python MIR Backend (Python 3.9+)
Core MIR dependencies (`FastAPI`, `Librosa`, `SoundFile`, `Mutagen`, `imageio-ffmpeg`, `httpx`):
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
```

### 2.3 Optional Heavy Models (Demucs, Whisper, Rubber Band)
To enable real neural source separation, local speech-to-text, and Rubber Band time-stretching:
```bash
source .venv/bin/activate
pip install -r backend/requirements-optional.txt
```
- **Demucs (`htdemucs`)**: Downloads pretrained weights (`~80 MB`) on first run. Automatically uses **CUDA** (NVIDIA GPU) or **MPS** (Apple Silicon GPU) if available, and falls back to **CPU** gracefully.
- **OpenAI Whisper**: Downloads the `base` checkpoint on first transcription run.
- **Rubber Band**: Requires the `rubberband` CLI binary (`brew install rubberband` on macOS) alongside `pyrubberband`. If omitted, the remix engine automatically falls back to `librosa.effects.pitch_shift` / `time_stretch`.

---

## 3. Running Locally (One-Command Launch)

Run a single command in the project root—this starts both the FastAPI MIR backend (`:8000`) and the Vite frontend (`:5173`) and automatically opens your browser:

```bash
npm start
```

Press `Ctrl+C` once to stop both servers cleanly.

*(Or run them separately in two terminals if needed:)*
```bash
# Terminal 1 — FastAPI MIR Backend (:8000)
.venv/bin/uvicorn backend.main:app --reload --port 8000

# Terminal 2 — Vite Frontend (:5173)
npm run dev
```

### Production Build & Verification
```bash
# Frontend type-check & bundle
npm run typecheck
npm run build

# Automated real-audio backend end-to-end test suite
.venv/bin/python -m backend.tests.verify_pipeline
```

---

## 4. DeepSeek API Configuration (Optional)

All audio processing, MIR feature extraction, melody/chord analysis, similarity computation, and stem separation run **100% locally without any API key**.

To enable DeepSeek AI interpretation & cross-lingual lyric comparison:
- **Option A (UI)**: Click **Settings** in the top-right bar and save your key. It is written exclusively to `backend/.env.local` (git-ignored) and is **never** exposed to frontend JavaScript.
- **Option B (Env File)**: Copy `backend/.env.example` to `backend/.env.local` and fill in:
  ```env
  DEEPSEEK_API_KEY=sk-your-key-here
  DEEPSEEK_BASE_URL=https://api.deepseek.com
  DEEPSEEK_MODEL=deepseek-chat
  ```

---

## 5. Backend API & JSON Data Structure

- `GET /api/health` — Returns engine capability flags (`ffmpegAvailable`, `demucsAvailable`, `whisperAvailable`, `rubberbandAvailable`, `computeDevice`, `deepseekConfigured`).
- `POST /api/tracks/upload` — Validates & preserves original upload, converts to 44.1 kHz WAV, extracts `mutagen` metadata/cover art, and computes 220-bin RMS waveform peaks.
- `POST /api/jobs/analyze` — Launches progressive background MIR job keyed by `SHA-256 + ANALYSIS_VERSION`.
- `GET /api/jobs/{job_id}` — Returns progressive `stages[]` and partial/complete `results`:
  - `results.tracks[trackId].features`: `{ durationSec, bpm, bpmConfidence, beatTimestamps, key, tonicSemitone, mode, keyConfidence, rmsDb, dynamicRangeDb, spectralCentroidHz, mfccMean, chromaMean, sections[] }`
  - `results.tracks[trackId].melody`: `{ sourceStem, quality, voicedRatio, pitchRange, noteCount, notes[], relativeIntervals[], f0Series[] }`
  - `results.tracks[trackId].harmony`: `{ pitchClasses[], normalizedChroma[], chords[] }`
  - `results.comparisons["idA__idB"]`: `{ policyNote, unrelatedWarning, unrelatedMessage, dimensions[] }`
- `POST /api/tracks/{track_id}/stems` — Runs Demucs (`htdemucs`) separation on demand.
- `POST /api/tracks/{track_id}/lyrics` — Saves manual/TXT/LRC lyrics or runs Whisper/consented external ASR.
- `POST /api/ai/interpret` — Sends structured MIR JSON + lyrics to DeepSeek API.
- `POST /api/remix/render` — Checks key/tempo compatibility and renders a 10–20s experimental phrase mix.
