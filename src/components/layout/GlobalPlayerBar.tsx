import React from 'react';
import { Play, Pause, Repeat, Volume2, AlertCircle } from 'lucide-react';
import songsData from '@data/songs/songs.json';
import { useAudio } from '@/audio/AudioContext';
import { useI18n } from '@/i18n/I18nContext';
import { WaveformCanvas } from '@/components/viz/WaveformCanvas';
import { VUMeter } from '@/components/common/VUMeter';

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

  const isUrlMode = state.mode === 'url' || state.mode === 'url_stems';

  const activeColor = isUrlMode
    ? state.customColor ?? '#5D93C4'
    : state.mode === 'reconstruction'
      ? '#C8A977'
      : state.activeLayer === 'melody'
        ? '#C8A977'
        : currentSong?.color ?? '#C8A977';

  const trackLabel = isUrlMode
    ? state.customLabel ?? (lang === 'zh' ? '上传音轨' : 'Uploaded Audio')
    : state.mode === 'reconstruction'
      ? lang === 'zh'
        ? `案例重构混音：${state.reconConfig.instrumentalSongId.toUpperCase()} 伴奏 + ${state.reconConfig.vocalSongId.toUpperCase()} 人声`
        : `Case Study Mix: ${state.reconConfig.instrumentalSongId.toUpperCase()} Inst + ${state.reconConfig.vocalSongId.toUpperCase()} Vox`
      : state.activeLayer === 'melody'
        ? lang === 'zh'
          ? '案例共同主旋律参考'
          : 'Shared Melody Reference'
        : `${currentSong?.titleOriginal} · ${t.player.layerLabels[state.activeLayer]}`;

  const progress = state.duration > 0 ? state.currentTime / state.duration : 0;
  const loopNorm: [number, number] | null =
    state.loopEnabled && state.loopRange && state.duration > 0
      ? [state.loopRange[0] / state.duration, state.loopRange[1] / state.duration]
      : null;

  return (
    <footer className="fixed bottom-0 inset-x-0 z-50 bg-[#0E1013]/95 backdrop-blur-md hairline-t">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-2.5">
        {state.error && (
          <div className="mb-2 px-3 py-1.5 rounded-md bg-[#D4894A]/15 text-[#F2F1EE] text-xs flex items-center gap-2">
            <AlertCircle className="w-3.5 h-3.5 text-[#D4894A]" />
            <span>{state.error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
          {/* Left: Transport & Track */}
          <div className="lg:col-span-4 flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => void engine.togglePlayPause()}
              disabled={state.isLoading}
              aria-label={state.isPlaying ? t.player.pause : t.player.play}
              className="w-9 h-9 shrink-0 rounded-full flex items-center justify-center bg-[#F2F1EE] text-[#0E1013] hover:bg-white transition-colors"
            >
              {state.isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 shrink-0 rounded-full" style={{ backgroundColor: activeColor }} />
                <span className="text-xs sm:text-sm font-medium text-[#F2F1EE] truncate">
                  {trackLabel}
                </span>
              </div>
              <div className="text-[11px] text-[#9CA3AF] mt-0.5 truncate">
                {isUrlMode
                  ? state.mode === 'url_stems'
                    ? lang === 'zh'
                      ? 'Demucs 分轨混音播放中'
                      : 'Demucs Multi-Stem Playback'
                    : lang === 'zh'
                      ? '本地实录音频流'
                      : 'Local Uploaded Audio'
                  : state.sourceType === 'synthesized_reference'
                    ? lang === 'zh'
                      ? '内置案例 · 合成参考音频'
                      : 'Case Study · Synth Reference'
                    : 'Case Study · Local Master'}
              </div>
            </div>
          </div>

          {/* Center: Waveform Scrubber */}
          <div className="lg:col-span-5 flex items-center gap-3">
            <span className="font-mono-tabular text-[11px] text-[#9CA3AF] w-10 text-right shrink-0">
              {formatTime(state.currentTime)}
            </span>
            <div className="flex-1 bg-[#15181D] rounded-md px-2 py-0.5">
              <WaveformCanvas
                peaks={state.waveformPeaks}
                progress={progress}
                color={activeColor}
                height={32}
                loopRangeNorm={loopNorm}
                onSeekRatio={(r) => engine.seek(r * state.duration)}
              />
            </div>
            <span className="font-mono-tabular text-[11px] text-[#6B7280] w-10 shrink-0">
              {formatTime(state.duration)}
            </span>
          </div>

          {/* Right: Loop, VU, Volume */}
          <div className="lg:col-span-3 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => engine.toggleLoop()}
              title="Toggle Loop (L)"
              className={`flex items-center gap-1 px-2.5 py-1 text-[11px] rounded-md transition-colors ${
                state.loopEnabled
                  ? 'bg-[#C8A977]/15 text-[#C8A977]'
                  : 'text-[#9CA3AF] hover:text-[#F2F1EE]'
              }`}
            >
              <Repeat className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">{t.player.loop}</span>
            </button>

            <div className="hidden md:flex items-center px-1.5 py-1 rounded bg-[#15181D]">
              <VUMeter bars={10} height={15} />
            </div>

            <div className="flex items-center gap-1.5 w-24">
              <Volume2 className="w-3.5 h-3.5 text-[#9CA3AF] shrink-0" />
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
