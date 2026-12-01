# Melody Lab v3.0.0 — 音乐分析可信度审计与验证报告

> **项目仓库**: `https://github.com/liyongjinli36-rgb/melody-lab.git`  
> **课程背景**: HKUST(GZ) UCUG 2603 *East Asian Popular Music* — *Does a Melody Have a Nationality? One Melody, Three Songs, Two Cultures.*  
> **审计基准版本**: `v2.0.0` (Git `922bd1a`) → **重构版本**: `ANALYSIS_VERSION = "3.0.0"`  

---

## 1. 项目检查摘要与代码现状

在重构开始前，核查本地工作区 `git status`（clean）、`git branch`（`main`）及最近提交（`922bd1a`），并定位到用户在真实工作流中已经通过 `/api/tracks/upload` 导入并持久化在 `backend/storage/tracks/` 的两份真实录音与缓存的 Demucs (`htdemucs`) 分轨：

- **Track A (`trk_a_925f11cc`)**: 近藤真彦《夕焼けの歌.mp3》（`307.966s`，SHA-256 `e6d8f31cb845...4ac13`）
- **Track B (`trk_b_0fc2d04c`)**: 陈慧娴《千千阙歌.mp3》（`299.106s`，SHA-256 `32ca7e1f9ceb...b5b81`）

我们在保留全部已有工程、多视图能力、工作区持久化与用户上传录音的前提下，完成了端到端 v3 重构（`backend/config.py`, `backend/models.py`, `backend/jobs.py`, `backend/main.py` 及 `backend/services/` 下 `alignment.py`, `features.py`, `melody.py`, `harmony.py`, `similarity.py`, `remix.py`, `discovery.py`, `ai_assistant.py`；前端收敛为单页 4 视图工作台 `MusicLabView.tsx`）。

---

## 2. 真实 MP3 测试过程与旧版（v2.0.0）失败原因分析

直接用两份真实 MP3 在旧版 `v2.0.0` 管线上运行，暴露出以下关键失真：

| 指标 / 维度 | 旧版 (`v2.0.0`) 实测问题 | 根本技术原因分析 |
| --- | --- | --- |
| **速度 (BPM)** | 近藤真彦测得 `129.2 BPM` / `133.9 BPM`（倍速漂移） | `librosa.beat.beat_track` 对八分/十六分音符踩镲敏感，将 ~67 BPM 抒情慢歌识别为双倍拍。 |
| **调性与移调假阴性** | Track A 标为 `F# Minor` (tonic=6)，Track B 标为 `E Major` (tonic=4)，旧版错按 `+2` 半音对齐并报错 `unrelatedWarning = True` | 关系大小调（`A Major` 与 `F# Minor` 共享调号）使 Krumhansl 轮廓把 A 判成关系小调 `F# Minor`，从而用错误的 `+2`（而非实际的 `+5` 半音）计算调性差异；且旧版未做序列对齐直接比较和弦，导致 `chord_sequence = 0.068` 误判。 |
| **主旋律识别** | Kondo `A` 旧版音域错标为 `C2 – Bb5`、`melody = 0.364`；且旧版 `notes[:260]` 截断后半首歌 | 对混音误抓贝斯基频（低至 `C2`），严格阈值过滤掉了男声气声段落，且整曲采样点与截断破坏了乐句对应关系。 |
| **和弦与罗马数字** | 和弦匹配率仅 `6.8%` | 直接对未按时间轴对齐的两串离散和弦名做 Levenshtein 编辑距离；罗马数字按调主音大调表推算，与实际探测三和弦大小性质脱节。 |
| **虚高/无意义数字** | 音色余弦相似度常达 `~97%`、歌词字符 Jaccard 对日语/粤语无效 | 流行编曲平均 MFCC 向量本身接近；汉字假名与粤语用词重叠无法反映语义或唱词翻译关系。 |

---

## 3. 自动音乐对齐（`backend/services/alignment.py`）效果与边界

