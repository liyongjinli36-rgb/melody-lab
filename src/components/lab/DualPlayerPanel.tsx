import React from 'react';
import { Play, Pause, ArrowLeftRight } from 'lucide-react';
import { TrackSlot, UploadedTrack } from '@/types/lab';
import { useAudio } from '@/audio/AudioContext';
import { useI18n } from '@/i18n/I18nContext';
import { WaveformCanvas } from '@/components/viz/WaveformCanvas';

interface Props {
  tracks: Partial<Record<TrackSlot, UploadedTrack>>;
}

const COLORS: Record<TrackSlot, string> = {
  A: '#5D93C4',
  B: '#D4894A',
  C: '#5AA382',
};

export const DualPlayerPanel: React.FC<Props> = ({ tracks }) => {
  const { engine, state } = useAudio();
  const { lang } = useI18n();

  const activeSlots = (['A', 'B', 'C'] as TrackSlot[]).filter((s) => Boolean(tracks[s]));
  if (activeSlots.length === 0) return null;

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
          {lang === 'zh' ? '双轨真实波形对照播放器' : 'Dual-Track Real PCM Waveform Player'}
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
                  height={44}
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
    </section>
  );
};
