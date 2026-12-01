# Melody Lab V4 — Quantitative Metrics Guide (`METRICS_GUIDE.md`)

This guide explains every quantitative metric computed by Melody Lab (`ANALYSIS_VERSION = "4.0.0"`), written cleanly so both non-musicians and researchers know exactly **what each number measures, how it is computed, its denominator, what it cannot prove, and how to verify it**.

---

## 1. Aligned Vocal Pitch Agreement (`对齐后人声音高一致率`)
1. **What it measures**: How often the two tracks' singing voices hit the same melodic pitch height (within a strict `±1.0` semitone tolerance) at corresponding moments in time, after aligning key transposition and constant octave offsets between vocalists (e.g., male vs female voice).
2. **How it is calculated**:
   - Extract fundamental frequency (F0) from separated vocals (`vocals.wav`, `E2–A5`, `pYIN`, `voiced_probs >= 0.16`, 5-frame median filter).
   - Sample along each matched DTW phrase segment every `0.30s`; map Track A's timestamp `tA` to Track B's aligned timestamp `tB` using `timeMap`.
   - Transpose Track B by `bestShiftSemitones` and fold constant vocal register octaves (`round(median(diff) / 12) * 12`).
   - Count frames where `|midi_A - midi_B_aligned| <= 1.0`.
3. **Denominator & comparison scope**: Total jointly voiced vocal samples inside `matchedSegments` (`evaluatedFrames`, e.g., `n = 252` frames on Kondo vs Chan). Silent intros, instrumental solos, and unmatched segments are excluded from the denominator, while `validVocalCoverage` reports how many singing-active frames overlapped.
4. **How to interpret**: `55%` means that across the `252` jointly voiced aligned moments, `55%` fall within one semitone (`±1.0 st`). It explicitly represents **aligned frame-level pitch agreement**, NOT exact musical score equality.
5. **What it CANNOT prove**: It cannot prove historical copying or composer intent by itself, nor does a `55%` score mean 45% of the melody was rewritten (vibrato, melisma, phrasing delays, or harmonic mix bleed reduce exact frame overlap).
6. **Error sources**: Residual backing instruments in unseparated mixes (`polyphonic_mix_caution`), vibrato oscillations crossing 1.0 semitone, sub-octave pYIN errors, or timing offsets inside fast passages.
7. **Corresponding UI chart**: **Overview Multi-Dimension Chart** + **Musical Evidence → Melody & Structure** (Plain Contour / Piano Roll + Local Similarity Curve `Vocal Pitch` layer).
8. **Real-audio verification**: Verified on Kondo vs Chan real MP3s (`55%`, `2.19 st` mean error), identical self-repeat (`100%`), hard negative `I–V–vi–IV` pair (`25.9%`), easy negative (`12.7%`), and pure percussive track (`score = null / N/A`, `insufficient_vocal_signal`).

---

## 2. Note Event Match Rate & Relative Interval Match Rate (`音符事件匹配率与相对音程一致率`)
1. **What they measure**:
   - **Note Event Match Rate**: Discrete segmented sung note-to-note pitch agreement (`±1.0 st`) after aligning note onset timestamps via `timeMap`.
   - **Relative Interval Match Rate**: Agreement on melodic step direction and interval size (`Δmidi` between consecutive note pairs within `3.0s` spacing), regardless of overall transposition.
2. **How they are calculated**: Pairs each quantized note in `melA.notes` inside `matchedSegments` to the nearest note in `melB.notes` within `±0.50s` around mapped `tB`, then evaluates note pitch difference `<= 1.0 st` (`noteEventMatchRate`) and consecutive note-interval difference `<= 1.0 st` (`intervalMatchRate`). Also measures median note duration ratio (`noteDurationRatioMean`).
3. **Denominator & comparison scope**: `evaluatedNotePairs` inside matched segments (`n = 122` note pairs on Kondo vs Chan), requiring at least `6` paired notes (otherwise `N/A`).
4. **How to interpret**: On Kondo vs Chan, `Note events: 64% (n=122)` and `Intervals: 54%` show that discrete note transitions preserve shared contour better than raw 0.30s frame slices.
5. **What they CANNOT prove**: Automatic pYIN note segmentation splits sustained vibrato notes differently across singers; differences do not imply sheet-music changes without manual proofreading.
6. **Error sources**: Breathy phrase endings splitting single long syllables into multiple short MIDI notes, micro-timing rubato (`±0.50s` pairing edge).
7. **Corresponding UI chart**: **Musical Evidence → Melody & Structure → Piano Roll Mode** (matched notes highlighted in emerald green; downloadable `.mid` files).
8. **Real-audio verification**: Computed on real Kondo vs Chan vocals (`noteEventMatchRate = 0.639`, `intervalMatchRate = 0.540`).

