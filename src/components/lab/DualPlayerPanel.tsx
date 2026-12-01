import React, { useState } from 'react';
import { Play, Pause, ArrowLeftRight, Repeat, Plus, Link2 } from 'lucide-react';
import { AlignmentResult, TrackSlot, UploadedTrack } from '@/types/lab';
import { api } from '@/api/client';
import { useAudio } from '@/audio/AudioContext';
import { useI18n } from '@/i18n/I18nContext';
import { WaveformCanvas } from '@/components/viz/WaveformCanvas';

interface Props {
  tracks: Partial<Record<TrackSlot, UploadedTrack>>;
  alignment?: AlignmentResult | null;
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

export const DualPlayerPanel: React.FC<Props> = ({ tracks, alignment, onAlignmentUpdated }) => {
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
                ? `双时间轴已对齐（最佳移调 ${alignment.bestShiftSemitones >= 0 ? '+' : ''}${alignment.bestShiftSemitones} 半音 · 覆盖 ${Math.round(alignment.coverageA * 100)}%）`
                : `Aligned Dual Timelines (${alignment.bestShiftSemitones >= 0 ? '+' : ''}${alignment.bestShiftSemitones} st · ${Math.round(alignment.coverageA * 100)}% coverage)`
              : lang === 'zh'
                ? '双歌曲真实波形对照播放器'
                : 'Dual-Track Real PCM Waveform Player'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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

      {/* Matched Corresponding Phrase Anchors */}
      {trkA && trkB && alignment && (
        <div className="pt-3 hairline-t space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[#9CA3AF]">
              {phrases.length > 0
                ? lang === 'zh'
                  ? `自动对齐的对应乐句（共 ${phrases.length} 段，点击可直接对比两首歌曲的同一段旋律）`
                  : `Aligned Corresponding Phrases (${phrases.length} windows · audition equivalent moments in A & B)`
                : lang === 'zh'
                  ? '未检测到高置信度的自动对齐乐句（两首歌可能不相关，或可手动添加对齐锚点）'
                  : 'No high-confidence matched phrases found (tracks may be unrelated, or add a manual anchor)'}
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
              {phrases.slice(0, 8).map((ph) => (
                <div key={ph.id} className="studio-inset p-2.5 space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#F2F1EE] font-medium">{ph.label}</span>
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
                      onClick={() =>
                        void engine.playUrl(`/api/tracks/${trkA.trackId}/audio/working`, {
                          label: `A · ${ph.label}`,
                          color: COLORS.A,
                          trackId: trkA.trackId,
                          startSec: ph.startA,
                          loopRange: [ph.startA, ph.endA],
                        })
                      }
                      className="flex-1 py-1 rounded bg-[#5D93C4]/15 hover:bg-[#5D93C4]/25 text-[10px] text-[#F2F1EE]"
                    >
                      Play A
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void engine.playUrl(`/api/tracks/${trkB.trackId}/audio/working`, {
                          label: `B · ${ph.label}`,
                          color: COLORS.B,
                          trackId: trkB.trackId,
                          startSec: ph.startB,
                          loopRange: [ph.startB, ph.endB],
                        })
                      }
                      className="flex-1 py-1 rounded bg-[#D4894A]/15 hover:bg-[#D4894A]/25 text-[10px] text-[#F2F1EE]"
                    >
                      Play B
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
