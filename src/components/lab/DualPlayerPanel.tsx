import React, { useState } from 'react';
import { Play, Pause, ArrowLeftRight, Repeat, Plus, Link2 } from 'lucide-react';
import { AlignmentResult, SelectedWindow, TrackSlot, UploadedTrack } from '@/types/lab';
import { api } from '@/api/client';
import { useAudio } from '@/audio/AudioContext';
import { useI18n } from '@/i18n/I18nContext';
import { WaveformCanvas } from '@/components/viz/WaveformCanvas';

interface Props {
  tracks: Partial<Record<TrackSlot, UploadedTrack>>;
  alignment?: AlignmentResult | null;
  selectedWindow?: SelectedWindow | null;
  onSelectWindow?: (win: SelectedWindow | null) => void;
  onAlignmentUpdated?: (al: AlignmentResult) => void;
}

const COLORS: Record<TrackSlot, string> = {
  A: '#5D93C4',
  B: '#D4894A',
  C: '#5AA382',
};

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function mapTimeAtoB(tA: number, timeMap: { tA: number; tB: number }[]): number | null {
  if (!timeMap || timeMap.length === 0) return null;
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
  return null;
}

function mapTimeBtoA(tB: number, timeMap: { tA: number; tB: number }[]): number | null {
  if (!timeMap || timeMap.length === 0) return null;
  if (tB <= timeMap[0].tB) return timeMap[0].tA;
  if (tB >= timeMap[timeMap.length - 1].tB) return timeMap[timeMap.length - 1].tA;
  for (let i = 0; i < timeMap.length - 1; i++) {
    const p0 = timeMap[i];
    const p1 = timeMap[i + 1];
    if (tB >= p0.tB && tB <= p1.tB) {
      const span = Math.max(0.001, p1.tB - p0.tB);
      return p0.tA + ((tB - p0.tB) / span) * (p1.tA - p0.tA);
    }
  }
  return null;
}

