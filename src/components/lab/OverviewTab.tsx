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
}

export const OverviewTab: React.FC<Props> = ({
  tracks,
  job,
  alignment,
  discovery,
  researchMode,
  exampleLoaded,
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
  const covMaxPct = Math.round(Math.max(covA, covB) * 100);
  const segCount = alignment?.matchedSegments?.length ?? 0;
  const alignQualityLabelZh =
    alignment?.alignmentQuality === 'strong'
      ? '强对齐'
      : alignment?.alignmentQuality === 'partial'
        ? '部分对齐'
        : '弱对齐';

  const melDim = comparison.dimensions.find((d) => d.id === 'melody_correspondence');
  const harmDim = comparison.dimensions.find((d) => d.id === 'harmony_correspondence');
  const melScorePct = melDim?.score !== null && melDim?.score !== undefined ? Math.round(melDim.score * 100) : null;
  const rootMatchPct = harmDim?.rootMatchRate !== null && harmDim?.rootMatchRate !== undefined ? Math.round(harmDim.rootMatchRate * 100) : null;

  const bpmA = anA?.features?.bpm ?? 0;
  const bpmB = anB?.features?.bpm ?? 0;
  const rawBpmA = anA?.features?.rawBpm ?? bpmA;
  const rawBpmB = anB?.features?.rawBpm ?? bpmB;
  const bpmDiffPct = bpmA > 0 && bpmB > 0 ? (Math.abs(bpmA - bpmB) / Math.min(bpmA, bpmB)) * 100 : 0;

  const localizedUnrelatedMsg =
    lang === 'zh'
      ? '检测到两首歌声学对齐较弱。当前录音未呈现出稳定的主旋律或和声序列对应，请勿仅凭少量指标推断存在改编关系。'
      : comparison.unrelatedMessage;

  const localizedPreserved =
    lang === 'zh'
      ? comparison.unrelatedWarning
        ? '两份录音之间未确认稳定共享的旋律线条或和声进行。'
        : [
            `全曲约 ${covMaxPct}% 的区段保持了相同的和声结构骨架`,
            melScorePct !== null && melScorePct >= 45 ? `对齐后的主唱旋律走向（±1 半音音高匹配 ${melScorePct}%）` : null,
            rootMatchPct !== null && rootMatchPct >= 65 ? `基本和弦根音骨架（根音一致率 ${rootMatchPct}%）` : null,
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
            Math.abs(bpmA - bpmB) >= 1.5 ? `速度节奏微调（${bpmA.toFixed(1)} vs ${bpmB.toFixed(1)} BPM）` : null,
            '演唱语种、男女声音域音色及配器编曲细节',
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
          ? '单从音频声学结果无法支持改编关系；请在下方第 04 节检索 MusicBrainz 与学术文献核实历史来源。'
          : '较强的移调声学对齐说明两曲共享音乐母本材料；可在下方第 04 节进一步核验唱片版权、作曲署名与历史文献。'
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
      const oct = dim.details?.octaveFoldSemitones ?? 0;
      const conclusion =
        dim.status === 'insufficient_vocal_signal'
          ? '至少有一首曲目缺少清晰可识别的主唱人声信号（例如纯伴奏或强打击乐），系统已隐藏旋律相似度以免产生误导。'
          : dim.status === 'no_aligned_segments'
            ? '未找到连续对应的和声/结构区间，无法建立可靠的对齐旋律匹配度。'
            : pct !== null && pct >= 72
              ? `强旋律对应：移调 ${shift >= 0 ? `+${shift}` : shift} 半音${oct !== 0 ? `并折叠 ${oct > 0 ? `+${oct}` : oct} 半音男女八度差` : ''}后，${pct}% 的对齐人声音高吻合（±1 半音内）。`
              : pct !== null && pct >= 45
                ? `部分旋律吻合（±1 半音音高匹配 ${pct}%）：装饰滑音、咬字顿挫或混音残留伴奏压低了逐帧精确重合比例。`
                : `对齐后主旋律吻合度较低（仅 ${pct ?? 0}% 在 ±1 半音内），两首录音未呈现出持续一致的主唱旋律。`;
      const numeric =
        pct !== null && meanErr !== undefined && overlap !== undefined
          ? `音高匹配 (±1 半音): ${pct}% · 平均误差: ${Number(meanErr).toFixed(2)} 半音 · 人声有效重叠: ${Math.round(Number(overlap) * 100)}%`
          : `检测状态: ${dim.status === 'insufficient_vocal_signal' ? '主唱人声信号不足' : dim.status}`;
      const musical =
        pct !== null
          ? `在 ${segCount} 段对齐区间内对共同发声帧逐一比对（见第 02 节旋律叠加图）。`
          : '请先确认两条音轨均包含主唱人声（建议开启 Demucs 人声分离）。';
      return {
        conclusion,
        numeric,
        musical,
        method: '在分离人声（E2–A5）提取 pYIN F0 旋律线 → 按 DTW 时间映射对齐 → 搜索最佳半音移调并自动折叠八度差。',
        limits: '颤音、滑音装饰或未分离混音会降低逐帧重合率；当人声有效覆盖过低时自动禁用打分。',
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
          rMatch !== null && pct !== null
            ? `将 Track B 按 ${shift >= 0 ? `+${shift}` : shift} 半音移调对齐后，${rMatch}% 的和弦根音一致，其中 ${pct}% 连同大/小/七和弦性质也完全一致。`
            : '对齐区间内有效和弦窗口不足，无法评估和弦进行匹配度。',
        numeric:
          rMatch !== null && pct !== null
            ? `根音一致: ${rMatch}% · 根音+性质完全一致: ${pct}% · 无和弦 (N.C.) 占比: A ${ncA}% / B ${ncB}%`
            : `N.C. 占比: A ${ncA}% / B ${ncB}%`,
        musical:
          countMatched > 0
            ? `在 ${countMatched} 个对齐节拍窗口中，${rootCount} 处根音相同、${exactCount} 处根音与性质全同（详见第 02 节双行和弦时间轴）。`
            : '暂无可对比的对齐和弦窗口。',
        method: '以节拍同步 CQT 对照大三/小三/属七/减/增及 N.C. 模板（匹配度 < 0.58 记为 N.C.），移调后逐拍比对。',
        limits: '和弦模板识别难以区分低音转位（斜杠和弦）或复杂延伸音，识别差异不等同于编曲者刻意替换和弦。',
      };
    }

    if (dim.id === 'alignment_transposition') {
      const meanChr = alignment?.meanMatchedChroma?.toFixed(2) ?? '0.00';
      const segText =
        alignment?.matchedSegments
          ?.slice(0, 4)
          .map((s) => `${s.startA.toFixed(0)}–${s.endA.toFixed(0)}s ↔ ${s.startB.toFixed(0)}–${s.endB.toFixed(0)}s`)
          .join('，') || '无 ≥6 秒连续匹配段';
      return {
        conclusion:
          segCount > 0
            ? `当 Track B 移调 ${shift >= 0 ? `+${shift}` : shift} 个半音时达到最佳对齐，在 ${segCount} 个对应乐段中呈现${alignQualityLabelZh}（覆盖率 ${covMaxPct}%）。`
            : '对齐很弱：未找到连续 ≥ 6 秒且余弦相似度 ≥ 0.78 的匹配乐段。',
        numeric: `最佳移调: ${shift >= 0 ? `+${shift}` : shift} 半音 · 覆盖率 A: ${Math.round(covA * 100)}% / B: ${Math.round(covB * 100)}% · 平均 Chroma: ${meanChr}`,
        musical: `对应时间区间：${segText}`,
        method: '枚举 12 种半音移调并执行受路径斜率约束的 CQT 逐帧 DTW 对齐（局部阈值 ≥ 0.78，最短段 ≥ 6 秒）。',
        limits: '若两首无关歌曲恰巧采用常见流行和弦循环（如 I–V–vi–IV），仍可能产生局部 Chroma 重叠，须结合主旋律与历史文献判断。',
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
      conclusion: `Track A（${bpmA.toFixed(1)} BPM）与 Track B（${bpmB.toFixed(1)} BPM）的主拍速度差异为 ${bpmDiffPct.toFixed(1)}%。`,
      numeric: `规范化主拍: ${bpmA.toFixed(1)} vs ${bpmB.toFixed(1)} BPM（差 ${bpmDiffPct.toFixed(1)}%）· 原始追踪: ${rawBpmA} vs ${rawBpmB} BPM`,
      musical: ratioStr,
      method: '基于起音节拍追踪（Beat Tracking），并将倍拍自动归约至抒情/中板主拍区间 [56, 114] BPM。',
      limits: '相近的 BPM 在流行抒情曲中极为普遍，速度接近本身绝对不能作为改编证据。',
    };
  };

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
