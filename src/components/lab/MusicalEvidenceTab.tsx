import React, { useState } from 'react';
import { Download, Play, AlertTriangle, ChevronDown, ChevronRight } from 'lucide-react';
import lyricsCaseData from '@data/analysis/lyrics.json';
import {
  AlignmentResult,
  AnalysisJob,
  ExtractedChord,
  ExtractedNote,
  LyricsPayload,
  ResearchMode,
  TrackSlot,
  UploadedTrack,
} from '@/types/lab';
import { api } from '@/api/client';
import { useAudio } from '@/audio/AudioContext';
import { useI18n } from '@/i18n/I18nContext';
import { LyricsLanguageTab } from './LyricsLanguageTab';
import { ToneMelodyChart } from '@/components/viz/ToneMelodyChart';

interface Props {
  tracks: Partial<Record<TrackSlot, UploadedTrack>>;
  job: AnalysisJob;
  alignment?: AlignmentResult | null;
  lyricsByTrack: Record<string, LyricsPayload>;
  onUpdateLyrics: (trackId: string, payload: LyricsPayload) => void;
  onUpdateJobTrack: (trackId: string, patch: Partial<AnalysisJob['results']['tracks'][string]>) => void;
  researchMode: ResearchMode;
  exampleLoaded: boolean;
}

function interpolateB(tA: number, timeMap: { tA: number; tB: number }[]): number {
  if (!timeMap || timeMap.length === 0) return tA;
  if (tA <= timeMap[0].tA) return timeMap[0].tB;
  if (tA >= timeMap[timeMap.length - 1].tA) return timeMap[timeMap.length - 1].tB;
  for (let i = 0; i < timeMap.length - 1; i++) {
    const p0 = timeMap[i];
    const p1 = timeMap[i + 1];
    if (tA >= p0.tA && tA <= p1.tA) {
      const span = Math.max(0.001, p1.tA - p0.tA);
      return p0.tB + ((tA - p0.tA) / span) * (p1.tB - p0.tB);
    }
  }
  return tA;
}