- **实现方案**:
  1. 以 `2.5 fps` 提取全曲 `CQT Chroma`（2.5Hz 帧同步，保持时间精度同时控制 DTW 内存）。
  2. 对 Track B 依次枚举全部 `0..11`（规约至 `-6..+5`）个半音移调，运行受路径斜率约束的 DTW。
  3. 对对齐路径做滑动平均与局部余弦阈值筛选（`smooth_sims >= 0.78`、最小匹配段 `>= 6.0s`、允许局部速度比 `[0.65, 1.55]`）。
  4. 建立单调时间映射 `timeMap (tA ↔ tB)`、可编辑局部锚点接口 `/api/alignment/anchors`（`PhraseWindow`）及 `alignmentQuality` (`strong` / `partial` / `weak`)。
- **实测表现**:
  - 真实 MP3《夕焼けの歌》vs《千千阙歌》自动检出 **`bestShiftSemitones = +5`**，对齐质量 **`strong`**，有效匹配覆盖率 **`coverageA = 95.6%`**、**`coverageB = 94.0%`**，匹配段平均 Chroma 相似度 **`0.937`**，生成 **`19`** 个 `10–20s` 可试听/可混音的对应乐句窗口。
- **边界**: 若两首完全无关的歌曲碰巧使用相同的常用和弦循环（如 `I–V–vi–IV`），DTW Chroma 仍可能找出局部片段（已在 `Case 7` 强负对照中验证，并由第 6 节的诚实拒绝护栏拦截）。

---

## 4. 主旋律识别（`backend/services/melody.py`）效果与边界

- **实现方案**:
  1. 优先强制运行或复用 Demucs (`htdemucs`) 分离出的人声轨 `vocals.wav`；无分轨时降级为 `working.wav` 并明确标注 `polyphonic_mix_caution`。
  2. `pYIN` 限定人类演唱音域 **E2 – A5**，结合 `voiced_probs >= 0.16` 与能量门控 `rms >= 0.05 * median_rms`，加 **5 帧中值滤波**消除孤立八度跳变。
  3. 取消 `notes[:260]` 硬截断，完整转录全曲音符序列，提供 5%–95% 分位有效音域、`~4Hz` 精细 F0 序列与标准 `.mid` 导出（`/api/tracks/{id}/midi`）。
  4. 按有效发声比例与音符数输出诚实质量标签：`good` / `polyphonic_mix_caution` / `insufficient_vocal_signal`。
- **实测表现**:
  - Kondo《夕焼けの歌》人声轨：`quality = good`，音域 **`A2 – Eb5`**，完整识别 **`164`** 个主唱音符（`voicedRatio = 0.181`）。
  - Chan《千千阙歌》人声轨：`quality = good`，音域 **`E3 – B4`**，完整识别 **`236`** 个主唱音符（`voicedRatio = 0.260`）。
  - 对齐后人声重叠样本内（折叠男/女声八度差后），两版唱腔 **±1 半音匹配率 `0.579`（58%）**，平均音高误差 **`2.19` 半音**，联合有效人声覆盖率 **`41%`**。
- **边界**: 气声装饰音、滑音揉弦或极低信噪比段落仍会产生若干半音偏差；纯伴奏或强打击乐无唱段音轨（`Case 9`）会被自动识别为 `insufficient_vocal_signal`，系统**拒绝输出虚假旋律相似度百分比**（`score = null`）。

---

## 5. 和弦与罗马数字分析（`backend/services/harmony.py`）修正报告

- **核心修正**:
  1. **根音与性质分离**: 从 24 类三和弦 + 12 类属七模板匹配中显式分离 `root (0..11)` 与 `quality (maj / min / 7 / dim / aug / nc)`，对三和弦给予温和简约先验（`0.06`）防止过度误判属七。
  2. **显式 `N.C.` 阈值**: 当最高余弦模板匹配低于 **`0.58`**（如前奏噪声、清唱休止）时标为 `N.C.`，并报告 `ncRatio` 供前端透明检验。
  3. **罗马数字与质量一致**: 罗马数字大小写（如 `I` vs `i`、`vi` vs `VI`）严格由识别出的 `quality` 与调式音级推导，不再硬编码大调表。
  4. **对齐和弦对比**: 依据 `timeMap` 将 Track B 移调 `bestShiftSemitones` 后逐窗口对比，分开展示 **Root Match（根音一致率）** 与 **Root+Quality Match（根音+性质完全一致率）**。
- **实测结果**: 《夕焼けの歌》vs《千千阙歌》在移调 `+5` 对齐后：**`Root match = 90%`**、**`Root+Quality match = 45%`**（`score = 0.448`），反映两版保持了同一骨架和声走向但在配器转位与织体色彩上各有调整。