---

## 3. Transposed Chord Root Match & Root+Quality Match (`和弦根音一致率 / 根音+性质一致率`)
1. **What they measure**:
   - **Root Match**: Agreement on the harmonic bass/root pitch class (`C..B`) after transposing Track B into Track A's pitch space.
   - **Root+Quality Match**: Agreement on **both** the root pitch class AND the chord quality (`Major`, `Minor`, `7th`, `dim`, `aug`).
2. **How they are calculated**: Beat-synchronous CQT chroma templates (24 triads + 12 dominant 7ths + `N.C.` threshold `< 0.58`), compared at aligned beat midpoints inside `matchedSegments` via `timeMap`.
3. **Denominator & comparison scope**: Comparable recognized chord windows (`comparableWindows`, `n = 67` on Kondo vs Chan) excluding any window where either song is tagged `N.C.` (whose share is reported transparently via `ncRatioA`, `ncRatioB`).
4. **How to interpret**: `Root match: 90% · Root+Quality match: 45%` means both songs move through almost the exact same underlying chord roots (`60/67`), while chord quality labels agree cleanly in `30/67` windows (e.g., Major/Minor/7th template ambiguities or orchestration voicings). **Root match must NEVER be read as "90% of full chords are identical."**
5. **What they CANNOT prove**: Automated chord template differences (`Em` vs `G` vs `E7`) do NOT prove intentional arranger reharmonization without inspecting lead sheets/scores, nor do chord labels dictate fixed emotions.
6. **Error sources**: Bass inversions (slash chords), suspended chords (`sus2`/`sus4`), dense synth pads, or bleed from singing voices when instrumental stems are absent.
7. **Corresponding UI chart**: **Overview Multi-Dimension Chart** + **Musical Evidence → Harmony & Chords → Continuous Proportional Dual-Row Chord Timeline**.
8. **Real-audio verification**: Kondo vs Chan real MP3s (`Root = 90%`, `Root+Quality = 45%`); self-repeat (`100%`); 138 BPM C minor vs 67 BPM E major negative control (`Root+Quality = 0%`).

---

## 4. Structural Alignment Coverage A, Coverage B & Balanced Score (`对齐覆盖率 A / B`)
1. **What they measure**: What proportion of **Track A's** total duration and **Track B's** total duration align coherently under the optimal chromatic transposition (`bestShiftSemitones`).
2. **How they are calculated**: Exhaustive 12-shift search over 2.5 fps CQT frame chroma using slope-constrained DTW (`subseq=True` when track duration ratio `< 0.72`). Contiguous high-confidence segments require smoothed chroma similarity `>= 0.78`, minimum length `>= 6.0s`, and local pacing ratio `[0.65, 1.55]`.
   - `coverageA = matchedDurationA / durationA`
   - `coverageB = matchedDurationB / durationB`
   - Chart summary `score` uses the conservative **harmonic mean** `2 * covA * covB / (covA + covB)` (never `max(covA, covB)`).
3. **Denominator & comparison scope**: Track A's full duration for `coverageA`; Track B's full duration for `coverageB`.
4. **How to interpret**: Showing `Cov A: 92% · Cov B: 32.5%` (observed in Case 6, matching a `30s` clip against an `85s` recording) immediately clarifies that nearly all of A sits inside a sub-part of B—rather than exaggerating whole-song similarity.
5. **What they CANNOT prove**: Chroma alignment coverage measures harmonic progression overlap—NOT vocal melody retention and NOT historical borrowing (generic `I–V–vi–IV` loops can score high alignment yet belong to unrelated melodies, as demonstrated in Case 7).
6. **Error sources**: Short repetitive intros, fade-outs, key changes mid-song (modulation breaks fixed single-shift alignment).
7. **Corresponding UI chart**: **Dual-Track Synchronized Timeline (Alignment Ribbon Bridge)** + **Cross-Similarity / Self-Similarity Matrices** + **Overview**.
8. **Real-audio verification**: Kondo vs Chan (`+5 st`, `covA = 95.6%`, `covB = 94.0%`, balanced `94.8%`); `+3 st` pitch-shifted positive control (`-3 st`, `covA = 91.4%`); `1.12x` time stretch (`covA = 90.3%`); `30s vs 85s` subsequence (`covA = 92.0%`, `covB = 32.5%`).

