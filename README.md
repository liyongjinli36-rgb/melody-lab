# Melody Lab V4 — Universal Music Discovery & Comparative Analysis Studio

**HKUST(GZ) UCUG 2603 · East Asian Popular Music Final Project**  
*Does a Melody Have a Nationality? One Melody, Three Songs, Two Cultures.*

---

## 1. What Is Melody Lab V4 (`ANALYSIS_VERSION = "4.0.0"`)

Melody Lab is a single-page comparative music workbench designed for **any two uploaded songs in any language** (plus a built-in 1989 East Asian adaptation case study via **Load Example**). It translates MIR signal analysis into 4 transparent explanation layers (Plain Takeaway → Quantitative Numbers & Denominators → Interactive Charts & Audio → Expandable Methodology & Limits) centered around:

1. **Synchronized Dual-Track Timeline** ([DualPlayerPanel.tsx](file:///Users/lyj/Desktop/coding/东亚音乐网站/src/components/lab/DualPlayerPanel.tsx)): Track A & Track B real PCM waveforms joined by an interactive **SVG Alignment Ribbon Bridge** showing matched phrases, unmatched gaps, mirrored playback cursors, and click-to-focus local phrase synchronization across all downstream charts.
2. **Research Overview** ([OverviewTab.tsx](file:///Users/lyj/Desktop/coding/东亚音乐网站/src/components/lab/OverviewTab.tsx)): Plain-language synthesis (*Preserved / Changed / Connected*), **Multi-Dimension Horizontal Comparison Chart** (strictly separating Track A coverage, Track B coverage, Aligned Vocal Pitch Agreement `±1.0 st`, Note/Interval match, Chord Root vs Root+Quality match, and Tempo proximity—never collapsing into a single composite score), plus an honest unrelated-song guard.
3. **Musical Evidence** ([MusicalEvidenceTab.tsx](file:///Users/lyj/Desktop/coding/东亚音乐网站/src/components/lab/MusicalEvidenceTab.tsx)):
   - **Melody & Structure**: Switch between *Plain Contour View* and *Piano Roll View* (matched notes highlighted, `.mid` download, click-to-audition), **Local Similarity Curve Over Time** (`Vocal Pitch / Chord Root / Chroma` layer toggles + low-quality shading), and real **Cross-Similarity & Self-Similarity Heatmaps**.
   - **Harmony & Chords**: Continuous proportional dual-row chord timeline (click Track A blue lane or Track B orange lane directly to audition, toggle Original vs Transposed and Chord Name vs Roman Numerals, plus plain-language chord guide).
   - **Rhythm & Stems**: Tempogram-verified `Half / Detected / Double` BPM candidate hierarchy, Demucs 4-stem relative dB breakdown (`Vocals`, `Drums`, `Bass`, `Other — unspecified accompaniment`), and loudness/vocal timeline.
   - **Lyrics & Language**: Side-by-side lyrics proofreading, LRC/TXT import, 17-language selector decoupled from UI language, optional multilingual embedding comparison (`POST /api/lyrics/compare`), and strictly gated built-in 1989 Cantonese Tone–Melody plugin (only shown when **Load Example** is active).
4. **Audio Studio & Music Discovery** ([StemsMixingTab.tsx](file:///Users/lyj/Desktop/coding/东亚音乐网站/src/components/lab/StemsMixingTab.tsx), [HistorySourcesTab.tsx](file:///Users/lyj/Desktop/coding/东亚音乐网站/src/components/lab/HistorySourcesTab.tsx)):
   - **Demucs (`htdemucs`) Stem Listening & Aligned Phrase Remix** (requires separated vocal + instrumental stems).
   - **Dynamic Multi-Language Discovery**: Queries **MusicBrainz**, **OpenAlex**, **Crossref**, and optional **Tavily / Brave Web Search** purely from actual track metadata & MusicBrainz credits (zero hardcoded East Asian queries for unrelated uploads), rendering an interactive **Music Genealogy Graph**, 5-category paper provenance tags, and **RAG DeepSeek** with backend citation ID validation (`validatedCitations[]`).

---

## 2. Quantitative Metrics & Audit Documentation

- **[METRICS_GUIDE.md](./METRICS_GUIDE.md)**: Complete 8-part specification of every metric (definition, formula, denominator, interpretation, falsification boundaries, error sources, chart link, and real-audio validation).
- **[MUSIC_ANALYSIS_AUDIT.md](./MUSIC_ANALYSIS_AUDIT.md)**: Full V2 → V3 → V4 engineering & musicology audit across 11 real-MP3, positive/negative control, multi-language isolation, and citation verification test cases.

---

## 3. Setup & Running Locally

### Frontend & Backend Dependencies
```bash
npm install
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
# Optional neural stems / local Whisper / Rubber Band:
pip install -r backend/requirements-optional.txt
```

### Launch Full Workbench (`:8000` FastAPI + `:5173` Vite)
```bash
npm start
```

### Run Build & 11-Case Real-Audio Audit Suite
```bash
npx tsc --noEmit && npm run build
.venv/bin/python -u -m backend.tests.audit_real_audio
```

*(Optional API keys for **DeepSeek** and **Tavily / Brave Web Search** can be added inside the top-right **Settings** drawer, stored only in git-ignored `backend/.env.local`. All core audio MIR, DTW alignment, F0/chord extraction, stem listening, MusicBrainz, OpenAlex, and Crossref search run completely without API keys.)*