---

## 6. 相似度指标清理记录与 4 层解释体系

- **永久移除的误导性指标**:
  - 删除结构段落数/时长相似度（Structural count similarity）
  - 删除无音乐学意义的全局 MFCC 音色余弦分数（Timbral ~97% 虚高）
  - 删除旧版未对齐全局 Chroma 百分比充当“和声相似度”
  - 删除日语/粤语字词 Jaccard 歌词重合率
  - 删除未经校准的合成总分与“统计置信度”字样
- **保留的 4 项对齐核心对照维度**:
  1. `melody_correspondence`（对齐后主唱旋律匹配度）
  2. `harmony_correspondence`（对齐后和弦进行匹配度：`Root match` + `Root+Quality match`）
  3. `alignment_transposition`（12 半音 DTW 对齐覆盖率与最佳移调关系）
  4. `tempo_rhythm`（抒情慢歌归一化 BPM 对照与Matched Phrase 时长比）
- **每项标配 4 层解释**: `simpleConclusion`（大众一句话结论）、`numericEvidence`（可核查数字证据）、`musicalEvidence`（具体时间戳/样本说明）、`method` + `limitations`（算法路径与边界声明）。
- **无改编关系诚实警告 (`unrelatedWarning`)**: 当 `alignmentQuality == "weak"`，或 `exact_match < 0.20`（同时旋律弱/缺失），或对齐后主旋律 `< 0.36`（拦截共享 `I–V–vi–IV` 套路和弦但主旋律不同的无关曲目），或旋律 `< 0.42` 且根音 `< 0.50` 时，自动触发诚实无改编警示。

---

## 7. 正负对照与 10 项验证实验实测结果（`backend/tests/audit_real_audio.py`）

以下命令经由 **FastAPI `TestClient`** 走完真实前后端上传、后台分析任务队列、MIDI/混音、发现与无密钥降级接口，最新实测 **10/10 全部通过 (`failures = []`, exit code `0`)**：

```bash
.venv/bin/python -u -m backend.tests.audit_real_audio
```

| 编号 | 验证场景 | 关键实测输入与条件 | 核心观测结果 | 状态 |
| --- | --- | --- | --- | --- |
| **Case 1** | **真实 MP3 整曲全流程** | Kondo《夕焼けの歌》(308s) vs Chan《千千阙歌》(299s)，含 Demucs 分轨缓存 | BPM `66.96 vs 66.96`（原始 `133.93`）；`bestShift = +5 st`；`strong`；`covA 95.6% / covB 94.0%`；旋律 `good` (`164`/`236` 音符)，匹配 `0.579`（`2.19 st` 误差）；和弦根音 `90%` / 根音+性质 `45%`；MIDI `1495 B`；对齐混音 `2,046,284 B` (HTTP 200)；DeepSeek 无密钥返回 `not_configured`；总耗时 `26.42s` | ✅ PASS |
| **Case 2** | **真实音频片段偏置对齐** | Kondo `55–87s` 实录切片 vs Chan `20–95s` 实录切片 | 自动定位偏移：`2.8–30.0s ↔ 35.2–62.8s`，`chromaScore = 0.954`，`bestShift = +5`，`covA = 85%`，`strong` | ✅ PASS |
| **Case 3** | **自身重复一致性** | Kondo `35s` 真实切片自比（无 Demucs `runStems=False`） | `shift = 0`，`covA = 92.6%`，`melody = 1.0`，`harmony = 1.0`，`tempo = 1.0` | ✅ PASS |
| **Case 4** | **`+3` 半音移调正对照** | Chan 真实切片 vs `librosa.effects.pitch_shift(+3 st)` | 准确反演 **`bestShift = -3`**，`covA = 91.4%`，`meanMatchedChroma = 0.992`，`strong` | ✅ PASS |
| **Case 5** | **`1.12x` 变速正对照** | Kondo 真实切片 vs `time_stretch(1.12x)` | BPM `62.5 vs 72.12`，DTW 对齐 `bestShift = 0`，`covA = 90.3%`，`unrelatedWarning = False` | ✅ PASS |
| **Case 6** | **偏置子序列定位** | Kondo `20–50s` 子片段 vs `0–85s` 片段 | `bestShift = 0`，`covA = 92%`，匹配段 `1.2–28.8s ↔ 21.2–48.8s`（`chromaScore = 1.0`） | ✅ PASS |
| **Case 7** | **强负对照（同调同速同套路和弦，不同旋律）** | 均使用 `67 BPM E Major` `I–V–vi–IV` 伴奏，但两条完全不同的主唱旋律 | 对齐覆盖虽达 `0.80` (`partial`)，但实测 `melody = 0.259`、`harmony = 0.333`，**成功触发 `unrelatedWarning = True`**，未被流行和弦套路欺骗 | ✅ PASS |
| **Case 8** | **弱负对照（跨调/跨速/跨风格）** | Chan `35s (67 BPM E Maj)` vs `138 BPM C Min` 舞曲节奏 | 旋律 `0.127`，和弦 `0.0`，**成功触发 `unrelatedWarning = True`** | ✅ PASS |
| **Case 9** | **纯打击乐 / 无主唱音轨门控** | `18s` 纯打击/噪声（无音高人声）vs Kondo | `quality = insufficient_vocal_signal`，`voicedRatio = 0.0`，`noteCount = 0`，`melody_correspondence = null`（拒绝乱打分） | ✅ PASS |
| **Case 10** | **损坏音频隔离 & 混音人声门控** | 损坏 `.mp3` 上传；对未执行 Demucs 的音轨请求 Phrase Remix | 上传返回 HTTP `400` 并自动清理目录；混音接口诚实返回 `status = stems_required`（拒绝使用完整混音糊弄） | ✅ PASS |

