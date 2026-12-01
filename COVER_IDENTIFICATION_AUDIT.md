# Melody Lab V5.0.0 — Cover Song Identification 核心算法审计与泛化验证报告

> **项目仓库**: `https://github.com/liyongjinli36-rgb/melody-lab.git`  
> **研究主题**: HKUST(GZ) UCUG 2603 *East Asian Popular Music Final Project* — *Does a Melody Have a Nationality? One Melody, Three Songs, Two Cultures.*  
> **基准版本**: `176eab7` (`V4.0.0`) → **`ANALYSIS_VERSION = "5.0.0"`（Serrà CSI + 两阶段局部多片段对齐重构）**

---

## 1. 原算法错误分析（为何《夕焼けの歌》正常而《未来へ vs 后来》崩溃）

在 V4 (`176eab7`) 架构下，[alignment.py](file:///Users/lyj/Desktop/coding/东亚音乐网站/backend/services/alignment.py) 使用全局单条 `librosa.sequence.dtw(step_sizes_sigma=[[1,1],[2,1],[1,2]], subseq=True)`，未传入 `weights_mul` / `weights_add`。真实对比实验定位出四个根本性算法缺陷：

1. **未加权非对角步长折价漏洞（Skip-Frame Bias）**：  
   在 `librosa.sequence.dtw` 默认 `weights_mul=[1, 1, 1]`、`weights_add=[0, 0, 0]` 下，`[2,1]` 与 `[1,2]` 步每跨越两帧的累计代价仅计入一次终点单元格代价，而在 `subseq=True` 模式下 `[2,1]` 对固定查询轴更是等价于 50% 代价折价。这导致对齐器系统性规避正常的 `1:1` 节拍推进，把大量 `[1,1]` 路径坍缩成交替的 `[2,1]/[1,2]` 锯齿跳帧。
2. **连续单一子序列无法处理 TV Edit 与结构增删**：  
   **東山奈央《未来へ》(TVアニメ「月がきれい」EDIT ver., `155.48s`)** 为单副歌/精简电视剪辑版，而 **刘若英《后来》(`341.40s`)** 包含长前奏、两段完整主歌、桥段及三次重复副歌。强迫一条从头连到尾的连续 DTW 路径被迫跨过长段不对应的间奏与重复段落，从而把局部错误时间和声映射传给下游旋律/和弦打分。
3. **不支持一对多（One-to-Many）重复副歌与段落重排**：  
   同一原曲片段在长版改编中多次出现时，单路径 DTW 只能对齐到其中某一处，其余重现段落要么被漏掉，要么把路径硬拉斜。
4. **同源识别（Work-level CSI）与录音时长覆盖率（Recording Coverage）混淆**：  
   短版 TV Edit（155.48s）与完整录音（341.40s）即使共享完全相同的作曲母题，全曲覆盖率也必然非对称；以 `coverage` 调和平均直接充当对齐/同源主分，会系统性低估剪辑版/串烧/重混案例。

当上游时间映射错乱与锯齿压缩发生后，下游在 V4 中直接用错位的时间表对比 F0 与和弦，导致实测异常跌落（用户实测 V4 问题基线：`pitch=34%`, `noteEvents=38%`, `intervals=37%`, `root=26%`, `exactChord=16%`）。

---

## 2. DTW 路径步长与对齐诊断

[benchmark_csi.py](file:///Users/lyj/Desktop/coding/东亚音乐网站/backend/tests/benchmark_csi.py) 在同一对真实缓存录音上直接对比了三套步长配置：**Legacy 无权重子序列 DTW**、**公平加权子序列 DTW (`weights_mul=[1.0, 2.1, 2.1]`, `weights_add=[0.0, 0.06, 0.06]`)** 以及 **V5 两阶段 CSI + 0.10s 精细段内 DTW**：

| 真实同源曲对 | 方法配置 | Best Shift | `[1,1]` 步数 | `[2,1]` 步数 | `[1,2]` 步数 | 对角步占比 (`diagRatio`) | 说明 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **近藤《夕焼けの歌》 vs 陈慧娴《千千阙歌》** | Legacy 无权重子序列 DTW | `+5 st` | 56 | 245 | 223 | **0.107 (10.7%)** | 大量锯齿跳帧，仅因两曲长度与结构巧合接近才未彻底错位 |
| **近藤《夕焼けの歌》 vs 陈慧娴《千千阙歌》** | Fair-Weight 子序列 DTW | `+5 st` | 707 | 28 | 6 | **0.954 (95.4%)** | 消除跳帧偏置 |
| **近藤《夕焼けの歌》 vs 陈慧娴《千千阙歌》** | **V5 两阶段 CSI + 0.10s Fine DTW** | **`+5 st`** | Coarse 672 / **Fine 2646** | Coarse 36 / Fine 158 | Coarse 10 / Fine 54 | Coarse 0.936 / **Fine 0.926** | 0.10s 精细路径保持 92.6% 对角推进 |
| **東山奈央《未来へ》 vs 刘若英《后来》** | Legacy 无权重子序列 DTW | `+2 st` | **12** | 138 | 100 | **0.048 (4.8%)** | **238/250 步为非对角跳帧**，对应复现问题中 `12 vs 238` 的坍缩 |
| **東山奈央《未来へ》 vs 刘若英《后来》** | Fair-Weight 子序列 DTW | `+2 st` | 307 | 38 | 5 | **0.877 (87.7%)** | 单段已恢复正常节奏映射，但仍缺分段与重复副歌处理 |
| **東山奈央《未来へ》 vs 刘若英《后来》** | **V5 两阶段 CSI + 0.10s Fine DTW** | **`+2 st`** | Coarse 535 / **Fine 2977** | Coarse 137 / Fine 269 | Coarse 113 / Fine 173 | Coarse 0.682 / **Fine 0.871** | 成功拆出 4 个局部同源片段（含重复副歌），精细对角率达 **87.1%** |

---

## 3. Cover Song Identification 方法评估与对比

### 3.1 本地运行环境与 MIR 库盘点

实测检查 `.venv` 可用依赖结果为：
- **未安装**：`essentia=False`, `crepe=False`, `torchcrepe=False`, `basic_pitch=False`。
- **已安装**：`librosa 0.11.0`, `numba 0.60.0`, `scipy 1.13.1`, `scikit-learn`, `torch 2.8.0`, `demucs`。

因此无法直接调用二进制 C++ `essentia.standard.ChromaCrossSimilarity` / `CoverSongSimilarity`，而采用经典 Serrà et al. (2009) 论文等价纯 Python + Numba JIT 算法栈在 [csi.py](file:///Users/lyj/Desktop/coding/东亚音乐网站/backend/services/csi.py) 中独立实现并对齐验证：

| 算法模块 | 实现方式与参数 | 实测结论与设计取舍 |
| --- | --- | --- |
| **CQT Chroma + Delay Embedding** | `0.40s` 粗粒度 12 维归一化 CQT Chroma 拼接 `m=7` 延迟嵌入（覆盖 `2.8s` 和声演变上下文） | 大幅抑制单帧和弦撞车导致的假阳性，把非同源流行抒情曲 `qmaxNorm` 压低至 `0.066–0.112` |
| **OTI (Optimal Transposition Index)** | 全局平均 Chroma 圆形相关峰值估计 `otiShift` | **保留作为诊断字段，但不替代 12 调全搜索**：实测 Kondo/Chan 上全局平均 `otiShift = -2`（因副歌与编曲密度分布不均），而真移调与 Smith-Waterman 12 移调峰值稳健为 `+5` |
| **Mutual k-NN Cross-Recurrence Plot (CRP)** | `k_frac=0.095` 双向互近邻 + `min_sim=0.72` 阈值二值矩阵（匹配 Serrà / Essentia CRP 思想） | 过滤全局调性/常用和弦套路的广泛稀疏相似点，只保留沿对角线成串出现的共有进行 |
| **Numba `@njit` Serrà Smith-Waterman (`Qmax`)** | `diag [1,1]: +1.0`, `step [2,1]/[1,2]: +0.82`, gap open `0.85`, gap extend `1.0` | 计算 `Qmax`、长度归一化 `qmaxNorm = Qmax / minLen` 以及 12 移调间的显著性 Z-score (`shiftZScore`) |
| **迭代多片段回溯（Multi-Segment Extraction）** | 仅屏蔽已提取轨迹周围 `±12` 帧（`±4.8s`）窄走廊并过滤 A/B 双重重叠 ≥55% 的回声 | 既支持段落乱序、片段删减，又支持同一副歌在一首歌中出现多次（One-to-Many `occurrenceIndex`） |

---

## 4. 真实跨语种案例实测结果

在保留各自原唱 MP3 持久化文件与 `htdemucs` 四分轨缓存前提下，V5 全流程在两对真实跨语种商业改编作品上的实测结果如下：

### 4.1 案例一：近藤真彦《夕焼けの歌》(307.97s) vs 陈慧娴《千千阙歌》(299.11s)
*来源：`.venv/bin/python -u -m backend.tests.benchmark_csi` (`POS1_Kondo_vs_Chan`)*

- **CSI 判定**: `bestShift = +5 st`（对比 `otiShift = -2 st`），`qmax = 682.62`，`qmaxNorm = 0.92`，`shiftZScore = 140.25`，`csiStatus = "strong_shared_material"`
- **录制覆盖率**: `coverageA = 0.979 (97.9%)`，`coverageB = 0.974 (97.4%)`，匹配段数 `1` (`4.0–305.6s ↔ 4.0–295.2s`, `chroma = 0.917`, `fineDiagRatio = 0.926`)
- **声部旋律对应**: `score = 0.651 (65.1%)`，移调前原始音高一致率 `rawPitchAgreement = 0.015 (1.5%)` → 移调后 `65.1%`，音符事件匹配 `0.705 (70.5%)`，相对音程一致率 `0.607 (60.7%)`
- **对齐和声匹配**: `rootMatchRate = 0.881 (88.1%)`，`exactMatchRate (Root+Quality) = 0.433 (43.3%)`

### 4.2 案例二：東山奈央《未来へ》(TV EDIT, 155.48s) vs 刘若英《后来》(341.40s)
*来源：`audit_real_audio.py` 全栈 FastAPI + JobManager 实测（`elapsedSec = 43.68s`）及 `benchmark_csi.py` (`POS2_Toyama_vs_Liu`)*

- **基础与速度**: `72.12 vs 72.12 BPM`（`rawBpm = 144.23` vs `144.23`，Tempogram 半速 `relativeSupport = 1.0`），估算调性 `F Major` vs `Eb Major`
- **CSI 判定**: `bestShift = +2 st`（`otiShift = +2`），`qmax = 123.71`，`qmaxNorm = 0.323`，`shiftZScore = 15.17`，`csiStatus = "strong_shared_material"`，`unrelatedWarning = False`
- **多片段与一对多重复对齐结果（共 4 段，平均匹配 Chroma `0.841`，`fineDiagRatio = 0.871`）**：
  - `Matched Section 1`: `A 2.0–146.4s ↔ B 154.4–290.8s` (`chroma = 0.828`, `fineDiagRatio = 0.866`)
  - `Matched Section 2 (Repeat #2)`: `A 18.8–82.4s ↔ B 30.0–90.8s` (`chroma = 0.869`, `fineDiagRatio = 0.909`)
  - `Matched Section 3 (Repeat #3)`: `A 18.8–118.4s ↔ B 78.0–175.6s` (`chroma = 0.841`, `fineDiagRatio = 0.900`)
  - `Matched Section 4 (Repeat #3)`: `A 86.8–148.0s ↔ B 3.2–67.6s` (`chroma = 0.844`, `fineDiagRatio = 0.793`)
- **录制覆盖率**: `coverageA = 0.939 (93.9%)`，`coverageB = 0.842 (84.2%)`（各自独立并集区间占比，不再被短/长版差压扁）
- **声部旋律对应**:
  - 移调前原始音高一致率 **`rawPitchAgreement = 9% (0.09)`** → 移调 `+2 st` 后 **`pitchAgreement = 61.4% (0.614)`**（`n = 420` 有效双声部帧）
  - 音符事件匹配率 **`70.3%`**（`n = 138` 音符对）
  - 相对音程一致率 **`56.9%`**
  - 有效声部可靠段落数：**`3 / 4`**（纯乐器/弱人声段不拉低均值）
- **对齐和声匹配**: `Root match = 52.5%`（`40` 窗口）、`Root+Quality match = 35.0%`、`N.C. = 0% / 0%`
- **端到端下游输出**: 生成合法 MIDI (`1478 B`)、混音试听 WAV `ready` (`2,787,160 B`, `+2 st`)、`23` 个 16s 试听乐句窗口；MusicBrainz 返回 4 条记录与 `2 节点 / 1 边` 图谱（注：沙盒内无外网访问，OpenAlex/Crossref 论文数为 `0`，无 API Key 时 AI 助手安全返回 `not_configured`）。

---

## 5. 独立正负对照测试结果

### 5.1 泛化基准测试（[benchmark_csi.py](file:///Users/lyj/Desktop/coding/东亚音乐网站/backend/tests/benchmark_csi.py)，共 13 组场景，exit code `0`, `failures = []`）

重点构造了 **4 组真实流行抒情歌负对照**（四首 1989–2017 年东亚抒情名曲交叉错配），检验 CSI 是否会被相似年代、慢板配器与常见流行和声骗过：

| 对照类别 | 测试曲对 | Best Shift | `qmaxNorm` | `shiftZScore` | `csiStatus` | `covA / covB` | `unrelatedWarning` | 旋律 / 和弦输出状态 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **正对照 1** | Kondo vs Chan（真实改编） | `+5` | **0.920** | **140.25** | `strong_shared_material` | `0.979 / 0.974` | `False` | `mel=0.651`, `root=0.881` |
| **正对照 2** | Toyama TV vs Liu（真实改编） | `+2` | **0.323** | **15.17** | `strong_shared_material` | `0.939 / 0.842` | `False` | `mel=0.614`, `root=0.525` |
| **真歌负对照 1** | Kondo《夕焼け》 vs Liu《后来》 | `+1` | **0.0656** | **2.22** | `no_reliable_shared_material` | `0.0 / 0.0` (0 segs) | **`True`** | **`suspended_low_alignment`** |
| **真歌负对照 2** | Chan《千千》 vs Liu《后来》 | `+1` | **0.0669** | **1.73** | `no_reliable_shared_material` | `0.0 / 0.0` (0 segs) | **`True`** | **`suspended_low_alignment`** |
| **真歌负对照 3** | Kondo《夕焼け》 vs Toyama《未来へ》 | `+4` | **0.0898** | **2.14** | `no_reliable_shared_material` | `0.0 / 0.0` (0 segs) | **`True`** | **`suspended_low_alignment`** |
| **真歌负对照 4** | Chan《千千》 vs Toyama《未来へ》 | `-1` | **0.1119** | **3.98** | `no_reliable_shared_material` | `0.0 / 0.0` (0 segs) | **`True`** | **`suspended_low_alignment`** |
| **伴奏对照 1** | Toyama `instrumental.wav` vs Liu 全混 | `+2` | 0.323 | 15.17 | `strong_shared_material` | `0.939 / 0.842` | `True` *(见第 6 节)* | `mel=0.118 (polyphonic_mix_caution)`, `root=0.575` |
| **伴奏对照 2** | Kondo `instrumental.wav` vs Chan 全混 | `+5` | 0.920 | 140.25 | `strong_shared_material` | `0.979 / 0.974` | `False` | `mel=insufficient_vocal_signal (None)`, `root=0.881` |
| **段落重排** | Kondo `[A, B]` vs `[B, A]` | `0` | 0.4682 | 13.85 | `strong_shared_material` | `0.890 / 0.890` (2 segs) | — | 准确配对 `A:2–33.6 ↔ B:38.4–70` 与 `A:38–70 ↔ B:2–34` |
| **`+3` 半音移调** | Chan 35s vs `+3 st` | `-3` | 0.9756 | 23.23 | `strong_shared_material` | `0.903 / 0.903` | — | `fineDiagRatio = 1.0`, `chroma = 0.990` |
| **`1.12x` 变速** | Kondo 35s vs `1.12x` | `0` | 0.9578 | 26.94 | `strong_shared_material` | `0.869 / 0.896` | — | `fineDiagRatio = 0.861`, `chroma = 0.934` |

### 5.2 全栈 API 回归套件（[audit_real_audio.py](file:///Users/lyj/Desktop/coding/东亚音乐网站/backend/tests/audit_real_audio.py)，11/11 通过，exit code `0`, `failures = []`）

- **Case 1 (真实 Toyama/Liu 全栈)**: 已如第 4.2 节所述全部通过。
- **Case 2 (`55–87s` 片段偏置)**: `bestShift=+2`, `coverageA=0.775`, `startA=2.0–24.8s ↔ startB=20.4–44.8s`。
- **Case 3 (35s 自身自比)**: `shift=0`, `coverageA=0.903`, `melody=1.0`, `harmony=1.0`, `tempo=1.0`。
- **Case 4 (`+3` 半音移调)** & **Case 5 (`1.12x` 变速)**: `shift=-3` (`chroma=0.992`) 与 `shift=0` (`covA=0.857`, `72.12 vs 78.12 BPM`) 通过。
- **Case 6 (非对称 `20–50s` vs `0–85s`)**: 主对齐段精确定位 **`startB=21.6s, endB=48.4s`**（`fineChroma=0.995, fineDiagRatio=0.97`），同时多段检索识别出 `0–85s` 内副歌重现段使并集 `coverageB=0.522`。
- **Case 7 (`I–V–vi–IV` 强负对照)** & **Case 8 (`138 BPM Cm` 弱负对照)**: 均准确触发 `unrelatedWarning = True`（Case 7 虽共享和弦套路，但旋律仅 `0.133` 被拒绝；Case 8 旋律与和弦均挂起 `None`）。
- **Case 9 (纯打击乐)**、**Case 10 (异常文件 400 & 无 Demucs 混音拦截 `stems_required`)**、**Case 11 (多语种零污染 & AI 引文校验)**：全部通过。

---

## 6. 典型失败与边界案例分析

1. **未分轨清澈钢琴伴奏触发假性人声边界 (`INST1_ToyamaInst_vs_LiuMix`)**：  
   在跳过 Demucs 的条件下直接将 Toyama 的纯伴奏音轨作为混合音输入，因其前奏/间奏包含清晰单旋律线条的钢琴与弦乐（落入 E2–A5 音域），`pYIN` 仍检出 `voicedRatio = 0.152 >= 0.06`，未触发 `insufficient_vocal_signal` 门控（被标为 `polyphonic_mix_caution`），最终跨人声对比得出低分 `0.118` 并触发 `unrelatedWarning = True`（而实际运行完整 Demucs 流程时，纯伴奏轨分得的 `vocals.wav` 接近静音，`voicedRatio` 将跌破阈值并干净抑制旋律打分，正如 `INST2_KondoInst_vs_ChanMix` 中 `voicedRatioA = 0.042` 准确返回 `None`）。
2. **`NEG4_Chan_vs_Toyama` 修复前残留片段缺陷（已发现并修复）**：  
   初版 Benchmark 运行中，`NEG4`（两首无关的慢板歌曲）虽已正确判为 `csiStatus = "no_reliable_shared_material"`（`qmaxNorm = 0.1119`），但因 `shiftZScore = 3.98 >= 3.4` 绕过了原有局部清空条件，导致 Stage 2 DTW 仍输出了 `6` 段伪分段与虚高 `coverageB = 0.80`。现已在 [csi.py](file:///Users/lyj/Desktop/coding/东亚音乐网站/backend/services/csi.py#L393-L397) 修正为：**只要全局 CSI 为 `no_reliable_shared_material`，无条件清空 `segments`**，复测 `NEG4` 已归零（`numSegs = 0, coverageA = 0.0, coverageB = 0.0`）。
3. **跨编曲和弦品质差异（`未来へ vs 后来` Root `52.5%` vs Exact `35.0%`）**：  
   《未来へ》为日系清水琴声+弦乐铺底，而《后来》引入流行摇滚节奏与丰满的延伸/七和弦代换（如 I–iii–vi 与属七转位），在 Beat-synchronous CQT 模板下，低音转位或延留音易使 `Root+Quality` 精确标签从大三和弦跳变为 `m7`/`7` 或关联小三和弦，使完整匹配率明显低于纯根音进行一致率。
4. **`otiShift = -2` 与真实 `+5 st` 的分歧**：  
   在 Kondo vs Chan 上仅用全曲平均 Chroma 计算 OTI 会得出 `-2 st`，证明“单靠 OTI 预选移调”在长前奏或织体比重失衡的商业录音上不可靠，必须保留 V5 的全部 12 半音 Smith-Waterman 并行扫描。

---

## 7. 局部乐句对齐时间精度分析

V5 采用 **Stage 1 (`0.40s` 粗粒度 CSI 分段) → Stage 2 (`0.10s`, 10 fps CQT + Vocal-Weighted Onset 公平加权 DTW)** 构建独立 `fineTimeMap`：

- **精确时间基准验证 (`Case 6` `20–50s` 子片段 vs `0–85s` 原曲)**：  
  真实起始偏移为 `20.0s`，剔除片头 2.0s 静音窗口后对应 `tA = 2.0s ↔ tB = 22.0s`。V5 提取出的 `seg_1` 为 `tA = 2.0–28.8s ↔ tB = 21.6–48.4s`，其中中段关键点精确落地于 **`(10.0s ↔ 30.0s)`、`(... 20.0s ↔ 40.0s)`、`(28.0s ↔ 48.0s)`**，时间偏移误差 `<= 0.4s`（接近粗步长边界误差上限），精细对齐 Chroma 达 **`0.995`**，`fineDiagRatio = 0.970`。
- **乱序重组控制 (`REORDER_AB_vs_BA`)**：  
  在将 Kondo `[A(15–50s), B(85–120s)]` 与颠倒版 `[B, A]` 对比时，V5 在 `1.5s` 静音隔断附近完整找回两段交叉映射（`A:2.0–33.6 ↔ B:38.4–70.0` 与 `A:38.0–70.0 ↔ B:2.0–34.0`），`fineDiagRatio` 分别为 **`0.994`** 与 **`0.968`**，未发生局部线性回归歪曲。
- **跨语言真实改编 (`未来へ vs 后来`)**：  
  4 个对齐段精细对角率达到 **`0.793–0.909`**（整体 `0.871`），不再出现旧版将 1 秒音频压缩到 0.3 秒跳帧的问题。

---

## 8. 改动前后定量对比表

| 评估对象 / 指标 | V4 (`176eab7`) 实测基线 | V5 (`5.0.0`) 实测结果 | 变化归因 |
| --- | --- | --- | --- |
| **《未来へ》vs《后来》· `[1,1]` 对角步占比** | **`4.8%`** (`12 / 250`) | **Coarse `68.2%` / Fine `87.1%`** (`2977 / 3419`) | `weights_mul/add` 修复跳帧折价 + 0.10s 精细段内重对齐 |
| **《未来へ》vs《后来》· 对齐方式与覆盖率** | 单一路径 `Cov A 92% / Cov B 38%` | 4 局部多段（含一对多副歌）**`Cov A 93.9% / Cov B 84.2%`**；CSI 单独报告 `Q/minLen=0.323, Z=15.17` | 同源分与时长覆盖解耦；识别出 B 中 3 次重现副歌/主歌 |
| **《未来へ》vs《后来》· 人声音高一致率 (`±1 st`)** | **`34%`** *(含错误跳帧)* | **Raw `9%` → Transposed `61.4%`** (`n=420`, 可靠段 `3/4`) | 消除错误时间窗口对齐与纯间奏段稀释 |
| **《未来へ》vs《后来》· 音符事件匹配率** | **`38%`** | **`70.3%`** (`n=138` 音符对) | 经 `fineTimeMap` 正交映射与八度折叠校正 |
| **《未来へ》vs《后来》· 相对音程一致率** | **`37%`** | **`56.9%`** | 稳定对齐窗内旋律轮廓一致性显著显现 |
| **《未来へ》vs《后来》· 和弦根音 / 全和弦** | **`26%` / `16%`** | **`52.5%` / `35.0%`** (`40` 窗口) | 去除非对应插曲错位比对 |
| **《夕焼けの歌》vs《千千阙歌》· DTW 对角率** | **`10.7%`** (`56 / 524`) | **Fine `92.6%`** (`2646 / 2858`) | 同等修复跨帧挤压 |
| **《夕焼けの歌》vs《千千阙歌》· 音高 / 音符 / 音程** | `55%` / `63.9%` / `54.0%` | **`65.1%` / `70.5%` / `60.7%`** | 0.10s 精细重对齐提升事件起止点对准 |
| **4 组无关华语/日系抒情歌负对照误报数** | *(未在 V4 测试)* | **`0 / 4` 误报**（全部 `no_reliable_shared_material` 并挂起下游分） | Mutual k-NN CRP + `m=7` 上下文抑制偶发和弦撞车 |

---

## 9. 尚未解决的局限性

1. **未安装重型神经音频与 C++ MIR 库**：当前环境中 `essentia`、`crepe`、`torchcrepe`、`basic_pitch` 均未安装，仍依赖 `librosa.pyin` 与 Demucs `htdemucs`。在气声唱法、极强混响或男女重唱段落，`pYIN` 仍存在八度跳变与滑音/颤音平滑误差风险（建议未来在 GPU 环境接入 RMVPE 或 CREPE）。
2. **全局单一移调假设（Mid-song Key Modulation 局限）**：V5 以全曲 12 移调最高 `Qmax` 选定单个全局最优移调量 `bestShiftSemitones`。对于末尾普遍“升半音/升全音转调”的抒情高潮段（Last-chorus modulation），转调后副歌会落入其它移调平面而未被并入同一最佳移调的匹配列表，或使该小节在下游对比中呈现移调失配。
3. **无 Demucs 分轨时的纯旋律伴奏识别盲区**：如第 6 节 `INST1` 所示，若用户关闭 Demucs 或仅分析含突出钢琴主旋律的纯伴奏音轨，`pYIN` 无法仅靠单音频率概率曲线区分“钢琴演奏旋律”与“人声演唱”。
4. **模板法对七和弦与低音转位敏感**：基于 Beat-synchronous CQT 余弦相似度的和弦标签仅能反映局部三音/七音组分布，`Root+Quality` 在丰富编曲改编中（如《未来へ》vs《后来》`35%`）会放大和声装饰音与转位差异。
5. **沙盒内无法访问外部学术检索**：本轮全栈审计中因测试沙盒禁网，OpenAlex/Crossref 在运行时返回 `0` 篇论文；真实线上检索需在联网环境触发或使用本地文献缓存。
