import React from 'react';
import { Play, Pause, Repeat, Volume2, AlertCircle } from 'lucide-react';
import songsData from '@data/songs/songs.json';
import { useAudio } from '@/audio/AudioContext';
import { useI18n } from '@/i18n/I18nContext';
import { SongId } from '@/types/music';
import { WaveformCanvas } from '@/components/viz/WaveformCanvas';
import { VUMeter } from '@/components/common/VUMeter';
import { ProvenanceBadge } from '@/components/common/ProvenanceBadge';

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export const GlobalPlayerBar: React.FC = () => {
  const { engine, state } = useAudio();
  const { t, lang } = useI18n();

  const currentSong =
    state.activeSongId === 'shared'
      ? null
      : songsData.songs.find((s) => s.id === state.activeSongId) ?? songsData.songs[0];

  const activeColor =
    state.mode === 'reconstruction'
      ? '#C2A478'
      : state.activeLayer === 'melody'
        ? '#C2A478'
        : currentSong?.color ?? '#C2A478';

  const trackLabel =
    state.mode === 'reconstruction'
      ? lang === 'zh'
        ? `重构实验混音：${state.reconConfig.instrumentalSongId.toUpperCase()} 伴奏 + ${state.reconConfig.vocalSongId.toUpperCase()} 人声`
        : `Reconstruction Mix: ${state.reconConfig.instrumentalSongId.toUpperCase()} Inst + ${state.reconConfig.vocalSongId.toUpperCase()} Vox`
      : state.activeLayer === 'melody'
        ? lang === 'zh'
          ? '共同主旋律参考轨 (C Major)'
          : 'Shared Melody Reference (C Major)'
        : `${currentSong?.titleOriginal} · ${t.player.layerLabels[state.activeLayer]}`;

  const progress = state.duration > 0 ? state.currentTime / state.duration : 0;
  const loopNorm: [number, number] | null =
    state.loopEnabled && state.loopRange && state.duration > 0
      ? [state.loopRange[0] / state.duration, state.loopRange[1] / state.duration]
      : null;

  return (
    <footer className="fixed bottom-0 inset-x-0 z-50 bg-[#101214]/95 backdrop-blur-md hairline-t">
      <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-8 py-2.5">
        {state.error && (
          <div className="mb-2 px-3 py-1 bg-[#C8844B]/15 border border-[#C8844B]/50 text-[#F0EFEB] text-xs flex items-center gap-2">
            <AlertCircle className="w-3.5 h-3.5 text-[#C8844B]" />
            <span>{state.error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
          {/* Left: Transport + Active Identity */}
          <div className="lg:col-span-4 flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => void engine.togglePlayPause()}
              disabled={state.isLoading}
              aria-label={state.isPlaying ? t.player.pause : t.player.play}
              className="w-9 h-9 shrink-0 flex items-center justify-center border border-[#C2A478] bg-[#191C20] hover:bg-[#C2A478]/20 text-[#F0EFEB] rounded-[2px] transition-colors"
            >
              {state.isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span
                  className="w-2 h-2 shrink-0 rounded-full"
                  style={{ backgroundColor: activeColor }}
                />
                <span className="text-xs sm:text-sm font-medium text-[#F0EFEB] truncate">
                  {trackLabel}
                </span>
              </div>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="font-mono-tabular text-[10px] text-[#969DA5]">
                  {state.mode.toUpperCase()} · {state.alignedMode ? 'C MAJ / 74 BPM' : currentSong?.audio.key}
                </span>
                <ProvenanceBadge status={state.sourceType} />
              </div>
            </div>

            {/* Quick A/B/C Version Switch */}
            <div className="hidden sm:flex items-center border border-[#30353B] rounded-[2px] overflow-hidden shrink-0">
              {(['jp', 'pc', 'am'] as SongId[]).map((sid, idx) => {
                const s = songsData.songs.find((item) => item.id === sid)!;
                const active = state.activeSongId === sid && state.mode !== 'reconstruction';
                return (
                  <button
                    key={sid}
                    type="button"
                    title={`${s.titleOriginal} (Key ${idx + 1})`}
                    onClick={() => {
                      if (state.mode === 'daw') {
                        void engine.playDaw(sid, state.currentTime);
                      } else {
                        void engine.playSingle(sid, state.activeLayer === 'melody' ? 'full' : state.activeLayer, state.currentTime);
                      }
                    }}
                    className={`px-2 py-1 text-[11px] font-mono-tabular transition-colors ${
                      active ? 'bg-[#242930] text-[#F0EFEB]' : 'text-[#969DA5] hover:text-[#F0EFEB]'
                    }`}
                    style={active ? { borderBottom: `2px solid ${s.color}` } : undefined}
                  >
                    {s.code}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Center: Real Waveform Scrub + Timecode */}
          <div className="lg:col-span-5 flex items-center gap-3">
            <span className="font-mono-tabular text-[11px] text-[#969DA5] w-10 text-right shrink-0">
              {formatTime(state.currentTime)}
            </span>
            <div className="flex-1 bg-[#191C20] hairline-border px-2 py-0.5">
              <WaveformCanvas
                peaks={state.waveformPeaks}
                progress={progress}
                color={activeColor}
                height={34}
                loopRangeNorm={loopNorm}
                markersNorm={[0.25, 0.5, 0.75]}
                onSeekRatio={(r) => engine.seek(r * state.duration)}
              />
            </div>
            <span className="font-mono-tabular text-[11px] text-[#676E77] w-10 shrink-0">
              {formatTime(state.duration)}
            </span>
          </div>

          {/* Right: Loop, Aligned Toggle, VU Meter, Volume */}
          <div className="lg:col-span-3 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => engine.toggleLoop()}
              title="Toggle Loop (L)"
              className={`flex items-center gap-1 px-2 py-1 text-[11px] font-mono-tabular border rounded-[2px] ${
                state.loopEnabled
                  ? 'border-[#C2A478] text-[#C2A478] bg-[#C2A478]/10'
                  : 'border-[#30353B] text-[#969DA5] hover:text-[#F0EFEB]'
              }`}
            >
              <Repeat className="w-3 h-3" />
              <span className="hidden xl:inline">{t.player.loop}</span>
            </button>

            <button
              type="button"
              onClick={() => engine.setAlignedMode(!state.alignedMode)}
              className={`px-2 py-1 text-[11px] font-mono-tabular border rounded-[2px] ${
                state.alignedMode
                  ? 'border-[#56927A] text-[#8FC5AF] bg-[#56927A]/10'
                  : 'border-[#30353B] text-[#969DA5] hover:text-[#F0EFEB]'
              }`}
            >
              {state.alignedMode ? t.player.aligned : t.player.original}
            </button>

            <div className="hidden md:flex items-center px-1.5 py-1 bg-[#191C20] hairline-border">
              <VUMeter bars={10} height={16} />
            </div>

            <div className="flex items-center gap-1.5 w-24">
              <Volume2 className="w-3.5 h-3.5 text-[#969DA5] shrink-0" />
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={state.masterVolume}
                onChange={(e) => engine.setMasterVolume(parseFloat(e.target.value))}
                aria-label="Master Volume"
                className="studio-fader w-full"
              />
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
};
