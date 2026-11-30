import React, { useState } from 'react';
import { Play, Pause, ArrowLeftRight, Repeat } from 'lucide-react';
import { AnalysisJob, TrackSlot, UploadedTrack } from '@/types/lab';
import { useAudio } from '@/audio/AudioContext';
import { useI18n } from '@/i18n/I18nContext';
import { WaveformCanvas } from '@/components/viz/WaveformCanvas';

interface Props {
  tracks: Partial<Record<TrackSlot, UploadedTrack>>;
  job?: AnalysisJob | null;
}

const COLORS: Record<TrackSlot, string> = {
  A: '#5D93C4',
  B: '#D4894A',
  C: '#5AA382',
};

export const DualPlayerPanel: React.FC<Props> = ({ tracks, job }) => {
  const { engine, state } = useAudio();
  const { lang } = useI18n();
  const [anchorSlot, setAnchorSlot] = useState<'A' | 'B'>('A');

  const activeSlots = (['A', 'B', 'C'] as TrackSlot[]).filter((s) => Boolean(tracks[s]));
  if (activeSlots.length === 0) return null;

  const anchorTrack = tracks[anchorSlot] ?? tracks.A;
  const anchorSections = anchorTrack
    ? job?.results.tracks[anchorTrack.trackId]?.features?.sections ?? []
    : [];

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

  const handleABToggle = () => {
    if (!tracks.A || !tracks.B) return;
    const isCurrentlyA = state.customTrackId === tracks.A.trackId;
    const nextSlot: TrackSlot = isCurrentlyA ? 'B' : 'A';
    const nextTrack = tracks[nextSlot]!;
    const offset = Math.min(state.currentTime, Math.max(0, nextTrack.durationSec - 0.5));
    void engine.playUrl(`/api/tracks/${nextTrack.trackId}/audio/working`, {
      label: `${nextSlot}: ${nextTrack.title}`,
      color: COLORS[nextSlot],
      trackId: nextTrack.trackId,
      startSec: offset,
    });
  };

  return (
    <section className="studio-surface p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs font-medium text-[#9CA3AF]">
          {lang === 'zh' ? '双轨真实原声波形对照播放器' : 'Dual-Track Real PCM Waveform Player'}
        </div>
        {tracks.A && tracks.B && (
          <button
            type="button"
            onClick={handleABToggle}
            className="px-3 py-1 rounded-md bg-[#1D2128] hover:bg-[#232830] border border-white/10 text-xs text-[#F2F1EE] flex items-center gap-1.5 transition-colors"
          >
            <ArrowLeftRight className="w-3.5 h-3.5 text-[#C8A977]" />
            <span>{lang === 'zh' ? '同位置 A/B 切换试听' : 'A / B Switch at Cursor'}</span>
          </button>
        )}
      </div>

      <div className="space-y-3">
        {activeSlots.map((slot) => {
          const trk = tracks[slot]!;
          const isThis = state.mode === 'url' && state.customTrackId === trk.trackId;
          const isPlayingThis = isThis && state.isPlaying;
          const progress = isThis && trk.durationSec > 0 ? state.currentTime / trk.durationSec : 0;
          const sections = job?.results.tracks[trk.trackId]?.features?.sections ?? [];
          const markersNorm = sections
            .slice(1)
            .map((s) => s.startSec / Math.max(1, trk.durationSec));

          return (
            <div key={trk.trackId} className="studio-inset p-3.5 flex flex-col sm:flex-row sm:items-center gap-3.5">
              <div className="flex items-center gap-3 sm:w-64 shrink-0">
                <button
                  type="button"
                  onClick={() => toggleSlotPlay(slot)}
                  className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-[#0E1013] transition-transform active:scale-95"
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
                  height={46}
                  markersNorm={markersNorm}
                  onSeekRatio={(ratio) => {
                    const sec = ratio * trk.durationSec;
                    if (isThis) {
                      engine.seek(sec);
                    } else {
                      void engine.playUrl(`/api/tracks/${trk.trackId}/audio/working`, {
                        label: `${slot}: ${trk.title}`,
                        color: COLORS[slot],
                        trackId: trk.trackId,
                        startSec: sec,
                      });
                    }
                  }}
                />
              </div>

              <div className="font-mono-tabular text-[11px] text-[#6B7280] sm:w-16 text-right shrink-0">
                {trk.durationSec.toFixed(1)}s
              </div>
            </div>
          );
        })}
      </div>

      {/* Structural Segment Anchors (matching Case Study phrase jump bar) */}
      {anchorTrack && anchorSections.length > 0 && (
        <div className="pt-3 hairline-t space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-[#9CA3AF]">
              <span>
                {lang === 'zh'
                  ? '实测曲式段落定位（点击跳转或循环该段落）'
                  : 'Detected Structural Segments (Click to Jump or Loop)'}
              </span>
              {tracks.A && tracks.B && (
                <div className="flex bg-[#0E1013] p-0.5 rounded text-[11px]">
                  {(['A', 'B'] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setAnchorSlot(s)}
                      className={`px-2 py-0.5 rounded ${
                        anchorSlot === s ? 'bg-[#232830] text-[#F2F1EE]' : 'text-[#6B7280]'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {state.loopRange && (
              <button
                type="button"
                onClick={() => engine.toggleLoop(null)}
                className="text-[11px] text-[#C8A977] flex items-center gap-1"
              >
                <Repeat className="w-3 h-3" />
                <span>{lang === 'zh' ? '清除段落循环' : 'Clear Segment Loop'}</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {anchorSections.slice(0, 12).map((sec) => {
              const active =
                state.customTrackId === anchorTrack.trackId &&
                state.currentTime >= sec.startSec &&
                state.currentTime < sec.endSec;
              return (
                <div
                  key={sec.index}
                  className={`studio-inset p-2.5 space-y-1.5 ${
                    active ? 'ring-1 ring-[#C8A977]' : ''
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] font-mono-tabular text-[#9CA3AF]">
                    <span>{sec.label}</span>
                    <span>{sec.startSec.toFixed(0)}–{sec.endSec.toFixed(0)}s</span>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        void engine.playUrl(`/api/tracks/${anchorTrack.trackId}/audio/working`, {
                          label: `${anchorSlot}: ${anchorTrack.title}`,
                          color: COLORS[anchorSlot],
                          trackId: anchorTrack.trackId,
                          startSec: sec.startSec,
                        })
                      }
                      className="flex-1 py-1 rounded bg-[#15181D] hover:bg-white/10 text-[10px] text-[#F2F1EE]"
                    >
                      {lang === 'zh' ? '跳转' : 'Jump'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void engine.playUrl(`/api/tracks/${anchorTrack.trackId}/audio/working`, {
                          label: `${anchorSlot}: ${anchorTrack.title} (${sec.label})`,
                          color: COLORS[anchorSlot],
                          trackId: anchorTrack.trackId,
                          startSec: sec.startSec,
                          loopRange: [sec.startSec, sec.endSec],
                        })
                      }
                      className="flex-1 py-1 rounded bg-[#15181D] hover:bg-white/10 text-[10px] text-[#C8A977]"
                    >
                      {lang === 'zh' ? '循环' : 'Loop'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
