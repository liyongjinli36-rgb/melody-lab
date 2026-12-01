# Melody Lab V5 — Universal Music Discovery & Comparative Analysis Studio

**HKUST(GZ) UCUG 2603 · East Asian Popular Music Final Project**  
*Does a Melody Have a Nationality? One Melody, Three Songs, Two Cultures.*

---

## 1. What Is Melody Lab V5 (`ANALYSIS_VERSION = "5.0.0"`)

Melody Lab is a single-page comparative music workbench designed for **any two uploaded songs in any language** (plus a built-in 1989 East Asian adaptation case study via **Load Example**). It translates MIR signal analysis into 4 transparent explanation layers (Plain Takeaway → Quantitative Numbers & Denominators → Interactive Charts & Audio → Expandable Methodology & Limits) centered around:

1. **Serrà Cover Song Identification (CSI) & Two-Stage Alignment** ([csi.py](file:///Users/lyj/Desktop/coding/东亚音乐网站/backend/services/csi.py), [alignment.py](file:///Users/lyj/Desktop/coding/东亚音乐网站/backend/services/alignment.py), [DualPlayerPanel.tsx](file:///Users/lyj/Desktop/coding/东亚音乐网站/src/components/lab/DualPlayerPanel.tsx)): Combines 12-shift `m=7` delay-embedded CQT Chroma + Mutual k-NN Cross-Recurrence Plot + Numba Smith–Waterman (`Qmax` & Z-score) with `0.10s` fair-weight fine alignment per matched section—separating work-level shared musical material from recording duration coverage and supporting TV edits, reordered sections, and one-to-many repeated choruses. Track A & Track B real PCM waveforms are joined by an interactive **SVG Alignment Ribbon Bridge** with click-to-focus local phrase synchronization.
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

- **[COVER_IDENTIFICATION_AUDIT.md](./COVER_IDENTIFICATION_AUDIT.md)**: V5.0.0 Cover Song Identification & Two-Stage Alignment audit (DTW skip-frame diagnosis, Serrà `Qmax` vs OTI, real MP3 testing across *Yuyake no Uta / Chin Chin Kuet Go* and *Mirai e TV EDIT / Houlai*, plus 4 commercial ballad negative controls).
- **[METRICS_GUIDE.md](./METRICS_GUIDE.md)**: Complete 8-part specification of every metric (definition, formula, denominator, interpretation, falsification boundaries, error sources, chart link, and real-audio validation).
- **[MUSIC_ANALYSIS_AUDIT.md](./MUSIC_ANALYSIS_AUDIT.md)**: V2 → V3 → V4 engineering & musicology audit across 11 real-MP3, positive/negative control, multi-language isolation, and citation verification test cases.

---

## 3. Setup & Running Locally (支持一键启动 / One-Click Launch)

### 方式 A：双击一键启动（推荐，无需每次手打命令）

- **macOS**：在访达 (Finder) 中直接双击项目根目录的 **`Start_Melody_Lab.command`**。
  - 若首次从 GitHub 下载后系统提示无权限，可执行一次 `chmod +x Start_Melody_Lab.command`；若遇到 macOS 安全拦截，**右键点击该文件 → 选择“打开”** 即可。
- **Windows**：在文件资源管理器中直接双击 **`Start_Melody_Lab.bat`**。

> **一键脚本会自动完成：**
> 1. 检查本地是否缺少 `node_modules` 或 `.venv`，若缺少则自动执行依赖安装。
> 2. 检查 FastAPI (`:8000`) 与 Vite (`:5173`) 是否已在运行：若已在运行则直接为你打开浏览器，避免端口冲突报错。
> 3. 启动服务并在 `:8000/api/health` 与 `:5173` 就绪后，自动在默认浏览器打开 `http://localhost:5173`。
> 4. **如何停止**：在启动的终端窗口按 `Ctrl + C` 或直接关闭该终端窗口即可同时停止前后端。

### 方式 B：终端单命令启动 / Terminal Single Command
```bash
npm start
```

### 手动安装前后端依赖 / Manual Dependency Setup（通常一键脚本会自动处理）
```bash
npm install
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
# Optional neural stems / local Whisper / Rubber Band:
pip install -r backend/requirements-optional.txt
```

### Run Build, CSI Benchmark & 11-Case Real-Audio Audit Suite
```bash
npx tsc --noEmit && npm run build
.venv/bin/python -u -m backend.tests.benchmark_csi
.venv/bin/python -u -m backend.tests.audit_real_audio
```

*(Optional API keys for **DeepSeek** and **Tavily / Brave Web Search** can be added inside the top-right **Settings** drawer, stored only in git-ignored `backend/.env.local`. All core audio MIR, DTW alignment, F0/chord extraction, stem listening, MusicBrainz, OpenAlex, and Crossref search run completely without API keys.)*