---

## 5. Primary BPM, Tempo Candidates & Pacing Difference (`主拍速度候选与相对差`)
1. **What they measure**: Estimated primary rhythmic pulse (BPM), alternative metrical octave candidates (`half`, `detected`, `double`), and relative tempo difference `|bpmA - bpmB| / min(bpmA, bpmB)`.
2. **How they are calculated**: Extracts onset strength + `librosa.feature.tempogram`, ranks half-time, detected, and double-time pulse energy support instead of blindly dividing every tempo `> 114 BPM` by 2.
3. **Denominator & scope**: Whole-track onset envelope; stability is measured via `1 - CV(inter-beat intervals)`.
4. **How to interpret**: Kondo/Chan show `half = 66.96 BPM (support 1.00)` vs `detected = 133.93 BPM (support 0.95)`, flagged `ambiguous_octave` transparently rather than pretending double-time did not appear.
5. **What they CANNOT prove**: Shared or half/double BPM across two tracks is common across entire pop genres and provides zero evidence of musical borrowing or adaptation.
6. **Error sources**: Unclear drums/percussion (rubato ballads), syncopated hi-hats doubling perceived tempo.
7. **Corresponding UI chart**: **Musical Evidence → Rhythm & Stems → Candidate BPM Hierarchy**.
8. **Real-audio verification**: Kondo vs Chan (`66.96 vs 66.96 BPM`, `0.0%` diff); `1.12x` time stretch (`62.5 vs 72.12 BPM`, `tempo_rhythm` preserved via DTW warping).

---

## 6. Demucs Stem Signal Energy & Loudness Timeline (`分轨能量比例与响度曲线`)
1. **What they measure**: Root-mean-square signal loudness (`dB`) of `working`, `vocals`, `instrumental`, `drums`, `bass`, and `other` stems across time bins (`energyTimeline`), plus `vocalToInstrumentalDb`.
2. **How they are calculated**: `20 * log10(rms)` over aligned audio chunks (`48` time slices for `energyTimeline`).
3. **Denominator & scope**: Computed strictly when Demucs 4-stem WAV files exist.
4. **How to interpret**: Shows physical acoustic energy balance (`vocals -18.6 dB`, `drums -23.61 dB`, `bass -23.96 dB`, `other -20.94 dB` on Kondo).
5. **What they CANNOT prove**: Louder dB does NOT measure artistic importance or singer emotion; the `Other` stem represents unattributed non-drum/non-bass accompaniment and CANNOT be assumed to be guitar, piano, or strings without human listening.
6. **Error sources**: Demucs source leakage between guitars/synths and vocals.
7. **Corresponding UI chart**: **Musical Evidence → Rhythm & Stems** + **Audio Studio (Stems Player)**.
8. **Real-audio verification**: Verified on Kondo & Chan cached Demucs stems (`vocalsDb -18.6`, `instrumentalDb -19.3`, `drumsDb -23.61`, `bassDb -23.96`, `otherDb -20.94`).

---

## 7. Multilingual Lyric Semantic Cosine (`多语种歌词语义相似度，可选模块`)
1. **What it measures**: Vector-space thematic neighborhood similarity when a local multilingual sentence embedding model (e.g. `intfloat/multilingual-e5-small` / `BGE-M3`) is installed. Character/word Jaccard overlap was permanently removed.
2. **How it is calculated**: Optional `sentence_transformers` normalized dot product over proofread full lyrics and paired lines (`status = "embedding_model_not_installed"` with `semanticSimilarity = null` if absent).
3. **Scope**: Only valid when proofread lyrics exist for both tracks; Hanzi-only text never infers Cantonese (`detectedCode = "unknown"`).
4. **How to interpret**: Cosine proximity reflects thematic/domain closeness in embedding space, NOT literal `% identical meaning`.
5. **What it CANNOT prove**: High embedding cosine cannot prove translation, copyright licensing, or direct lyrical borrowing without qualitative/historical comparison.
6. **Corresponding UI chart**: **Musical Evidence → Lyrics & Language → Universal Cross-Lingual Lyric Comparison**.
7. **Real-audio verification**: Tested in Case 11 (`hanziOnlyDetectedCode = "unknown"`, `/api/lyrics/compare` gracefully reports `missing_lyrics` / `embedding_model_not_installed` without faking numbers).