---

## 8. 历史背景、音乐库、学术文献与 RAG DeepSeek 集成

- **MusicBrainz / OpenAlex / Crossref（`backend/services/discovery.py`）**:
  - 联网测试实测返回：MusicBrainz A/B 录音与作品条目检索正常（本次查询双曲均命中候选，受 MusicBrainz 词条自身关系标注缺失影响 `sharedWorkEvidence = []`，未做人工兜底假链接）；学术库（OpenAlex + Crossref）实测返回 **`16` 篇论文**，含真实可验证 DOI（如 `10.1353/amu.00003`、`10.56040/slle2314`、`10.17613/9hg87-v8r36` 等）。
  - 所有来源严格标注 5 级证据等级：`verified_historical_record`、`music_database_record`、`acoustic_analysis_finding`、`unverified_hypothesis`、`ai_interpretation`。
  - 可选网页检索接口支持 **Tavily / Brave Search**（未配置密钥时显式提示 `not_configured`，不影响核心三库检索）。
- **RAG DeepSeek（`backend/services/ai_assistant.py`）**:
  - 每次生成都会向模型传入真实 MIR 数据摘要、对齐与移调信息、歌词与 MusicBrainz/OpenAlex/Crossref 检索上下文，区分 `general`（面向大众）与 `researcher`（学术研究者）两种模式，强制结构化输出 5 个板块并禁止编造 DOI、发行年份或未测指标。未配置密钥时前端完整本地功能不受阻，API 诚实返回 `not_configured`。

---

## 9. 仍存在的局限性与后续改进建议

1. **旋律精度极限**：当前人声 F0 采用约束在 `E2–A5` 的 `pYIN`（配合 Demucs 分轨）。在伴唱和声叠唱、极强失真混响或轻声气息段落仍存在 ±2 半音偏差（本次真声实测平均误差 `2.19 st`）。后续可在服务器算力充裕时评估接入 `RMVPE` / `CREPE` 提升滑音与气声连续性。
2. **倍半拍混淆风险**：在强切分鼓点或 `~138 BPM` 舞曲（`Case 8`）中，`canonicalize_tempo` 将双倍节拍折半至 `~69 BPM` 后会与慢歌接近，因此在 `similarity.py` 中已明确声明“速度接近不能作为改编证据”。
3. **跨语种历史关系覆盖率**：MusicBrainz 中文/日语老歌跨语言 `work relation` 覆盖并不完备（例如两首歌各自有 Recording 记录但未在社区数据库绑定同一 Work MBID），此时需要 OpenAlex/Crossref 文献与可选人工/Web Search（Tavily/Brave）辅证，并在 UI 中如实呈示证据等级。
