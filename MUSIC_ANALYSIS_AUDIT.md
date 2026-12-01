# Melody Lab V4.0.0 — 音乐分析可信度审计与验证报告

> **项目仓库**: `https://github.com/liyongjinli36-rgb/melody-lab.git`  
> **课程背景**: HKUST(GZ) UCUG 2603 *East Asian Popular Music Final Project* — *Does a Melody Have a Nationality? One Melody, Three Songs, Two Cultures.*  
> **演进记录**: `v2.0.0` (922bd1a) → `v3.0.0` (819d8f7) → **`ANALYSIS_VERSION = "4.0.0"`（通用多语种与交互式 Visual Essay 工作台）**  

---

## 1. 项目检查摘要与架构状态

在 Git 提交 `819d8f7`（分支 `main`）基础上进行增量重构，完整保留了用户持久化的真实录音与 Demucs (`htdemucs`) 分轨缓存：

- **Track A (`trk_a_925f11cc`)**: 近藤真彦《夕焼けの歌.mp3》（`307.966s`，SHA-256 `e6d8f31cb845...4ac13`）
- **Track B (`trk_b_0fc2d04c`)**: 陈慧娴《千千阙歌.mp3》（`299.106s`，SHA-256 `32ca7e1f9ceb...b5b81`）

**V4 核心目标完成度**：
- 全面升级 `ANALYSIS_VERSION = "4.0.0"`（[config.py](file:///Users/lyj/Desktop/coding/东亚音乐网站/backend/config.py)），清除通用分析与检索中的东亚/粤语硬编码污染。
- 将前后端升级为交互式 Visual Essay 音乐工作台：新增双歌曲对齐连线时间轴、多维指标对照条形图、Melody Contour vs Piano Roll 双视图、局部相似度变化曲线、自相似/跨曲相似度热力矩阵、连续双行和弦时间轴、多候选节拍与分轨响度曲线、Music Genealogy 图谱、5 类文献相关性分级以及后端引文校验机制。

---

## 2. 真实 MP3 测试与 V2 → V3 → V4 指标演化实测

以同一对真实上传 MP3 运行全流程（`FastAPI TestClient` + `JobManager` + Demucs 缓存），关键指标演化实测如下：

| 指标 / 维度 | V2 基线问题 | V4 (`4.0.0`) 实测结果（近藤 vs 陈慧娴） | 核心严谨性改进 |
| --- | --- | --- | --- |
| **速度 (BPM)** | 仅硬折半 >114 BPM；近藤误测 129.2 | **`66.96 vs 66.96 BPM`**（原始 `133.93`，`tempoCandidates` 展示 `half 66.96 [1.00]` 与 `detected 133.93 [0.95]`，标为 `ambiguous_octave`） | 以真实 `tempogram` 强度排序多层级候选拍速，不再无差别折半 138 BPM 快歌。 |
| **移调与对齐覆盖** | 误按 `+2` 半音对齐并误报不相关 | **`bestShift = +5 st`**，**`Cov A = 95.6% / Cov B = 94.0%`**（调和平衡分 `0.948`），匹配 chroma **`0.937`** | 分别展示 `coverageA` 与 `coverageB`（严禁用 `max` 掩盖长度差），并生成 `46×46` 热力矩阵与 `86` 点局部相似度曲线。 |
| **主旋律匹配** | `C2–Bb5` 抓取贝斯、`notes[:260]` 截断、容差名不副实 (`1.25 st`) | **`A2–Eb5` (164 notes) / `E3–B4` (236 notes)**；**对齐后人声音高一致率 `55%`（严格 `±1.0 st`，`n=252` 帧）**；**音符事件匹配 `63.9%` (`n=122` 对)**；**相对音程一致率 `54.0%`**；平均误差 `2.19 st` | 更正容差为严格 `±1.0 st`；将 `0.3s` 帧采样准确命名为 *Aligned Vocal Pitch Agreement*，并补齐事件级音符与音程比较。 |
| **和弦分析** | 未对齐 Levenshtein 仅 `6.8%` | **`Root match = 90%`**、**`Root+Quality match = 45%`**（`67` 个对齐窗口，`N.C. = 0%`） | 以连续双行比例时间轴取代拥挤卡片，点击任一轨道即可跳转原曲试听。 |
| **分轨声部能量** | 仅有总混音 dB | **`vocals -18.60 dB` · `inst -19.30 dB` · `drums -23.61 dB` · `bass -23.96 dB` · `other -20.94 dB`** + `48` 点响度时间线 | 明确标注能量非创作重要性，且不把 Demucs `Other` 猜成具体乐器名。 |

*(各指标完整定义、计算公式、分母及误差来源见 [METRICS_GUIDE.md](file:///Users/lyj/Desktop/coding/东亚音乐网站/METRICS_GUIDE.md)。)*

---

## 3. 自动音乐对齐（`alignment.py`）与跨歌曲矩阵

- 新增 `_pool_similarity_matrix` 直接对 2.5 fps CQT Chroma 余弦矩阵做分块池化（绝不插值造假）：输出 `crossSimilarityMatrix`（`46×46`）、`selfSimilarityA`（`36×36`）、`selfSimilarityB`（`36×36`），支持悬停读时间戳与点击跳转对应音频位置。
- 输出 `unmatchedSegmentsA` / `unmatchedSegmentsB` 与 `localSimilarityCurve`（`86` 点），使前端 `DualPlayerPanel` 能够用真实 SVG 连线带标出共享区域与未匹配区域，并支持选区局部聚焦联动。

---

## 4. 多语种通用化与零硬编码清洗报告

- **语种与界面完全解耦**：[audio_io.py](file:///Users/lyj/Desktop/coding/东亚音乐网站/backend/services/audio_io.py) 与 [UploadDeck.tsx](file:///Users/lyj/Desktop/coding/东亚音乐网站/src/components/lab/UploadDeck.tsx) 统一支持 17 种语言代码（`en`, `zh-Hans`, `yue`, `ja`, `ko`, `es`, `fr`, `de`, `it`, `pt`, `th`, `vi`, `id`, `other`, `multilingual`, `instrumental`, `unknown`）。
- **汉字 ≠ 粤语原则**：`detect_script_language_hint()` 与 `detect_lyrics_language()` 仅依据日文假名 / 韩文谚文 / 泰文 / 越南语变音符做明确脚本识别；纯汉字文本（如 `"明天会更好"`）在 `Case 11` 实测返回 `detectedCode = "unknown"`，绝不误判为粤语 `yue`。
- **粤语协音严格门控**：[MusicalEvidenceTab.tsx](file:///Users/lyj/Desktop/coding/东亚音乐网站/src/components/lab/MusicalEvidenceTab.tsx) 中 1989《千千阙歌》粤语协音图仅在 `exampleLoaded === true` 时显示；普通上传曲目显示 honest `Plugin Standby` 说明，绝不跨曲污染。
- **跨语种语义分析接口**：新增 `POST /api/lyrics/compare`（[lyrics.py](file:///Users/lyj/Desktop/coding/东亚音乐网站/backend/services/lyrics.py)）；当环境未安装 `sentence_transformers` 时诚实返回 `embedding_model_not_installed` 与并排句对，不伪造百分比（字符 Jaccard 已彻底废弃）。

---

## 5. 动态检索（`discovery.py`）、谱系图与 RAG DeepSeek 引文核验

- **彻底移除东亚硬编码查询**：[discovery.py](file:///Users/lyj/Desktop/coding/东亚音乐网站/backend/services/discovery.py) 的 `_build_dynamic_queries()` 仅读取实际歌曲标题、歌手、语种、年份与 MusicBrainz 查回的创作者：
  - **实测 Case 1（近藤 vs 陈慧娴）**：自动从 MusicBrainz 查出作曲家 **`馬飼野康二`** 并构建 `9 节点 / 10 条边` 音乐谱系图，动态生成查询 `"馬飼野康二 composer melody popular music"`，检索到 OpenAlex/Crossref **`12` 篇论文**（DOI 含 `10.69341/2001247`, `10.17001/kugyol.2024..52.002`, `10.53106/101562402022070043004`）。
  - **实测 Case 11（Adele《Someone Like You》en vs Edith Piaf《La Vie en Rose》fr）**：生成查询零包含任何 `"Cantopop" / "Japanese" / "Hong Kong" / "日曲粤唱"` 泄漏词（`leakedEastAsiaQueries = []`）。
- **修正 DOI 证据错判**：不再因为存在 DOI 就标为直接证据；每篇文献标注 5 类别（`direct_evidence`, `musical_research`, `cultural_context`, `industry_context`, `related_reading`）及 `sourceExists`, `directlyMentionsTrack`, `fullTextRead: False`, `needsVerification` 审计标签。
- **AI 约束与引用校验**：[ai_assistant.py](file:///Users/lyj/Desktop/coding/东亚音乐网站/backend/services/ai_assistant.py) 输出 6 大通用音乐学板块，后端验证生成文本中出现的 ID 是否真实存在于 `evidenceRegistry`（Case 11 实测：`EV_MELODY_CORRESPONDENCE`、`PHR_1` 保留，编造 ID `PAPER_99` 被过滤丢弃）。

---

## 6. 11 项全量实测结果（`.venv/bin/python -u -m backend.tests.audit_real_audio`）

联网实测全部 **11/11 通过（`failures = []`，exit code `0`）**：

| 编号 | 测试项目 | 关键观测数据 | 结果 |
| --- | --- | --- | --- |
| **Case 1** | **真实 MP3 全流程** | Kondo(308s) vs Chan(299s)：`+5 st`、`strong`、`Cov A 95.6% / B 94.0%`、人声一致 `55%`（`n=252`）、音符 `63.9%`（`n=122`）、音程 `54%`、根音 `90%`、全和弦 `45%`、`46×46` 矩阵、`86` 点局部曲线、MIDI `1495 B`、混音 `ready` (`2,046,284 B`)、谱系图 `9` 节点/`10` 边、`12` 篇论文 | ✅ PASS |
| **Case 2** | **真实片段偏置** | Kondo 55–87s vs Chan 20–95s：`+5 st`、`covA = 85%`、`2.8–30.0s ↔ 35.2–62.8s` (`0.954`) | ✅ PASS |
| **Case 3** | **自身重复自比** | Kondo 35s 自比：`0 st`、`covA = 92.6%`、旋律 `1.0`、和弦 `1.0`、速度 `1.0` | ✅ PASS |
| **Case 4** | **`+3` 移调正对照** | Chan 35s vs `+3 st`：`bestShift = -3`、`covA = 91.4%`、`meanMatchedChroma = 0.992` | ✅ PASS |
| **Case 5** | **`1.12x` 变速正对照** | Kondo 35s vs `1.12x`：`62.5 vs 72.12 BPM`、`bestShift = 0`、`covA = 90.3%` | ✅ PASS |
| **Case 6** | **短对长非对称子序列** | Kondo `20–50s` vs `0–85s`：**`covA = 92.0%`** 而 **`covB = 32.5%`**（准确拒绝夸大 B 覆盖率），起点定位 `21.2s` | ✅ PASS |
| **Case 7** | **强负对照 (`I–V–vi–IV`)** | 同 `67 BPM E Major` 四和弦套路、不同旋律：旋律 `0.259`、和弦 `0.333`，**触发 `unrelatedWarning = True`** | ✅ PASS |
| **Case 8** | **弱负对照 (138 Cm vs 67 E Maj)** | 跨调跨速舞曲 vs 抒情曲：旋律 `0.127`、和弦 `0.0`，**触发 `unrelatedWarning = True`** | ✅ PASS |
| **Case 9** | **纯打击乐无主唱门控** | `voicedRatio = 0.0`, `noteCount = 0` → `insufficient_vocal_signal`, 旋律评分 `null` | ✅ PASS |
| **Case 10** | **异常输入与混音分轨门控** | 损坏 `.mp3` 返回 HTTP `400`；无 Demucs 音轨混音返回 `stems_required` | ✅ PASS |
| **Case 11** | **多语种零污染与引文核验** | Adele(`en`) vs Piaf(`fr`) 查询含 `0` 条东亚/粤语词；纯汉字歌词识别为 `unknown`；DeepSeek 引文过滤掉虚构 `PAPER_99` | ✅ PASS |

---

## 7. 仍存在的诚实局限性

1. **旋律精度极限**：无标准乐谱参照时，自动抽取依赖 Demucs + `pYIN` (`±1.0 st` 在真实混响/气声唱段下平均误差 `2.19 st`)，适合宏观 Contour 与音程分析，不宜当作无误差乐谱自动扒谱器。
2. **可选重模型未默认安装**：当前 `.venv` 未预装 `openai-whisper` 与 `sentence-transformers`（分别用于本地语音歌词识别与多语种歌词向量相似度），因此相应界面在无本地模型时明确降级并提示用户手动输入/校对。
3. **音乐数据库收录边界**：MusicBrainz 对部分亚洲老歌尚未完整建立跨语种 `translation/cover` 关系边（例如当前真实查询中虽找到 `馬飼野康二` 与双方 `Recording`/`Work` 节点，但 `sharedWorkEvidence` 仍可能为空），此时需依赖学术检索与人工核验。