export const DualPlayerPanel: React.FC<Props> = ({
  tracks,
  alignment,
  selectedWindow,
  onSelectWindow,
  onAlignmentUpdated,
}) => {
  const { engine, state } = useAudio();
  const { lang } = useI18n();
  const [anchorFormOpen, setAnchorFormOpen] = useState(false);
  const [manStartA, setManStartA] = useState(60);
  const [manEndA, setManEndA] = useState(76);
  const [manStartB, setManStartB] = useState(60);
  const [manEndB, setManEndB] = useState(76);

  const activeSlots = (['A', 'B', 'C'] as TrackSlot[]).filter((s) => Boolean(tracks[s]));
  if (activeSlots.length === 0) return null;

  const trkA = tracks.A;
  const trkB = tracks.B;
  const timeMap = alignment?.timeMap ?? [];
  const phrases = alignment?.phraseWindows ?? [];

  const isPlayingA = trkA && state.mode === 'url' && state.customTrackId === trkA.trackId;
  const isPlayingB = trkB && state.mode === 'url' && state.customTrackId === trkB.trackId;

  // Compute mirrored synchronized cursor position across aligned timeMap
  const syncedCursorA = isPlayingA
    ? state.currentTime
    : isPlayingB && timeMap.length > 0
      ? mapTimeBtoA(state.currentTime, timeMap) ?? state.currentTime
      : 0;
  const syncedCursorB = isPlayingB
    ? state.currentTime
    : isPlayingA && timeMap.length > 0
      ? mapTimeAtoB(state.currentTime, timeMap) ?? state.currentTime
      : 0;

  const toggleSlotPlay = (slot: TrackSlot) => {
    const trk = tracks[slot];
    if (!trk) return;
    const isPlayingThis = state.isPlaying && state.mode === 'url' && state.customTrackId === trk.trackId;
    if (isPlayingThis) {
      engine.pause();
    } else {
      void engine.playUrl(`/api/tracks/${trk.trackId}/audio/working`, {
        label: `${slot}: ${trk.title}`,
        color: COLORS[slot],
        trackId: trk.trackId,
        startSec: 0,
      });
    }
  };

  // True music-aligned A/B switch (uses timeMap instead of raw identical seconds)
  const handleAlignedABToggle = () => {
    if (!trkA || !trkB) return;
    const currentlyA = state.customTrackId === trkA.trackId;
    if (currentlyA) {
      const targetB = (timeMap.length > 0 ? mapTimeAtoB(state.currentTime, timeMap) : null) ?? state.currentTime;
      const clamped = Math.min(Math.max(0, targetB), Math.max(0, trkB.durationSec - 0.5));
      void engine.playUrl(`/api/tracks/${trkB.trackId}/audio/working`, {
        label: `B: ${trkB.title}`,
        color: COLORS.B,
        trackId: trkB.trackId,
        startSec: clamped,
      });
    } else {
      const targetA = (timeMap.length > 0 ? mapTimeBtoA(state.currentTime, timeMap) : null) ?? state.currentTime;
      const clamped = Math.min(Math.max(0, targetA), Math.max(0, trkA.durationSec - 0.5));
      void engine.playUrl(`/api/tracks/${trkA.trackId}/audio/working`, {
        label: `A: ${trkA.title}`,
        color: COLORS.A,
        trackId: trkA.trackId,
        startSec: clamped,
      });
    }
  };

  const handleSaveManualAnchor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trkA || !trkB) return;
    const updated = await api.addManualAnchor({
      trackAId: trkA.trackId,
      trackBId: trkB.trackId,
      startA: manStartA,
      endA: manEndA,
      startB: manStartB,
      endB: manEndB,
      label: `Manual ${fmtTime(manStartA)}↔${fmtTime(manStartB)}`,
    });
    onAlignmentUpdated?.(updated);
    setAnchorFormOpen(false);
  };

  return (
    <section className="studio-surface p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-[#9CA3AF]">
          <Link2 className="w-3.5 h-3.5 text-[#C8A977]" />
          <span>
            {alignment && alignment.matchedSegments.length > 0
              ? lang === 'zh'
                ? `CSI 同源与对齐时间轴（${alignment.bestShiftSemitones >= 0 ? '+' : ''}${alignment.bestShiftSemitones} st · ${alignment.csiSummary ? `Z=${alignment.csiSummary.shiftZScore.toFixed(1)} · ` : ''}覆盖 A ${Math.round(alignment.coverageA * 100)}% / B ${Math.round(alignment.coverageB * 100)}%${alignment.pathDiagnostics ? ` · 对角比 ${Math.round(alignment.pathDiagnostics.fineDiagRatio * 100)}%` : ''}）`
                : `CSI & Synchronized Timeline (${alignment.bestShiftSemitones >= 0 ? '+' : ''}${alignment.bestShiftSemitones} st · ${alignment.csiSummary ? `Z=${alignment.csiSummary.shiftZScore.toFixed(1)} · ` : ''}Cov A ${Math.round(alignment.coverageA * 100)}% / B ${Math.round(alignment.coverageB * 100)}%${alignment.pathDiagnostics ? ` · Diag ${Math.round(alignment.pathDiagnostics.fineDiagRatio * 100)}%` : ''})`
              : lang === 'zh'
                ? '双歌曲真实波形对照时间轴（未检出高可信共享乐段）'
                : 'Dual-Track Real PCM Waveform Timeline (No reliable shared sections)'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedWindow && (
            <button
              type="button"
              onClick={() => onSelectWindow?.(null)}
              className="px-2.5 py-1 rounded-md text-xs text-[#5AA382] bg-[#5AA382]/12 border border-[#5AA382]/35 hover:bg-[#5AA382]/20"
            >
              {lang === 'zh'
                ? `局部分析中 (${fmtTime(selectedWindow.startA)}–${fmtTime(selectedWindow.endA)}) · 返回全曲`
                : `Focused (${fmtTime(selectedWindow.startA)}–${fmtTime(selectedWindow.endA)}) · Full Song`}
            </button>
          )}
          {state.loopRange && (
            <button
              type="button"
              onClick={() => engine.toggleLoop(null)}
              className="px-2.5 py-1 rounded-md text-xs text-[#C8A977] bg-[#C8A977]/10 flex items-center gap-1"
            >
              <Repeat className="w-3 h-3" />
              <span>{lang === 'zh' ? '取消循环' : 'Clear Loop'}</span>
            </button>
          )}
          {trkA && trkB && (
            <button
              type="button"
              onClick={handleAlignedABToggle}
              className="px-3 py-1 rounded-md bg-[#1D2128] hover:bg-[#232830] border border-white/10 text-xs text-[#F2F1EE] flex items-center gap-1.5"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-[#C8A977]" />
              <span>
                {timeMap.length > 0
                  ? lang === 'zh'
                    ? '按音乐对应乐句 A/B 切换'
                    : 'Aligned A / B Switch'
                  : lang === 'zh'
                    ? 'A / B 切换试听'
                    : 'A / B Switch'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Waveforms with Dual Aligned Cursors */}
      <div className="space-y-3">
        {activeSlots.map((slot) => {
          const trk = tracks[slot]!;
          const isThis = state.mode === 'url' && state.customTrackId === trk.trackId;
          const isPlayingThis = isThis && state.isPlaying;
          const displayTime =
            slot === 'A' ? syncedCursorA : slot === 'B' ? syncedCursorB : isThis ? state.currentTime : 0;
          const progress = trk.durationSec > 0 ? Math.min(1, displayTime / trk.durationSec) : 0;

          return (
            <div key={trk.trackId} className="studio-inset p-3.5 flex flex-col sm:flex-row sm:items-center gap-3.5">
              <div className="flex items-center gap-3 sm:w-64 shrink-0">
                <button
                  type="button"
                  onClick={() => toggleSlotPlay(slot)}
                  className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-[#0E1013]"
                  style={{ backgroundColor: COLORS[slot] }}
                >
                  {isPlayingThis ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                </button>
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[#F2F1EE] truncate">
                    {slot} · {trk.title}
                  </div>
                  <div className="text-[11px] text-[#9CA3AF] truncate">{trk.artist}</div>
                </div>
              </div>

              <div className="flex-1 min-w-0">
                <WaveformCanvas
                  peaks={trk.waveformPeaks}
                  progress={progress}
                  color={COLORS[slot]}
                  height={44}
                  onSeekRatio={(ratio) => {
                    const sec = ratio * trk.durationSec;
                    void engine.playUrl(`/api/tracks/${trk.trackId}/audio/working`, {
                      label: `${slot}: ${trk.title}`,
                      color: COLORS[slot],
                      trackId: trk.trackId,
                      startSec: sec,
                    });
                  }}
                />
              </div>

              <div className="font-mono-tabular text-[11px] text-[#9CA3AF] sm:w-20 text-right shrink-0">
                {fmtTime(displayTime)} / {fmtTime(trk.durationSec)}
              </div>
            </div>
          );
        })}
      </div>

      {/* Interactive Cross-Song Alignment Ribbon Bridge (connects Track A & Track B waveforms) */}
      {trkA && trkB && alignment && (alignment.matchedSegments.length > 0 || (alignment.unmatchedSegmentsA?.length ?? 0) > 0) && (
        <div className="studio-inset px-3 py-2 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#9CA3AF]">
            <span>
              {lang === 'zh'
                ? '对应乐段连线图（点击任意彩色连线区域即可聚焦下方所有图表到该乐段）'
                : 'Alignment Ribbon Bridge (Click any connected region below to synchronize all charts to that phrase window)'}
            </span>
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2 rounded-xs bg-[#5AA382]/55 inline-block" />
                {lang === 'zh' ? '匹配区域' : 'Matched'}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2 rounded-xs bg-white/10 inline-block" />
                {lang === 'zh' ? '未匹配区间' : 'Unmatched'}
              </span>
            </div>
          </div>

          <svg viewBox="0 0 1000 58" className="w-full h-14 overflow-visible">
            {/* Base timelines A (top) & B (bottom) */}
            <rect x="0" y="2" width="1000" height="8" rx="3" fill="rgba(255,255,255,0.06)" />
            <rect x="0" y="48" width="1000" height="8" rx="3" fill="rgba(255,255,255,0.06)" />

            {/* Unmatched regions A/B in muted amber/slate */}
            {(alignment.unmatchedSegmentsA ?? []).map((u, idx) => {
              const x0 = (u.startSec / Math.max(1, trkA.durationSec)) * 1000;
              const w = Math.max(2, ((u.endSec - u.startSec) / Math.max(1, trkA.durationSec)) * 1000);
              return <rect key={`ua-${idx}`} x={x0} y="2" width={w} height="8" rx="2" fill="rgba(255,255,255,0.09)" />;
            })}
            {(alignment.unmatchedSegmentsB ?? []).map((u, idx) => {
              const x0 = (u.startSec / Math.max(1, trkB.durationSec)) * 1000;
              const w = Math.max(2, ((u.endSec - u.startSec) / Math.max(1, trkB.durationSec)) * 1000);
              return <rect key={`ub-${idx}`} x={x0} y="48" width={w} height="8" rx="2" fill="rgba(255,255,255,0.09)" />;
            })}

            {/* Connecting ribbons linking Track A [startA..endA] to Track B [startB..endB] */}
            {alignment.matchedSegments.map((seg) => {
              const ax0 = (seg.startA / Math.max(1, trkA.durationSec)) * 1000;
              const ax1 = (seg.endA / Math.max(1, trkA.durationSec)) * 1000;
              const bx0 = (seg.startB / Math.max(1, trkB.durationSec)) * 1000;
              const bx1 = (seg.endB / Math.max(1, trkB.durationSec)) * 1000;
              const isSelected = selectedWindow?.id === seg.id;
              const fill = isSelected
                ? 'rgba(200, 169, 119, 0.42)'
                : `rgba(90, 163, 130, ${Math.max(0.18, (seg.chromaScore - 0.5) * 0.65).toFixed(2)})`;
              const stroke = isSelected ? '#C8A977' : 'rgba(90, 163, 130, 0.55)';
              const pathD = `M ${ax0} 10 L ${ax1} 10 C ${ax1} 28, ${bx1} 30, ${bx1} 48 L ${bx0} 48 C ${bx0} 30, ${ax0} 28, ${ax0} 10 Z`;
              return (
                <g
                  key={seg.id}
                  onClick={() =>
                    onSelectWindow?.(
                      isSelected
                        ? null
                        : {
                            id: seg.id,
                            label: seg.label,
                            startA: seg.startA,
                            endA: seg.endA,
                            startB: seg.startB,
                            endB: seg.endB,
                          }
                    )
                  }
                  className="cursor-pointer transition-opacity hover:opacity-100"
                >
                  <title>{`${seg.label}: A ${fmtTime(seg.startA)}–${fmtTime(seg.endA)} ↔ B ${fmtTime(seg.startB)}–${fmtTime(seg.endB)} (Chroma ${(seg.chromaScore * 100).toFixed(0)}%)`}</title>
                  <rect x={ax0} y="2" width={Math.max(3, ax1 - ax0)} height="8" rx="2" fill="#5D93C4" />
                  <rect x={bx0} y="48" width={Math.max(3, bx1 - bx0)} height="8" rx="2" fill="#D4894A" />
                  <path d={pathD} fill={fill} stroke={stroke} strokeWidth={isSelected ? 1.5 : 0.8} />
                </g>
              );
            })}

            {/* Mirrored cursor markers */}
            {trkA && (
              <line
                x1={(syncedCursorA / Math.max(1, trkA.durationSec)) * 1000}
                y1="0"
                x2={(syncedCursorA / Math.max(1, trkA.durationSec)) * 1000}
                y2="14"
                stroke="#F2F1EE"
                strokeWidth="2"
              />
            )}
            {trkB && (
              <line
                x1={(syncedCursorB / Math.max(1, trkB.durationSec)) * 1000}
                y1="44"
                x2={(syncedCursorB / Math.max(1, trkB.durationSec)) * 1000}
                y2="58"
                stroke="#F2F1EE"
                strokeWidth="2"
              />
            )}
          </svg>
        </div>
      )}

      {/* Matched Corresponding Phrase Anchors */}
      {trkA && trkB && alignment && (
        <div className="pt-3 hairline-t space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[#9CA3AF]">
              {phrases.length > 0
                ? lang === 'zh'
                  ? `对应乐段与一对多重复段落（共 ${phrases.length} 段，点击可直接听 A / B 同一段旋律）`
                  : `Aligned & One-to-Many Repeat Sections (${phrases.length} windows · click Play A / B to audition)`
                : lang === 'zh'
                  ? '未检测到可靠的局部对应乐段（两首歌曲可能无共享作曲来源，已自动暂停强制对齐）'
                  : 'No reliable local shared sections detected (automatic forced alignment withheld; manual anchors available)'}
            </span>

            <button
              type="button"
              onClick={() => setAnchorFormOpen((v) => !v)}
              className="text-[11px] text-[#C8A977] hover:underline flex items-center gap-1"
            >
              <Plus className="w-3 h-3" />
              <span>{lang === 'zh' ? '手动校正/添加对齐锚点' : 'Add Manual Anchor'}</span>
            </button>
          </div>

          {anchorFormOpen && (
            <form onSubmit={handleSaveManualAnchor} className="studio-inset p-3 grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs items-end">
              <label className="space-y-1">
                <span className="text-[#9CA3AF] text-[10px]">A Start (s)</span>
                <input type="number" value={manStartA} onChange={(e) => setManStartA(Number(e.target.value))} className="w-full bg-[#15181D] border border-white/10 rounded px-2 py-1 text-[#F2F1EE]" />
              </label>
              <label className="space-y-1">
                <span className="text-[#9CA3AF] text-[10px]">A End (s)</span>
                <input type="number" value={manEndA} onChange={(e) => setManEndA(Number(e.target.value))} className="w-full bg-[#15181D] border border-white/10 rounded px-2 py-1 text-[#F2F1EE]" />
              </label>
              <label className="space-y-1">
                <span className="text-[#9CA3AF] text-[10px]">B Start (s)</span>
                <input type="number" value={manStartB} onChange={(e) => setManStartB(Number(e.target.value))} className="w-full bg-[#15181D] border border-white/10 rounded px-2 py-1 text-[#F2F1EE]" />
              </label>
              <label className="space-y-1">
                <span className="text-[#9CA3AF] text-[10px]">B End (s)</span>
                <input type="number" value={manEndB} onChange={(e) => setManEndB(Number(e.target.value))} className="w-full bg-[#15181D] border border-white/10 rounded px-2 py-1 text-[#F2F1EE]" />
              </label>
              <button type="submit" className="py-1.5 px-3 rounded bg-[#C8A977] text-[#0E1013] font-medium">
                {lang === 'zh' ? '保存锚点' : 'Save'}
              </button>
            </form>
          )}

          {phrases.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {phrases.slice(0, 8).map((ph) => {
                const isSel = selectedWindow?.id === ph.id;
                return (
                  <div
                    key={ph.id}
                    className={`studio-inset p-2.5 space-y-2 border transition-colors ${
                      isSel ? 'border-[#C8A977]/60 bg-[#C8A977]/5' : 'border-transparent'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <button
                        type="button"
                        onClick={() =>
                          onSelectWindow?.(
                            isSel
                              ? null
                              : {
                                  id: ph.id,
                                  label: ph.label,
                                  startA: ph.startA,
                                  endA: ph.endA,
                                  startB: ph.startB,
                                  endB: ph.endB,
                                }
                          )
                        }
                        className="text-[#F2F1EE] font-medium hover:text-[#C8A977] text-left"
                      >
                        {ph.label} {isSel ? '✓' : ''}
                      </button>
                      <span className="font-mono-tabular text-[10px] text-[#5AA382]">
                        {Math.round(ph.chromaScore * 100)}%
                      </span>
                    </div>
                    <div className="font-mono-tabular text-[10px] text-[#9CA3AF]">
                      A {fmtTime(ph.startA)}–{fmtTime(ph.endA)} ↔ B {fmtTime(ph.startB)}–{fmtTime(ph.endB)}
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectWindow?.({
                            id: ph.id,
                            label: ph.label,
                            startA: ph.startA,
                            endA: ph.endA,
                            startB: ph.startB,
                            endB: ph.endB,
                          });
                          void engine.playUrl(`/api/tracks/${trkA.trackId}/audio/working`, {
                            label: `A · ${ph.label}`,
                            color: COLORS.A,
                            trackId: trkA.trackId,
                            startSec: ph.startA,
                            loopRange: [ph.startA, ph.endA],
                          });
                        }}
                        className="flex-1 py-1 rounded bg-[#5D93C4]/15 hover:bg-[#5D93C4]/25 text-[10px] text-[#F2F1EE]"
                      >
                        Play A
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectWindow?.({
                            id: ph.id,
                            label: ph.label,
                            startA: ph.startA,
                            endA: ph.endA,
                            startB: ph.startB,
                            endB: ph.endB,
                          });
                          void engine.playUrl(`/api/tracks/${trkB.trackId}/audio/working`, {
                            label: `B · ${ph.label}`,
                            color: COLORS.B,
                            trackId: trkB.trackId,
                            startSec: ph.startB,
                            loopRange: [ph.startB, ph.endB],
                          });
                        }}
                        className="flex-1 py-1 rounded bg-[#D4894A]/15 hover:bg-[#D4894A]/25 text-[10px] text-[#F2F1EE]"
                      >
                        Play B
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
