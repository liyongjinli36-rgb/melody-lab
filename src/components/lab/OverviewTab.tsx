import React from 'react';
import { AlertTriangle, CheckCircle2, HelpCircle, Play, BookOpen } from 'lucide-react';
import {
  AlignmentResult,
  AnalysisJob,
  DiscoveryResult,
  ResearchMode,
  TrackSlot,
  UploadedTrack,
} from '@/types/lab';
import { useAudio } from '@/audio/AudioContext';
import { useI18n } from '@/i18n/I18nContext';

interface Props {
  tracks: Partial<Record<TrackSlot, UploadedTrack>>;
  job: AnalysisJob;
  alignment?: AlignmentResult | null;
  discovery?: DiscoveryResult | null;
  researchMode: ResearchMode;
  exampleLoaded: boolean;
  onJumpToEvidence?: (tab?: 'melody' | 'harmony' | 'rhythm' | 'lyrics') => void;
}

export const OverviewTab: React.FC<Props> = ({
  tracks,
  job,
  alignment,
  discovery,
  researchMode,
  exampleLoaded,
  onJumpToEvidence,
}) => {
  const { engine } = useAudio();
  const { lang } = useI18n();

  const a = tracks.A;
  const b = tracks.B;
  if (!a || !b) return null;

  const pairKey = Object.keys(job.results.comparisons)[0] ?? '';
  const comparison = job.results.comparisons[pairKey];
  if (!comparison) return null;

  const firstPhrase = alignment?.phraseWindows?.[0];
  const hasSharedMbWork = (discovery?.musicbrainz.sharedWorkEvidence?.length ?? 0) > 0;
  const hasStems = a.stemsStatus === 'ready' && b.stemsStatus === 'ready';
  const anA = job.results.tracks[a.trackId];
  const anB = job.results.tracks[b.trackId];

  const pendingItems: string[] = [];
  if (!hasStems) {
    pendingItems.push(
      lang === 'zh'
        ? '尚未对两首歌全部运行 Demucs 人声/伴奏分离（目前基于混音信号提取，准确度受伴奏干扰）'
        : 'Demucs vocal/instrumental separation not yet completed on both tracks'
    );
  }
  if (!discovery) {
    pendingItems.push(
      lang === 'zh'
        ? '尚未执行历史资料与学术文献自动检索（可在下方第 04 节触发）'
        : 'Music database & academic literature search not yet run (see section 04 below)'
    );
  }

  const shift = alignment?.bestShiftSemitones ?? 0;
  const covA = alignment?.coverageA ?? 0;
  const covB = alignment?.coverageB ?? 0;
  const covAPct = Math.round(covA * 100);
  const covBPct = Math.round(covB * 100);
  const segCount = alignment?.matchedSegments?.length ?? 0;

  const melDim = comparison.dimensions.find((d) => d.id === 'melody_correspondence');
  const harmDim = comparison.dimensions.find((d) => d.id === 'harmony_correspondence');
  const tempoDim = comparison.dimensions.find((d) => d.id === 'tempo_rhythm');
  const melScorePct = melDim?.score !== null && melDim?.score !== undefined ? Math.round(melDim.score * 100) : null;
  const noteEvPct =
    melDim?.details?.noteEventMatchRate !== null && melDim?.details?.noteEventMatchRate !== undefined
      ? Math.round(melDim.details.noteEventMatchRate * 100)
      : null;
  const intervalPct =
    melDim?.details?.intervalMatchRate !== null && melDim?.details?.intervalMatchRate !== undefined
      ? Math.round(melDim.details.intervalMatchRate * 100)
      : null;
  const rootMatchPct = harmDim?.rootMatchRate !== null && harmDim?.rootMatchRate !== undefined ? Math.round(harmDim.rootMatchRate * 100) : null;
  const exactMatchPct = harmDim?.score !== null && harmDim?.score !== undefined ? Math.round(harmDim.score * 100) : null;

  const bpmA = anA?.features?.bpm ?? 0;
  const bpmB = anB?.features?.bpm ?? 0;
  const rawBpmA = anA?.features?.rawBpm ?? bpmA;
  const rawBpmB = anB?.features?.rawBpm ?? bpmB;
  const bpmDiffPct = bpmA > 0 && bpmB > 0 ? (Math.abs(bpmA - bpmB) / Math.min(bpmA, bpmB)) * 100 : 0;

  const localizedUnrelatedMsg =
    lang === 'zh'
      ? '检测到两首歌声学对齐较弱或核心旋律差距很大。当前录音未呈现出稳定的主旋律或和声序列对应，请勿仅凭个别局部特征推断存在改编关系。'
      : comparison.unrelatedMessage;

  const localizedPreserved =
    lang === 'zh'
      ? comparison.unrelatedWarning
        ? '两份录音之间未确认稳定共享的旋律线条或和声进行。'
        : [
            `Track A ${covAPct}% 与 Track B ${covBPct}% 的区间在和声结构上可对齐`,
            melScorePct !== null && melScorePct >= 45 ? `对齐后人声音高走势（±1.0 半音一致率 ${melScorePct}%）` : null,
            rootMatchPct !== null && rootMatchPct >= 65 ? `基本和弦根音进行（根音一致率 ${rootMatchPct}%）` : null,
          ]
            .filter(Boolean)
            .join('；') + '。'
      : comparison.researchSynthesis.whatIsPreserved;

  const localizedChanged =
    lang === 'zh'
      ? comparison.unrelatedWarning
        ? `两曲在音高轮廓、和声进行及速度（${bpmA.toFixed(1)} vs ${bpmB.toFixed(1)} BPM）上存在显著差异。`
        : [
            shift !== 0 ? `整体音调中心移调了 ${shift >= 0 ? `+${shift}` : shift} 个半音（Track B 相对 A）` : null,
            Math.abs(bpmA - bpmB) >= 1.5 ? `速度节奏差异（${bpmA.toFixed(1)} vs ${bpmB.toFixed(1)} BPM）` : null,
            '演唱语种、音域音色及配器声部比例',
          ]
            .filter(Boolean)
            .join('；') + '。'
      : comparison.researchSynthesis.whatHasChanged;

  const localizedConnects = exampleLoaded
    ? lang === 'zh'
      ? '1989 年日本 CBS/Sony 原曲《夕焼けの歌》（马饲野康二作曲）经正式跨国版权授权，于香港改编为陈慧娴《千千闕歌》与梅艳芳《夕陽之歌》。'
      : 'Verified 1989 transnational licensing: Masahiko Kondo’s Japanese single (Kōji Makaino) was officially adapted in Hong Kong into Priscilla Chan’s 千千闕歌 and Anita Mui’s 夕陽之歌.'
    : hasSharedMbWork
      ? discovery!.musicbrainz.sharedWorkEvidence.join(' ')
      : lang === 'zh'
        ? comparison.unrelatedWarning
          ? '单从音频声学结果无法支持改编关系；请在页面下方「历史检索与文献」查询 MusicBrainz 与学术文献核实。'
          : '较强的移调声学对齐说明两曲共享音乐材料；请在页面下方「历史检索与文献」独立核验版权、作曲署名与学术资料。'
        : comparison.researchSynthesis.whatConnectsThem;

  const localizeDimension = (dim: (typeof comparison.dimensions)[number]) => {
    if (lang !== 'zh') {
      return {
        conclusion: dim.simpleConclusion,
        numeric: dim.numericEvidence,
        musical: dim.musicalEvidence,
        method: dim.method,
        limits: dim.limitations,
      };
    }
    const pct = dim.score !== null ? Math.round(dim.score * 100) : null;
    if (dim.id === 'melody_correspondence') {
      const meanErr = dim.details?.meanSemitoneError;
      const overlap = dim.details?.validVocalCoverage;
      const rawPct =
        dim.details?.rawPitchAgreement !== null && dim.details?.rawPitchAgreement !== undefined
          ? Math.round(dim.details.rawPitchAgreement * 100)
          : null;
      const relSegs = dim.details?.reliableSegmentCount ?? 0;
      const evFrames = dim.details?.evaluatedFrames ?? 0;
      const evNotes = dim.details?.evaluatedNotePairs ?? 0;
      const oct = dim.details?.octaveFoldSemitones ?? 0;
      const conclusion =
        dim.status === 'suspended_low_alignment'
          ? '上游音乐结构对齐未确认共享音乐材料，为防止在错位区间内产生误导性百分比，已自动暂停全曲旋律打分。'
          : dim.status === 'insufficient_vocal_signal'
            ? '至少有一首曲目缺少清晰可识别的主唱人声信号（例如纯伴奏或强打击乐），系统已留空此项以避免误导。'
            : dim.status === 'no_aligned_segments'
              ? '未找到连续对应的和声/结构区间，无法建立可靠的对齐旋律比对。'
              : pct !== null && pct >= 72
                ? `强人声音高对应：移调 ${shift >= 0 ? `+${shift}` : shift} 半音${oct !== 0 ? `并折叠 ${oct > 0 ? `+${oct}` : oct} 半音男女八度差` : ''}后，${pct}% 的有效人声帧落在 ±1.0 半音内。`
                : pct !== null && pct >= 45
                  ? `较清晰旋律对应（移调后 ±1.0 半音音高一致率 ${pct}%${rawPct !== null ? `，移调前仅 ${rawPct}%` : ''}）：局部颤音或伴奏残留会略微拉低逐帧重合度。`
                  : `对齐后人声音高一致率较低（仅 ${pct ?? 0}% 在 ±1.0 半音内），两首歌的主唱旋律明显不同。`;
      const numeric =
        pct !== null && meanErr !== undefined && overlap !== undefined
          ? `${rawPct !== null ? `原始一致: ${rawPct}% → ` : ''}移调后一致 (±1.0 st): ${pct}%（${evFrames} 帧）${noteEvPct !== null ? ` · 音符事件: ${noteEvPct}%（${evNotes} 对）` : ''}${intervalPct !== null ? ` · 音程: ${intervalPct}%` : ''} · 可靠乐段: ${relSegs}/${segCount}`
          : `检测状态: ${dim.status === 'suspended_low_alignment' ? '已暂停（对齐不足 · N/A）' : dim.status === 'insufficient_vocal_signal' ? '主唱人声信号不足 (N/A)' : dim.status}`;
      const musical =
        pct !== null
          ? `在 ${segCount} 段精细对齐区间（0.10s 映射）内对人声帧与音符事件逐一检验（见下文「旋律与局部相似度」标签）。`
          : '请先确认上游 CSI 对齐成立且两条音轨包含主唱人声。';
      return {
        conclusion,
        numeric,
        musical,
        method: '两阶段精细对齐（0.10s 映射）后，对比未移调原始音高、移调并折叠八度后的 ±1.0 半音人声一致率及音符事件/音程匹配。',
        limits: '当上游 CSI 对齐未检出同源片段时暂停输出分数；人声音高一致率仍可能受颤音与伴奏渗漏影响。',
      };
    }

    if (dim.id === 'harmony_correspondence') {
      const rMatch = dim.rootMatchRate !== null && dim.rootMatchRate !== undefined ? Math.round(dim.rootMatchRate * 100) : null;
      const ncA = Math.round((anA?.harmony?.ncRatio ?? 0) * 100);
      const ncB = Math.round((anB?.harmony?.ncRatio ?? 0) * 100);
      const countMatched = comparison.alignedChords.length;
      const rootCount = comparison.alignedChords.filter((c) => c.rootMatch).length;
      const exactCount = comparison.alignedChords.filter((c) => c.exactMatch).length;
      return {
        conclusion:
          dim.status === 'suspended_low_alignment'
            ? '上游对齐未检出可信共享片段，已暂停全曲和弦进行对比。'
            : rMatch !== null && pct !== null
              ? `旋律是可哼唱的线条，和弦是背后的和声背景。按 0.10s 精细映射移调 ${shift >= 0 ? `+${shift}` : shift} 半音后，${rMatch}% 窗口根音一致，${pct}% 根音与和弦性质完全一致。`
              : '对齐区间内有效和弦窗口不足，无法评估和弦进行匹配度。',
        numeric:
          rMatch !== null && pct !== null
            ? `根音一致: ${rMatch}% · 根音+性质完全一致: ${pct}% · 参与比对: ${countMatched} 窗口 · N.C.: A ${ncA}% / B ${ncB}%`
            : `检测状态: ${dim.status === 'suspended_low_alignment' ? '已暂停（对齐不足 · N/A）' : `N.C. 占比 A ${ncA}% / B ${ncB}%`}`,
        musical:
          countMatched > 0
            ? `在 ${countMatched} 个对齐节拍窗口中，${rootCount} 处根音相同、${exactCount} 处根音与性质全同（详见「和声与和弦时间轴」）。`
            : '暂无可对比的对齐和弦窗口。',
        method: '各匹配段内部 0.10s 精细映射 + 节拍同步 CQT 和弦模板比对（低于 0.58 记为 N.C.）。',
        limits: '模板差异可能来自低音转位或混音杂音，绝不直接等同于编曲者刻意替换和弦。',
      };
    }

    if (dim.id === 'alignment_transposition') {
      const meanChr = alignment?.meanMatchedChroma?.toFixed(2) ?? '0.00';
      const csiZ = alignment?.csiSummary?.shiftZScore ?? dim.csiZScore ?? 0;
      const csiNorm = alignment?.csiSummary?.qmaxNorm ?? dim.csiQmaxNorm ?? 0;
      const segText =
        alignment?.matchedSegments
          ?.slice(0, 4)
          .map((s) => `${s.startA.toFixed(0)}–${s.endA.toFixed(0)}s ↔ ${s.startB.toFixed(0)}–${s.endB.toFixed(0)}s`)
          .join('，') || '未检出连续匹配乐段';
      const csiLabel =
        alignment?.csiSummary?.csiStatus === 'strong_shared_material'
          ? '强共享音乐材料（高概率同源/翻唱特征）'
          : alignment?.csiSummary?.csiStatus === 'partial_shared_material'
            ? '部分共享音乐材料'
            : '未检出可靠共享音乐材料';
      return {
        conclusion:
          segCount > 0
            ? `作品同源判定：${csiLabel}（在 ${shift >= 0 ? `+${shift}` : shift} 半音下检出 ${segCount} 个对应乐段，显著度 Z=${csiZ.toFixed(1)}）；与版面时长有关的录音覆盖率为 A ${covAPct}% / B ${covBPct}%。`
            : `作品同源判定：${csiLabel}（Z=${csiZ.toFixed(1)}），短版与长版独立覆盖率分别为 ${covAPct}% 与 ${covBPct}%。`,
        numeric: `最佳移调: ${shift >= 0 ? `+${shift}` : shift} 半音 · CSI Q/minLen: ${csiNorm.toFixed(3)} (Z=${csiZ.toFixed(1)}) · 独立覆盖率 A: ${covAPct}% / B: ${covBPct}% · Chroma: ${meanChr}`,
        musical: `对应时间区间：${segText}`,
        method: 'Stage 1 Serrà (2009) Mutual k-NN CRP + Smith-Waterman Qmax 搜索一对多/重复副歌；Stage 2 公平权重 0.10s 精细 DTW 对齐。',
        limits: '工作级同源指标（Q/minLen 与 Z-score）与录音覆盖率（Cov A / Cov B）严格分离：短剪辑版与完整版无需覆盖率一致。',
      };
    }

    // tempo_rhythm
    const segs = alignment?.matchedSegments ?? [];
    const sumA = segs.reduce((acc, s) => acc + s.durationA, 0);
    const sumB = segs.reduce((acc, s) => acc + s.durationB, 0);
    const ratioStr =
      segs.length > 0 && sumA > 0
        ? `对齐乐段总时长比例 (B/A)：${(sumB / sumA).toFixed(2)}x`
        : `全曲总时长对照：${a.durationSec.toFixed(1)}s vs ${b.durationSec.toFixed(1)}s`;
    return {
      conclusion: `Track A（主拍 ${bpmA.toFixed(1)} BPM）与 Track B（主拍 ${bpmB.toFixed(1)} BPM）速度差异为 ${bpmDiffPct.toFixed(1)}%。`,
      numeric: `候选主拍: ${bpmA.toFixed(1)} vs ${bpmB.toFixed(1)} BPM（差 ${bpmDiffPct.toFixed(1)}%）· 原始追踪: ${rawBpmA} vs ${rawBpmB} BPM`,
      musical: ratioStr,
      method: '基于 Tempogram 频谱自相关对比半拍 / 原始 / 倍拍候选强度，避免简单硬切 114 BPM 导致快歌误判。',
      limits: '相近的 BPM 或半倍速关系（如 68 vs 136 BPM）在流行曲中极为普遍，永远不能用于证明改编。',
    };
  };

  // Multi-metric visual comparison chart items (strictly separated scales & denominators; N/A never rendered as 0%)
  const barMetrics: {
    id: string;
    label: string;
    scaleTag: string;
    pct: number | null;
    color: string;
    targetTab: 'melody' | 'harmony' | 'rhythm' | 'lyrics';
  }[] = [
    {
      id: 'pitch_agree',
      label: lang === 'zh' ? '人声音高一致率 (±1.0 半音)' : 'Aligned Vocal Pitch Agreement (±1.0 st)',
      scaleTag: lang === 'zh' ? '比例 · 对齐人声帧' : 'Rate · Voiced Frames',
      pct: melScorePct,
      color: '#5AA382',
      targetTab: 'melody',
    },
    {
      id: 'interval_match',
      label: lang === 'zh' ? '相对音程走势一致率' : 'Relative Interval Match Rate',
      scaleTag: lang === 'zh' ? '比例 · 音符事件' : 'Rate · Note Events',
      pct: intervalPct,
      color: '#6BB899',
      targetTab: 'melody',
    },
    {
      id: 'chord_root',
      label: lang === 'zh' ? '移调后和弦根音一致率' : 'Transposed Chord Root Match',
      scaleTag: lang === 'zh' ? '比例 · 有效和弦窗' : 'Rate · Chord Windows',
      pct: rootMatchPct,
      color: '#C8A977',
      targetTab: 'harmony',
    },
    {
      id: 'chord_exact',
      label: lang === 'zh' ? '和弦根音+性质完全一致率' : 'Chord Root + Quality Match',
      scaleTag: lang === 'zh' ? '比例 · 有效和弦窗' : 'Rate · Chord Windows',
      pct: exactMatchPct,
      color: '#D4894A',
      targetTab: 'harmony',
    },
    {
      id: 'cov_a',
      label: lang === 'zh' ? `Track A 被匹配时长占比` : `Track A Matched Coverage`,
      scaleTag: lang === 'zh' ? '覆盖率 · 占 A 总长' : 'Coverage · of Track A',
      pct: covAPct,
      color: '#5D93C4',
      targetTab: 'melody',
    },
    {
      id: 'cov_b',
      label: lang === 'zh' ? `Track B 被匹配时长占比` : `Track B Matched Coverage`,
      scaleTag: lang === 'zh' ? '覆盖率 · 占 B 总长' : 'Coverage · of Track B',
      pct: covBPct,
      color: '#D4894A',
      targetTab: 'melody',
    },
    {
      id: 'tempo_prox',
      label: lang === 'zh' ? '主拍速度接近度' : 'Tempo Pacing Proximity',
      scaleTag: lang === 'zh' ? '相对接近度 · BPM' : 'Proximity · BPM',
      pct: tempoDim?.score !== null && tempoDim?.score !== undefined ? Math.round(tempoDim.score * 100) : null,
      color: '#9CA3AF',
      targetTab: 'rhythm',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Unrelated Song Guard */}
      {comparison.unrelatedWarning && (
        <div className="p-4 rounded-lg bg-[#D4894A]/12 border border-[#D4894A]/40 flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 text-[#D4894A] shrink-0 mt-0.5" />
          <div className="text-xs text-[#F2F1EE] leading-relaxed">
            <strong className="text-[#D4894A] mr-1.5">
              {lang === 'zh' ? '低声学关联提醒：' : 'No Sustained Musical Correspondence Found:'}
            </strong>
            {localizedUnrelatedMsg}
          </div>
        </div>
      )}

      {/* Core 3 Research Questions Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="studio-surface p-5 space-y-2 border-t-2 border-t-[#5AA382]">
          <div className="text-[11px] uppercase tracking-wider text-[#5AA382]">
            {lang === 'zh' ? '01 · 保留了什么 (What is Preserved?)' : '01 · What is Preserved?'}
          </div>
          <p className="text-sm text-[#F2F1EE] leading-relaxed">
            {localizedPreserved}
          </p>
        </div>

        <div className="studio-surface p-5 space-y-2 border-t-2 border-t-[#D4894A]">
          <div className="text-[11px] uppercase tracking-wider text-[#D4894A]">
            {lang === 'zh' ? '02 · 改变了什么 (What Has Changed?)' : '02 · What Has Changed?'}
          </div>
          <p className="text-sm text-[#F2F1EE] leading-relaxed">
            {localizedChanged}
          </p>
        </div>

        <div className="studio-surface p-5 space-y-2 border-t-2 border-t-[#5D93C4]">
          <div className="text-[11px] uppercase tracking-wider text-[#5D93C4]">
            {lang === 'zh' ? '03 · 两者有何联系 (What Connects Them?)' : '03 · What Connects Them?'}
          </div>
          <p className="text-sm text-[#F2F1EE] leading-relaxed">
            {localizedConnects}
          </p>
        </div>
      </div>

      {/* Historical Evidence & Pending Status Bar */}
      <div className="studio-surface p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex items-center gap-2.5">
          {exampleLoaded || hasSharedMbWork ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-[#5AA382] shrink-0" />
              <span className="text-[#F2F1EE]">
                {lang === 'zh'
                  ? '历史改编证据：已查明存在唱片版权/数据库作品关联（详见页面最下方第 04 节）。'
                  : 'Historical Adaptation Evidence: Documented database/discographic link found (see section 04 below).'}
              </span>
            </>
          ) : (
            <>
              <BookOpen className="w-4 h-4 text-[#C8A977] shrink-0" />
              <span className="text-[#9CA3AF]">
                {lang === 'zh'
                  ? '历史改编证据：需在页面最下方第 04 节检索 MusicBrainz 与学术文献确认（声学相似 ≠ 历史改编证明）。'
                  : 'Historical Adaptation Evidence: Check History & Sources below (acoustic similarity alone never proves historical derivation).'}
              </span>
            </>
          )}
        </div>

        {pendingItems.length > 0 && (
          <div className="flex items-center gap-2 text-[#D4894A]">
            <HelpCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{pendingItems[0]}</span>
          </div>
        )}
      </div>

      {/* Multi-Metric Visual Comparison Chart (Distinct Scales · Click Row to Inspect Evidence) */}
      <div className="studio-surface p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-medium text-[#F2F1EE]">
              {lang === 'zh' ? '多维音乐指标对照图（分母独立计算，缺省标 N/A · 点击跳转证据）' : 'Multi-Dimension Quantitative Profile (Distinct Denominators · Click Any Row to Jump)'}
            </h3>
            <p className="text-[11px] text-[#9CA3AF]">
              {lang === 'zh'
                ? '“一致率”“覆盖率”与“接近度”属于不同计算尺度，平台不强行合并为单一“总相似度”。'
                : 'Rates, time-coverage proportions, and tempo proximity measure distinct aspects—never collapsed into a single arbitrary song score.'}
            </p>
          </div>
        </div>

        <div className="space-y-2">
          {barMetrics.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onJumpToEvidence?.(m.targetTab)}
              className="w-full text-left studio-inset px-3 py-2 hover:border-[#C8A977]/45 border border-transparent transition-colors group"
            >
              <div className="flex items-center justify-between gap-3 text-xs mb-1">
                <span className="text-[#F2F1EE] group-hover:text-[#C8A977] transition-colors">{m.label}</span>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-[10px] text-[#6B7280] hidden sm:inline">{m.scaleTag}</span>
                  <span className="font-mono-tabular text-xs font-medium text-[#F2F1EE] w-10 text-right">
                    {m.pct !== null ? `${m.pct}%` : 'N/A'}
                  </span>
                </div>
              </div>
              <div className="h-2 rounded-full bg-white/6 overflow-hidden">
                {m.pct !== null ? (
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${Math.max(2, m.pct)}%`, backgroundColor: m.color }}
                  />
                ) : (
                  <div className="h-full w-full bg-[repeating-linear-gradient(45deg,transparent,transparent_6px,rgba(255,255,255,0.04)_6px,rgba(255,255,255,0.04)_12px)]" />
                )}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* 4 Reliable Core Metrics — Each with 4 Explanatory Layers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {comparison.dimensions.map((dim) => {
          const pct = dim.score !== null ? Math.round(dim.score * 100) : null;
          const loc = localizeDimension(dim);
          return (
            <div key={dim.id} className="studio-surface p-5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-base font-medium text-[#F2F1EE]">
                  {lang === 'zh' ? dim.nameZh : dim.nameEn}
                </h3>
                <span className="font-mono-tabular text-lg font-medium text-[#C8A977]">
                  {pct !== null ? `${pct}%` : 'N/A'}
                </span>
              </div>

              {/* Layer 1: Simple Conclusion */}
              <p className="text-xs sm:text-sm text-[#F2F1EE]/90 leading-relaxed">
                {loc.conclusion}
              </p>

              {/* Layer 2: Actual Quantitative Evidence */}
              <div className="studio-inset px-3 py-2 text-xs font-mono-tabular text-[#9CA3AF]">
                {loc.numeric}
              </div>

              {/* Layer 3: Musical Evidence + Direct Audition */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9CA3AF]">
                <span className="flex-1 min-w-0">{loc.musical}</span>
                {firstPhrase && (
                  <button
                    type="button"
                    onClick={() =>
                      void engine.playUrl(`/api/tracks/${a.trackId}/audio/working`, {
                        label: `A · ${firstPhrase.label}`,
                        color: '#5D93C4',
                        trackId: a.trackId,
                        startSec: firstPhrase.startA,
                        loopRange: [firstPhrase.startA, firstPhrase.endA],
                      })
                    }
                    className="px-2.5 py-1 rounded bg-[#1D2128] hover:bg-white/10 text-[11px] text-[#F2F1EE] flex items-center gap-1 shrink-0"
                  >
                    <Play className="w-3 h-3 text-[#C8A977]" />
                    <span>{lang === 'zh' ? '试听对应乐句' : 'Audition Phrase'}</span>
                  </button>
                )}
              </div>

              {/* Layer 4: Method & Limitations (Always visible in Advanced) */}
              {researchMode === 'advanced' && (
                <div className="pt-2.5 hairline-t text-[11px] text-[#6B7280] space-y-1">
                  <div>
                    <strong className="text-[#9CA3AF]">{lang === 'zh' ? '计算方法：' : 'Method: '}</strong>
                    {loc.method}
                  </div>
                  <div>
                    <strong className="text-[#D4894A]">{lang === 'zh' ? '边界局限：' : 'Limits: '}</strong>
                    {loc.limits}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Track Acoustic Profiles (Basic summary) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {[
          { trk: a, an: anA, color: '#5D93C4', slot: 'A' },
          { trk: b, an: anB, color: '#D4894A', slot: 'B' },
        ].map(({ trk, an, color, slot }) => {
          const f = an?.features;
          const m = an?.melody;
          if (!f) return null;
          const tempoDisplay =
            lang === 'zh'
              ? Math.abs(f.rawBpm - f.bpm) > 5
                ? `原始节拍检测为倍速（${f.rawBpm} BPM），已自动归约至抒情慢歌基拍 ${f.bpm} BPM`
                : `节拍追踪稳定：主拍 ${f.bpm} BPM`
              : f.tempoNote;
          return (
            <div key={trk.trackId} className="studio-surface p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium" style={{ color }}>Track {slot} · {trk.artist}</div>
                <div className="text-sm font-medium text-[#F2F1EE]">{trk.title}</div>
                <div className="text-[11px] text-[#6B7280] mt-0.5">{tempoDisplay}</div>
              </div>
              <div className="flex flex-wrap gap-4 text-xs font-mono-tabular">
                <div><span className="text-[#6B7280] mr-1">{lang === 'zh' ? '速度' : 'BPM'}</span>{f.bpm}</div>
                <div><span className="text-[#6B7280] mr-1">{lang === 'zh' ? '调性' : 'KEY'}</span>{f.key}</div>
                <div><span className="text-[#6B7280] mr-1">{lang === 'zh' ? '音域' : 'RANGE'}</span>{m?.pitchRange ?? '—'}</div>
                {f.vocalToInstrumentalDb !== null && f.vocalToInstrumentalDb !== undefined && (
                  <div>
                    <span className="text-[#6B7280] mr-1">{lang === 'zh' ? '人声/伴奏' : 'VOX/INST'}</span>
                    {f.vocalToInstrumentalDb >= 0 ? `+${f.vocalToInstrumentalDb}` : f.vocalToInstrumentalDb} dB
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
