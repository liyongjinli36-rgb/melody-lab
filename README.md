# Melody Lab — Universal Dual-Song Musicological Analysis Workbench (v3)

**HKUST(GZ) UCUG 2603 · East Asian Popular Music Final Project**  
*Does a Melody Have a Nationality? One Melody, Three Songs, Two Cultures.*

---

## 1. Overview & Unified Single-Page Architecture (`v3.0.0`)

Melody Lab compares any two songs (real MP3 / WAV / FLAC / M4A recordings) around three core research questions:
1. **What is preserved?** (melodic pitch & contour after transposition + time alignment, harmonic skeleton)
2. **What has changed?** (arranger chord substitutions, vocal ornamentation/ornaments, register, instrumentation, lyric localization)
3. **What connects them?** (MusicBrainz work relations, OpenAlex / Crossref academic literature, optional Tavily/Brave web retrieval, and RAG-grounded DeepSeek synthesis)

All workspaces live in one unified single-page workbench (`src/views/MusicLabView.tsx`) featuring **`Load Example (1989 Case)`**, **`Basic / Advanced`** depth switch, **`EN / 中文`** toggle, **`Presentation Mode`**, and **`Settings`**:

- **Dual-Timeline Synchronized Player**: Clicking any matched phrase or timestamp in Track A automatically seeks Track B to its **musically aligned position** via the DTW `timeMap`, rather than matching identical raw seconds.
- **4 Studio Views**:
  1. **Overview**: Answering *Preserved / Changed / Connected*, displaying 4 alignment-backed dimensions (each with a plain-language takeaway, numeric evidence, musical evidence, and limitations) plus an automatic unrelated-song guard.
  2. **Musical Evidence**: 12-chromatic-transposition CQT chroma DTW alignment chart, Demucs-backed `E2–A5` vocal F0 pitch & MIDI piano roll (raw vs transposed-normalized, editable notes & `.mid` download), aligned beat-synchronous chords (`Root match` + `Root+Quality match` + `N.C.` transparency), and manual anchor editing.
  3. **History & Sources**: Automated **MusicBrainz** + **OpenAlex** + **Crossref** + optional **Tavily / Brave** Web Search retrieval graded across **5 explicit evidence tiers**, bilingual lyrics editor (TXT/LRC import + optional Whisper/consented ASR), and **RAG DeepSeek** assistant (`general` / `researcher` modes).
  4. **Audio Studio**: Demucs (`htdemucs`) stem playback (Full / Vocals / Instrumental / Drums / Bass) and alignment-driven 10–20s experimental phrase remixing with automatic transposition + chord compatibility check.

*(Note: Uncalibrated "structural segment count similarity", "MFCC timbral cosine", and "character Jaccard lyric overlap" were permanently removed in `v3.0.0`.)*

---

## 2. Installation & Model Setup

### 2.1 Frontend (Node.js 20+)
```bash
npm install
```

### 2.2 Python MIR Backend (Python 3.9+)
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
```

### 2.3 Optional Heavy Models (Demucs, Whisper, Rubber Band)
```bash
source .venv/bin/activate
pip install -r backend/requirements-optional.txt
```
- **Demucs (`htdemucs`)**: Recommended for reliable singing-voice extraction & strict phrase remixing (auto-selects CUDA / Apple MPS / CPU).
- **OpenAI Whisper**: Optional local speech-to-text for lyric drafts (always marked `Needs Proofreading`).
- **Rubber Band**: Optional CLI + `pyrubberband`; falls back gracefully to `librosa.effects.pitch_shift` / `time_stretch`.

---

## 3. Running & Testing Locally

### One-Command Launch (Backend `:8000` + Frontend `:5173`)
```bash
npm start
```

### Separate Terminals
```bash
# Terminal 1 — FastAPI MIR Backend
.venv/bin/uvicorn backend.main:app --reload --port 8000

# Terminal 2 — Vite Frontend
npm run dev
```

### Production Build & Real-Audio 10-Case Audit Suite
```bash
# Typecheck + Vite production bundle
npx tsc --noEmit && npm run build

# 10-case real-audio, positive/negative control, discovery & remix audit suite
.venv/bin/python -u -m backend.tests.audit_real_audio
```

For full real-MP3 validation metrics (`夕焼けの歌` vs `千千阙歌`), v2 vs v3 comparisons, control tests, and known algorithmic limitations, see [MUSIC_ANALYSIS_AUDIT.md](./MUSIC_ANALYSIS_AUDIT.md).

---

## 4. API Keys & Discovery Configuration (Optional)

All audio MIR extraction, DTW alignment, F0 melody transcription, chord analysis, MusicBrainz recording/work search, and OpenAlex / Crossref academic literature queries run **without any API keys**.

Optionally configure via **Settings** in the UI (saved only to git-ignored `backend/.env.local`):
- `DEEPSEEK_API_KEY`, `DEEPSEEK_BASE_URL`, `DEEPSEEK_MODEL` — RAG DeepSeek interpretation grounded strictly in MIR JSON + Discovery results.
- `WEB_SEARCH_PROVIDER` (`tavily` or `brave`) & `WEB_SEARCH_API_KEY` — Optional live web source discovery (always tagged `unverified_hypothesis` until scholarly/database corroborated).

---

## 5. Key Backend Endpoints (`ANALYSIS_VERSION = "3.0.0"`)

- `GET /api/health` — Capability flags (`analysisVersion`, `demucsAvailable`, `computeDevice`, `deepseekConfigured`, `webSearchProvider`).
- `POST /api/tracks/upload` & `GET /api/tracks` — Validates/transcodes audio (`FFmpeg`), extracts tags/album/year/cover (`mutagen`), and restores workspace analyses/alignments.
- `POST /api/jobs/analyze` & `GET /api/jobs/{job_id}` — Background job stages: `audio_read → stems → basic_features → alignment → melody → harmony → similarity`.
- `POST /api/alignment/anchors` — Adds user-verified manual phrase alignment anchors.
- `PUT /api/tracks/{track_id}/melody` & `PUT /api/tracks/{track_id}/harmony` — Manual note/chord corrections + `.mid` export (`GET /api/tracks/{track_id}/midi`).
- `POST /api/discovery/search` — Runs & caches MusicBrainz + OpenAlex + Crossref + optional Tavily/Brave retrieval.
- `POST /api/ai/interpret` — RAG DeepSeek synthesis (`general` / `researcher`, 5 structured evidence-graded sections).
- `POST /api/remix/render` — Renders aligned cross-version vocal + instrumental phrase mixes (strictly requires Demucs stems).