export const MusicalEvidenceTab: React.FC<Props> = ({
  tracks,
  job,
  alignment,
  lyricsByTrack,
  onUpdateLyrics,
  onUpdateJobTrack,
  researchMode,
  exampleLoaded,
}) => {
  const { engine, state } = useAudio();
  const { lang } = useI18n();
  const [normalized, setNormalized] = useState(true);
  const [editingSlot, setEditingSlot] = useState<'A' | 'B'>('A');
  const [advOpen, setAdvOpen] = useState(researchMode === 'advanced');
  const [selectedPhraseIdx, setSelectedPhraseIdx] = useState(0);

  const trkA = tracks.A;
  const trkB = tracks.B;
  if (!trkA || !trkB) return null;

  const anA = job.results.tracks[trkA.trackId];
  const anB = job.results.tracks[trkB.trackId];
  const melA = anA?.melody;
  const melB = anB?.melody;
  const harmA = anA?.harmony;
  const harmB = anB?.harmony;

  const pairKey = Object.keys(job.results.comparisons)[0] ?? '';
  const comparison = job.results.comparisons[pairKey];
  const alignedChords = comparison?.alignedChords ?? [];
  const shift = alignment?.bestShiftSemitones ?? 0;
  const timeMap = alignment?.timeMap ?? [];
  const phrases = alignment?.phraseWindows ?? [];
  const activePhrase = phrases[selectedPhraseIdx] ?? null;

  // Windowed melody overlay (either selected aligned phrase or first 45s)
  const winStartA = activePhrase ? activePhrase.startA : 0;
  const winEndA = activePhrase ? activePhrase.endA : Math.min(45, trkA.durationSec);
  const winDurA = Math.max(4, winEndA - winStartA);

  const width = 920;
  const height = 220;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 24;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  // Estimate octave fold from similarity details if available
  const melDim = comparison?.dimensions.find((d) => d.id === 'melody_correspondence') as
    | { details?: { octaveFoldSemitones?: number } }
    | undefined;
  const octaveFold = melDim?.details?.octaveFoldSemitones ?? 0;

  const minMidi = 48;
  const maxMidi = 82;
  const toX = (tA: number) => padL + ((tA - winStartA) / winDurA) * plotW;
  const toY = (m: number) => padT + ((maxMidi - m) / (maxMidi - minMidi)) * plotH;

  // Build aligned F0 curves mapped onto Track A's phrase timeline
  const buildPolylineA = () => {
    if (!melA) return [];
    const segs: string[] = [];
    let cur: string[] = [];
    for (const pt of melA.f0Series) {
      if (pt.t < winStartA || pt.t > winEndA) continue;
      if (pt.midi === null) {
        if (cur.length > 1) segs.push(cur.join(' '));
        cur = [];
      } else {
        cur.push(`${toX(pt.t).toFixed(1)},${toY(pt.midi).toFixed(1)}`);
      }
    }
    if (cur.length > 1) segs.push(cur.join(' '));
    return segs;
  };

  const buildPolylineBAligned = () => {
    if (!melB) return [];
    const segs: string[] = [];
    let cur: string[] = [];
    // Sample along Track A window and map to Track B via timeMap
    for (let tA = winStartA; tA <= winEndA; tA += 0.25) {
      const tB = timeMap.length > 0 ? interpolateB(tA, timeMap) : tA;
      // Find nearest F0 in melB
      const pt = melB.f0Series.find((p) => Math.abs(p.t - tB) <= 0.30 && p.midi !== null);
      if (!pt || pt.midi === null) {
        if (cur.length > 1) segs.push(cur.join(' '));
        cur = [];
      } else {
        const yMidi = normalized ? pt.midi + shift + octaveFold : pt.midi;
        cur.push(`${toX(tA).toFixed(1)},${toY(yMidi).toFixed(1)}`);
      }
    }
    if (cur.length > 1) segs.push(cur.join(' '));
    return segs;
  };

  const activeEditTrack = editingSlot === 'A' ? trkA : trkB;
  const activeEditMel = editingSlot === 'A' ? melA : melB;
  const activeEditHarm = editingSlot === 'A' ? harmA : harmB;

  const adjustNoteSemitone = async (noteId: string, delta: number) => {
    if (!activeEditMel) return;
    const nextNotes: ExtractedNote[] = activeEditMel.notes.map((n) =>
      n.id === noteId ? { ...n, midi: n.midi + delta } : n
    );
    const updated = await api.updateMelodyNotes(activeEditTrack.trackId, nextNotes);
    onUpdateJobTrack(activeEditTrack.trackId, { melody: updated });
  };

  const updateChordLabel = async (chordId: string, newChord: string) => {
    if (!activeEditHarm) return;
    const nextChords: ExtractedChord[] = activeEditHarm.chords.map((c) =>
      c.id === chordId ? { ...c, chord: newChord } : c
    );
    const updated = await api.updateHarmonyChords(activeEditTrack.trackId, nextChords);
    onUpdateJobTrack(activeEditTrack.trackId, { harmony: updated });
  };

  const hasCantoneseLyrics =
    exampleLoaded ||
    /[\u4e00-\u9fff]/.test(lyricsByTrack[trkB.trackId]?.text ?? '') ||
    trkB.language.toLowerCase().includes('canton') ||
    trkB.title.includes('千千');

  return (
    <div className="space-y-8">
      {/* 1. Aligned Melody Overlay */}
      <div className="studio-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-medium text-[#F2F1EE]">
              {lang === 'zh'
                ? '对齐后的双歌曲主旋律叠加（含移调与男女声八度折合）'
                : 'Aligned Vocal Melody Overlay (Transposition & Octave-Folded)'}
            </h3>
            <p className="text-[11px] text-[#9CA3AF] mt-0.5">
              {lang === 'zh'
                ? `蓝色：${trkA.title} · 橙色：${trkB.title}（${normalized ? `已移调 ${shift >= 0 ? '+' : ''}${shift} 半音对齐` : '原始音高'}）。`
                : `Blue: ${trkA.title} · Amber: ${trkB.title} (${normalized ? `Shifted ${shift >= 0 ? '+' : ''}${shift} st into A’s key` : 'Native raw pitch'}).`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setNormalized(true)}
              className={`px-2.5 py-1 rounded text-xs ${
                normalized ? 'bg-[#C8A977]/20 text-[#C8A977]' : 'bg-[#0E1013] text-[#9CA3AF]'
              }`}
            >
              {lang === 'zh' ? '移调对齐视图' : 'Transposition-Aligned'}
            </button>
            <button
              type="button"
              onClick={() => setNormalized(false)}
              className={`px-2.5 py-1 rounded text-xs ${
                !normalized ? 'bg-[#C8A977]/20 text-[#C8A977]' : 'bg-[#0E1013] text-[#9CA3AF]'
              }`}
            >
              {lang === 'zh' ? '各自原始音高' : 'Native Pitch'}
            </button>
            <a
              href={`/api/tracks/${trkA.trackId}/midi`}
              className="px-2.5 py-1 rounded bg-[#0E1013] border border-white/10 text-xs text-[#F2F1EE] flex items-center gap-1"
            >
              <Download className="w-3 h-3 text-[#5D93C4]" /> A.mid
            </a>
            <a
              href={`/api/tracks/${trkB.trackId}/midi`}
              className="px-2.5 py-1 rounded bg-[#0E1013] border border-white/10 text-xs text-[#F2F1EE] flex items-center gap-1"
            >
              <Download className="w-3 h-3 text-[#D4894A]" /> B.mid
            </a>
          </div>
        </div>

        {/* Phrase selector pills */}
        {phrases.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-[#9CA3AF] mr-1">
              {lang === 'zh' ? '对应乐句窗口：' : 'Aligned Phrase:'}
            </span>
            {phrases.slice(0, 10).map((ph, idx) => (
              <button
                key={ph.id}
                type="button"
                onClick={() => setSelectedPhraseIdx(idx)}
                className={`px-2.5 py-1 rounded text-[11px] font-mono-tabular ${
                  selectedPhraseIdx === idx
                    ? 'bg-[#232830] text-[#C8A977] border border-[#C8A977]/50'
                    : 'bg-[#0E1013] text-[#9CA3AF]'
                }`}
              >
                {ph.label} ({ph.startA.toFixed(0)}s)
              </button>
            ))}
            {activePhrase && (
              <button
                type="button"
                onClick={() =>
                  void engine.playUrl(`/api/tracks/${trkA.trackId}/audio/working`, {
                    label: `A · ${activePhrase.label}`,
                    color: '#5D93C4',
                    trackId: trkA.trackId,
                    startSec: activePhrase.startA,
                    loopRange: [activePhrase.startA, activePhrase.endA],
                  })
                }
                className="ml-auto px-2.5 py-1 rounded bg-[#C8A977] text-[#0E1013] text-[11px] font-medium flex items-center gap-1"
              >
                <Play className="w-3 h-3" /> {lang === 'zh' ? '试听当前乐句' : 'Play Phrase'}
              </button>
            )}
          </div>
        )}

        {(melA?.quality === 'insufficient_vocal_signal' || melB?.quality === 'insufficient_vocal_signal') && (
          <div className="p-3 rounded bg-[#D4894A]/12 text-xs text-[#D4894A] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{melA?.quality === 'insufficient_vocal_signal' ? melA.qualityNote : melB?.qualityNote}</span>
          </div>
        )}

        <div className="studio-inset p-3">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const x = ((e.clientX - rect.left) / rect.width) * width;
              const sec = Math.max(winStartA, Math.min(winEndA, winStartA + ((x - padL) / plotW) * winDurA));
              void engine.playUrl(`/api/tracks/${trkA.trackId}/audio/working`, {
                label: `A: ${trkA.title}`,
                color: '#5D93C4',
                trackId: trkA.trackId,
                startSec: sec,
              });
            }}
            className="w-full cursor-pointer"
          >
            {[48, 55, 60, 67, 72, 79].map((m) => {
              const y = toY(m);
              return (
                <g key={m}>
                  <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="rgba(255,255,255,0.06)" />
                  <text x={padL - 6} y={y + 3} textAnchor="end" fill="#6B7280" fontSize="9" fontFamily="var(--font-mono)">
                    M{m}
                  </text>
                </g>
              );
            })}

            {buildPolylineA().map((pts, idx) => (
              <polyline key={`a-${idx}`} fill="none" stroke="#5D93C4" strokeWidth={2.3} points={pts} />
            ))}
            {buildPolylineBAligned().map((pts, idx) => (
              <polyline key={`b-${idx}`} fill="none" stroke="#D4894A" strokeWidth={2.1} strokeOpacity={0.88} points={pts} />
            ))}

            {state.mode === 'url' &&
              state.customTrackId === trkA.trackId &&
              state.currentTime >= winStartA &&
              state.currentTime <= winEndA && (
                <line
                  x1={toX(state.currentTime)}
                  y1={padT}
                  x2={toX(state.currentTime)}
                  y2={height - padB}
                  stroke="#F2F1EE"
                  strokeWidth={1.5}
                />
              )}
          </svg>
        </div>
      </div>

      {/* 2. Dual-Row Beat-Aligned Chord Timeline */}
      <div className="studio-surface p-5 space-y-4">
        <div className="space-y-1.5">
          <h3 className="text-sm font-medium text-[#F2F1EE]">
            {lang === 'zh'
              ? '对齐后两首歌逐段和弦对照（可直接点击蓝色 Track A 或橙色 Track B 分别试听）'
              : 'Aligned Chord Comparison Timeline (Click Blue Row A or Orange Row B to Audition Either Song)'}
          </h3>
          <p className="text-xs text-[#9CA3AF] leading-relaxed">
            {lang === 'zh'
              ? `每张卡片对应两首歌音乐上同步的同一小节时刻：蓝色行是 ${trkA.title}，橙色行是 ${trkB.title} 的原和弦${shift !== 0 ? `（→ 标出按 ${shift >= 0 ? '+' : ''}${shift} 半音移调对齐后的等效和弦）` : ''}。点击哪一行就播放哪首歌对应秒数的声音。`
              : `Each card shows the synchronized chord moment across both songs. Click the blue row to hear Track A (${trkA.title}) or the orange row to hear Track B (${trkB.title}${shift !== 0 ? `, shown with ${shift >= 0 ? '+' : ''}${shift} st transposed equivalent` : ''}).`}
          </p>
        </div>

        {alignedChords.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-2.5 max-h-80 overflow-y-auto p-0.5">
            {alignedChords.slice(0, 36).map((pair) => (
              <div
                key={pair.id}
                className={`studio-inset p-2.5 space-y-1.5 border ${
                  pair.exactMatch
                    ? 'border-[#5AA382]/50'
                    : pair.rootMatch
                      ? 'border-[#C8A977]/45'
                      : 'border-[#D4894A]/45'
                }`}
              >
                <div className="flex items-center justify-between gap-1 font-mono-tabular text-[10px]">
                  <span className="text-[#6B7280]">{pair.startA.toFixed(1)}s ↔ {pair.startB.toFixed(1)}s</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-sans ${
                      pair.exactMatch
                        ? 'bg-[#5AA382]/15 text-[#5AA382]'
                        : pair.rootMatch
                          ? 'bg-[#C8A977]/15 text-[#C8A977]'
                          : 'bg-[#D4894A]/15 text-[#D4894A]'
                    }`}
                  >
                    {pair.exactMatch
                      ? lang === 'zh' ? '完全一致' : 'Exact'
                      : pair.rootMatch
                        ? lang === 'zh' ? '根音一致' : 'Same Root'
                        : lang === 'zh' ? '和弦不同' : 'Different'}
                  </span>
                </div>

                {/* Clickable Row A */}
                <button
                  type="button"
                  title={lang === 'zh' ? `点击试听 Track A (${pair.startA.toFixed(1)}s)` : `Play Track A at ${pair.startA.toFixed(1)}s`}
                  onClick={() =>
                    void engine.playUrl(`/api/tracks/${trkA.trackId}/audio/working`, {
                      label: `A · ${pair.chordA} (${pair.romanA})`,
                      color: '#5D93C4',
                      trackId: trkA.trackId,
                      startSec: pair.startA,
                      loopRange: [pair.startA, pair.endA],
                    })
                  }
                  className="w-full px-2 py-1 rounded bg-[#5D93C4]/8 hover:bg-[#5D93C4]/22 transition-colors flex items-center justify-between gap-1.5 text-left text-xs cursor-pointer"
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <Play className="w-2.5 h-2.5 text-[#5D93C4] shrink-0" />
                    <span className="text-[#5D93C4] font-medium truncate">A: {pair.chordA}</span>
                  </span>
                  <span className="font-mono-tabular text-[10px] text-[#9CA3AF] shrink-0">{pair.romanA}</span>
                </button>

                {/* Clickable Row B (original + transposed) */}
                <button
                  type="button"
                  title={lang === 'zh' ? `点击试听 Track B (${pair.startB.toFixed(1)}s)` : `Play Track B at ${pair.startB.toFixed(1)}s`}
                  onClick={() =>
                    void engine.playUrl(`/api/tracks/${trkB.trackId}/audio/working`, {
                      label: `B · ${pair.chordB} (${pair.romanB})`,
                      color: '#D4894A',
                      trackId: trkB.trackId,
                      startSec: pair.startB,
                      loopRange: [pair.startB, pair.endB],
                    })
                  }
                  className="w-full px-2 py-1 rounded bg-[#D4894A]/8 hover:bg-[#D4894A]/22 transition-colors flex items-center justify-between gap-1.5 text-left text-xs cursor-pointer"
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <Play className="w-2.5 h-2.5 text-[#D4894A] shrink-0" />
                    <span className="text-[#D4894A] font-medium truncate">
                      B: {pair.chordB}{shift !== 0 ? ` → ${pair.chordBTransposed}` : ''}
                    </span>
                  </span>
                  <span className="font-mono-tabular text-[10px] text-[#9CA3AF] shrink-0">{pair.romanB}</span>
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="studio-inset p-4 text-xs text-[#9CA3AF]">
            {lang === 'zh'
              ? '暂无对齐后的双行和弦对比窗口（请检查对齐覆盖率或查看下方高级编辑）。'
              : 'No aligned chord pairs available (songs may be unrelated; see Advanced Analysis for individual chords).'}
          </div>
        )}
      </div>

      {/* 3. Lyrics & Cross-Lingual Comparison */}
      <LyricsLanguageTab
        tracks={tracks}
        lyricsByTrack={lyricsByTrack}
        onUpdateLyrics={onUpdateLyrics}
        onSimilarityUpdated={() => {}}
      />

      {/* 4. Cantonese Tone-Melody Auxiliary Analysis (only when Cantonese applies) */}
      {hasCantoneseLyrics && (
        <div className="studio-surface p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-medium text-[#F2F1EE]">
                {lang === 'zh'
                  ? '为什么粤语填词必须跟着旋律走？—— 粤语「协音」原理解析'
                  : 'Why Cantonese Lyrics Must Follow the Melody — Tone–Melody Mapping'}
              </h3>
              <p className="text-xs text-[#9CA3AF] mt-1 leading-relaxed">
                {lang === 'zh'
                  ? '粤语每个字本身带固有声调（1–6 调，五度音域 1 最低到 5 最高）：如果高音区填了低声调汉字就会变成“倒字”甚至听错意思。'
                  : 'Because Cantonese lexical tones carry meaning, lyricists match syllable speech-tone heights (Chao 1–5) to the Japanese melody contour.'}
              </p>
            </div>
            <span className="px-2 py-0.5 rounded bg-[#C8A977]/15 text-[#C8A977] text-[10px]">
              {lang === 'zh' ? '文化与语言适应原理示例' : exampleLoaded ? '1989 Case Reference' : 'Linguistic Reference'}
            </span>
          </div>

          <div className="studio-inset px-3.5 py-2.5 text-xs text-[#D6D3CE] leading-relaxed">
            {lang === 'zh'
              ? '怎么看这张图：绿色实线是原曲副歌旋律的音高走向，金色虚线是歌词「來日縱是千千闕歌」8 个汉字自身的粤语声调起伏。两条线几乎同步上升与回落，说明林振强在保留近藤真彦原曲旋律的前提下，选字精准贴合了旋律轮廓。'
              : 'How to read this chart: the green solid line plots the sung melody pitch contour, while the gold dashed line plots the Cantonese lexical tone height [21, 22, 33, 22, 55, 55, 33, 55] of the iconic hook line. Their near-parallel contour shows why Cantonese adaptation preserves the exact tune while sounding linguistically natural.'}
          </div>

          <ToneMelodyChart
            syllables={lyricsCaseData.cantoneseToneMapping.lines[0].syllables}
            accentColor="#5AA382"
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-[#9CA3AF]">
            <div className="studio-inset px-3 py-2">
              <strong className="text-[#F2F1EE]">{lang === 'zh' ? '低音起步：' : 'Low start: '}</strong>
              {lang === 'zh' ? '「來[21] 日[22]」对应低音 Eb4 → F4' : '來[21] 日[22] map onto low Eb4 → F4'}
            </div>
            <div className="studio-inset px-3 py-2">
              <strong className="text-[#F2F1EE]">{lang === 'zh' ? '中音过渡：' : 'Mid bridge: '}</strong>
              {lang === 'zh' ? '「縱[33] 是[22]」托住句中上行' : '縱[33] 是[22] bridge the rising contour'}
            </div>
            <div className="studio-inset px-3 py-2">
              <strong className="text-[#F2F1EE]">{lang === 'zh' ? '高潮落点：' : 'Peak notes: '}</strong>
              {lang === 'zh' ? '「千[55] 千[55] 歌[55]」稳居高音 C5' : '千[55] 千[55] 歌[55] land on high C5'}
            </div>
          </div>
        </div>
      )}

      {/* 5. Collapsible Advanced Analysis (MFCC, Spectral, Chroma Heatmap, Note/Chord Editor) */}
      <div className="studio-surface overflow-hidden">
        <button
          type="button"
          onClick={() => setAdvOpen((v) => !v)}
          className="w-full px-5 py-3.5 flex items-center justify-between text-xs font-medium text-[#9CA3AF] hover:text-[#F2F1EE]"
        >
          <span>
            {lang === 'zh'
              ? '高级专业分析 (Advanced Analysis: 音符与和弦人工修正、Chroma 热力图、12移调得分与频谱参数)'
              : 'Advanced Analysis (Note/Chord Manual Correction, 12-Bin Chroma Heatmap, Shift Profile & Spectral Metrics)'}
          </span>
          {advOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        </button>

        {advOpen && (
          <div className="p-5 pt-2 space-y-5 hairline-t">
            {/* Switch A / B for Manual Note & Chord Edits */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditingSlot('A')}
                className={`px-3 py-1 rounded text-xs ${
                  editingSlot === 'A' ? 'bg-[#5D93C4]/25 text-[#F2F1EE]' : 'bg-[#0E1013] text-[#9CA3AF]'
                }`}
              >
                Edit Track A ({trkA.title})
              </button>
              <button
                type="button"
                onClick={() => setEditingSlot('B')}
                className={`px-3 py-1 rounded text-xs ${
                  editingSlot === 'B' ? 'bg-[#D4894A]/25 text-[#F2F1EE]' : 'bg-[#0E1013] text-[#9CA3AF]'
                }`}
              >
                Edit Track B ({trkB.title})
              </button>
            </div>

            {activeEditHarm && (
              <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto">
                {activeEditHarm.chords.slice(0, 24).map((ch) => (
                  <div key={ch.id} className="studio-inset px-2.5 py-1.5 text-xs">
                    <div className="text-[10px] font-mono-tabular text-[#6B7280]">{ch.startSec.toFixed(1)}s</div>
                    <input
                      type="text"
                      defaultValue={ch.chord}
                      onBlur={(e) => {
                        if (e.target.value !== ch.chord) void updateChordLabel(ch.id, e.target.value);
                      }}
                      className="w-14 bg-transparent text-[#F2F1EE] border-b border-white/10"
                    />
                    <div className="text-[10px] text-[#C8A977]">{ch.roman}</div>
                  </div>
                ))}
              </div>
            )}

            {activeEditMel && activeEditMel.notes.length > 0 && (
              <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto">
                {activeEditMel.notes.slice(0, 24).map((n) => (
                  <div key={n.id} className="studio-inset px-2 py-1 flex items-center gap-1.5 text-xs">
                    <span className="font-mono-tabular">{n.noteName}</span>
                    <button type="button" onClick={() => void adjustNoteSemitone(n.id, -1)} className="px-1 bg-white/5 rounded text-[10px]">-1</button>
                    <button type="button" onClick={() => void adjustNoteSemitone(n.id, 1)} className="px-1 bg-white/5 rounded text-[10px]">+1</button>
                  </div>
                ))}
              </div>
            )}

            {/* 12-Shift DTW Scores */}
            {alignment?.shiftScores && (
              <div className="space-y-1.5">
                <div className="text-xs text-[#9CA3AF]">12-Transposition DTW Chroma Scores (Track B → A)</div>
                <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5 text-center font-mono-tabular text-[10px]">
                  {alignment.shiftScores.map((s) => (
                    <div
                      key={s.shiftSemitones}
                      className={`p-1.5 rounded ${
                        s.shiftSemitones === shift
                          ? 'bg-[#C8A977]/25 text-[#C8A977] border border-[#C8A977]/50'
                          : 'bg-[#0E1013] text-[#9CA3AF]'
                      }`}
                    >
                      <div>{s.shiftSemitones >= 0 ? `+${s.shiftSemitones}` : s.shiftSemitones}</div>
                      <div>{(s.score * 100).toFixed(0)}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Chroma Heatmap + Spectral Centroid */}
            {harmA && harmB && (
              <div className="space-y-2">
                <div className="grid grid-cols-[64px_repeat(12,minmax(0,1fr))] gap-1 text-center text-[10px] font-mono-tabular">
                  <div />
                  {harmA.pitchClasses.map((pc) => (
                    <div key={pc} className="text-[#6B7280]">{pc}</div>
                  ))}
                  <div className="text-left text-[#5D93C4]">Track A</div>
                  {harmA.normalizedChroma.map((v, i) => (
                    <div key={i} className="h-6 rounded-xs flex items-center justify-center" style={{ backgroundColor: '#5D93C4', opacity: Math.max(0.15, v), color: v > 0.55 ? '#0E1013' : '#F2F1EE' }}>
                      {v.toFixed(1)}
                    </div>
                  ))}
                  <div className="text-left text-[#D4894A]">Track B</div>
                  {harmB.normalizedChroma.map((v, i) => (
                    <div key={i} className="h-6 rounded-xs flex items-center justify-center" style={{ backgroundColor: '#D4894A', opacity: Math.max(0.15, v), color: v > 0.55 ? '#0E1013' : '#F2F1EE' }}>
                      {v.toFixed(1)}
                    </div>
                  ))}
                </div>
                <div className="text-[11px] text-[#6B7280]">
                  Spectral Centroid: A {anA?.features?.advanced?.spectralCentroidHz ?? '—'} Hz · B {anB?.features?.advanced?.spectralCentroidHz ?? '—'} Hz (Signal brightness only; never used to infer emotion or cultural identity).
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
