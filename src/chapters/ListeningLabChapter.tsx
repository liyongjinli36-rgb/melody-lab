import React from 'react';
import { Play, Pause, Volume2, Repeat, Sliders } from 'lucide-react';
import songsData from '@data/songs/songs.json';
import phrasesData from '@data/alignment/phrases.json';
import { useAudio } from '@/audio/AudioContext';
import { useI18n } from '@/i18n/I18nContext';
import { AudioLayer, SongId, StemName } from '@/types/music';
import { SectionHeader } from '@/components/common/SectionHeader';
import { WaveformCanvas } from '@/components/viz/WaveformCanvas';
import { ProvenanceBadge } from '@/components/common/ProvenanceBadge';

const MATRIX_LAYERS: { id: AudioLayer; labelEn: string; labelZh: string; descEn: string; descZh: string }[] = [
  {
    id: 'full',
    labelEn: 'Full Recording',
    labelZh: '完整录音',
    descEn: 'Complete master mix',
    descZh: '完整人声与伴奏混音',
  },
  {
    id: 'vocals',
    labelEn: 'Isolated Vocals',
    labelZh: '纯人声轨',
    descEn: 'Lead vocal timbre & phrasing',
    descZh: '剥离伴奏后的人声与咬字',
  },
  {
    id: 'instrumental',
    labelEn: 'Instrumental',
    labelZh: '纯伴奏轨',
    descEn: 'Arrangement without voice',
    descZh: '纯粹编曲、和声与配器织体',
  },
  {
    id: 'melody',
    labelEn: 'Melody Only',
    labelZh: '共同主旋律',
    descEn: 'Unified benchmark contour',
    descZh: '归一化共同旋律参考基准',
  },
];

const DAW_STEMS: { id: StemName; labelEn: string; labelZh: string; color: string }[] = [
  { id: 'vocals', labelEn: 'Vocals (Lead)', labelZh: '主唱人声轨', color: '#F0EFEB' },
  { id: 'drums', labelEn: 'Drums & Percussion', labelZh: '鼓组与打击乐', color: '#6189A8' },
  { id: 'bass', labelEn: 'Bass', labelZh: '贝斯低音轨', color: '#56927A' },
  { id: 'other', labelEn: 'Other Instruments', labelZh: '弦乐 / 铜管 / 吉他', color: '#C8844B' },
  { id: 'melody_ref', labelEn: 'Melody Reference (Shared)', labelZh: '共同旋律参考轨', color: '#C2A478' },
];

export const ListeningLabChapter: React.FC = () => {
  const { engine, state } = useAudio();
  const { lang } = useI18n();

  const activeSong =
    songsData.songs.find((s) => s.id === state.activeSongId) ?? songsData.songs[0];

  const progress = state.duration > 0 ? state.currentTime / state.duration : 0;

  return (
    <section className="space-y-12">
      <SectionHeader
        chapterNum="03"
        kicker="LISTENING LAB"
        title={lang === 'zh' ? '一条旋律，三重听觉身份' : 'One Melody, Three Identities'}
        subtitle={
          lang === 'zh'
            ? '在三版本对照播放器、二维分层矩阵与五轨音频工作站之间自由切换，精准定位同一乐句的跨文化演绎差异。'
            : 'Switch between the three-version comparative player, the 2D stem matrix, and the 5-track DAW with synchronized phrase anchors.'
        }
        status={state.sourceType}
      />

      {/* 3.1 Three-Version Comparative Player */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-mono-tabular text-xs uppercase tracking-[0.14em] text-[#C2A478]">
            3.1 · {lang === 'zh' ? '三版本对照播放器' : 'Three-Version Comparative Player'}
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => engine.setAlignedMode(false)}
              className={`px-3 py-1 text-xs font-mono-tabular border ${
                !state.alignedMode
                  ? 'border-[#C2A478] bg-[#C2A478]/15 text-[#F0EFEB]'
                  : 'border-[#30353B] text-[#969DA5]'
              }`}
            >
              {lang === 'zh' ? '原始录音速率/调性' : 'Original Key & Tempo'}
            </button>
            <button
              type="button"
              onClick={() => engine.setAlignedMode(true)}
              className={`px-3 py-1 text-xs font-mono-tabular border ${
                state.alignedMode
                  ? 'border-[#56927A] bg-[#56927A]/15 text-[#8FC5AF]'
                  : 'border-[#30353B] text-[#969DA5]'
              }`}
            >
              {lang === 'zh' ? '对齐比较模式 (C Maj · 74 BPM)' : 'Aligned Mode (C Maj · 74 BPM)'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {songsData.songs.map((song) => {
            const isSelected = state.activeSongId === song.id && state.mode !== 'reconstruction';
            const isPlayingThis = isSelected && state.isPlaying;
            return (
              <div
                key={song.id}
                className={`bg-[#191C20] hairline-border p-4 flex gap-4 items-center transition-colors ${
                  isSelected ? 'bg-[#20242A]' : ''
                }`}
                style={{
                  borderLeftWidth: '3px',
                  borderLeftColor: isSelected ? song.color : '#30353B',
                }}
              >
                <img
                  src={song.artwork}
                  alt={song.titleOriginal}
                  className="w-20 h-20 shrink-0 bg-[#101214] hairline-border"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="font-mono-tabular text-[10px] uppercase"
                      style={{ color: song.color }}
                    >
                      VERSION {song.code} · {song.releaseDate.slice(0, 4)}
                    </span>
                    <span className="font-mono-tabular text-[10px] text-[#676E77]">
                      {song.audio.bpm} BPM · {song.audio.key}
                    </span>
                  </div>
                  <div className="font-editorial text-2xl text-[#F0EFEB] truncate">
                    {song.titleOriginal}
                  </div>
                  <div className="text-xs text-[#969DA5] truncate">{song.artistOriginal}</div>

                  <div className="pt-2 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (isPlayingThis) {
                          engine.pause();
                        } else {
                          void engine.playSingle(
                            song.id as SongId,
                            state.activeLayer === 'melody' ? 'full' : state.activeLayer,
                            state.currentTime
                          );
                        }
                      }}
                      className="px-3 py-1 bg-[#101214] border border-[#30353B] hover:border-[#C2A478] text-xs font-mono-tabular text-[#F0EFEB] flex items-center gap-1.5"
                    >
                      {isPlayingThis ? (
                        <>
                          <Pause className="w-3 h-3" style={{ color: song.color }} />
                          <span>{lang === 'zh' ? '暂停' : 'Pause'}</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3 h-3" style={{ color: song.color }} />
                          <span>{lang === 'zh' ? '切换播放' : 'Play / Switch'}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Synchronized Phrase Jump Bar */}
        <div className="bg-[#191C20] hairline-border p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono-tabular text-[11px] uppercase tracking-wider text-[#969DA5]">
              {lang === 'zh'
                ? '对应乐句同步定位（点击直接跳转并可开启循环）'
                : 'SYNCHRONIZED PHRASE ANCHORS (CLICK TO SEEK / LOOP)'}
            </span>
            <button
              type="button"
              onClick={() => engine.toggleLoop(null)}
              className={`px-2 py-0.5 text-[10px] font-mono-tabular border ${
                state.loopRange
                  ? 'border-[#C2A478] text-[#C2A478]'
                  : 'border-[#30353B] text-[#676E77]'
              }`}
            >
              <Repeat className="w-3 h-3 inline mr-1" />
              {state.loopRange
                ? `${lang === 'zh' ? '清除区间循环' : 'Clear Phrase Loop'} (${state.loopRange[0]}–${state.loopRange[1]}s)`
                : lang === 'zh'
                  ? '全曲播放'
                  : 'Full Chorus'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {phrasesData.phrases.map((ph) => {
              const sid = (state.activeSongId === 'shared' ? 'jp' : state.activeSongId) as SongId;
              const [startSec, endSec] = state.alignedMode
                ? [ph.alignedStartSec, ph.alignedEndSec]
                : ph.originalAnchorsSec[sid];
              const isInPhrase =
                state.currentTime >= startSec && state.currentTime < endSec;

              return (
                <div
                  key={ph.id}
                  className={`p-3 border transition-colors ${
                    isInPhrase
                      ? 'border-[#C2A478] bg-[#20242A]'
                      : 'border-[#30353B] bg-[#101214]'
                  }`}
                >
                  <div className="flex items-center justify-between font-mono-tabular text-[10px] text-[#969DA5]">
                    <span>{lang === 'zh' ? ph.labelZh : ph.labelEn}</span>
                    <span>
                      {startSec.toFixed(1)}s–{endSec.toFixed(1)}s
                    </span>
                  </div>
                  <div className="mt-1.5 text-xs text-[#F0EFEB] truncate">
                    {ph.lyricCue[sid]}
                  </div>
                  <div className="mt-2.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (state.mode === 'daw') {
                          void engine.playDaw(sid, startSec);
                        } else {
                          void engine.playSingle(
                            state.activeSongId,
                            state.activeLayer,
                            startSec
                          );
                        }
                      }}
                      className="px-2 py-1 text-[10px] font-mono-tabular border border-[#30353B] hover:border-[#C2A478] text-[#F0EFEB]"
                    >
                      {lang === 'zh' ? '跳至乐句' : 'Jump'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        engine.toggleLoop([startSec, endSec]);
                        if (!state.isPlaying) {
                          void engine.playSingle(
                            state.activeSongId,
                            state.activeLayer,
                            startSec,
                            { loopRange: [startSec, endSec] }
                          );
                        } else {
                          engine.seek(startSec);
                        }
                      }}
                      className="px-2 py-1 text-[10px] font-mono-tabular border border-[#30353B] hover:border-[#C2A478] text-[#C2A478]"
                    >
                      {lang === 'zh' ? '循环此句' : 'Loop Phrase'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 3.2 Two-Dimensional Music Comparison Matrix */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-mono-tabular text-xs uppercase tracking-[0.14em] text-[#C2A478]">
            3.2 · {lang === 'zh' ? '音乐分层对照矩阵 (版本 × 声学层次)' : '2D Music Comparison Matrix (Version × Layer)'}
          </h3>
          <span className="text-xs text-[#969DA5]">
            {lang === 'zh'
              ? '点击任意单元格即时切换至对应音频分轨与波形'
              : 'Click any cell to audition that layer in the global player'}
          </span>
        </div>

        <div className="overflow-x-auto bg-[#191C20] hairline-border">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="hairline-b font-mono-tabular text-[11px] text-[#969DA5]">
                <th className="p-4 w-56">{lang === 'zh' ? '音乐组成层次' : 'Audio Layer'}</th>
                {songsData.songs.map((song) => (
                  <th key={song.id} className="p-4 border-l border-[#30353B]">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: song.color }}
                      />
                      <span className="text-[#F0EFEB]">{song.titleOriginal}</span>
                    </div>
                    <div className="text-[10px] text-[#676E77] mt-0.5">
                      {song.artistOriginal}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MATRIX_LAYERS.map((layer) => {
                if (layer.id === 'melody') {
                  const activeShared =
                    state.mode === 'single' && state.activeLayer === 'melody';
                  return (
                    <tr key={layer.id} className="hairline-b">
                      <td className="p-4">
                        <div className="text-sm font-medium text-[#F0EFEB]">
                          {lang === 'zh' ? layer.labelZh : layer.labelEn}
                        </div>
                        <div className="text-[11px] text-[#969DA5]">
                          {lang === 'zh' ? layer.descZh : layer.descEn}
                        </div>
                      </td>
                      <td colSpan={3} className="p-3 border-l border-[#30353B]">
                        <button
                          type="button"
                          onClick={() =>
                            void engine.playSingle('shared', 'melody', 0, {
                              alignedMode: true,
                            })
                          }
                          className={`w-full py-3 px-4 border flex items-center justify-between font-mono-tabular text-xs transition-colors ${
                            activeShared
                              ? 'border-[#C2A478] bg-[#C2A478]/15 text-[#F0EFEB]'
                              : 'border-[#30353B] bg-[#101214] text-[#969DA5] hover:border-[#C2A478] hover:text-[#F0EFEB]'
                          }`}
                        >
                          <span>
                            {lang === 'zh'
                              ? '统一共同主旋律基准音轨（无需人为拆分三版）'
                              : 'Unified Shared Melody Reference (Single Benchmark Audio Across All Three Songs)'}
                          </span>
                          <span className="text-[#C2A478] flex items-center gap-1.5">
                            <Play className="w-3.5 h-3.5" />
                            {activeShared && state.isPlaying ? 'ACTIVE' : 'AUDITION'}
                          </span>
                        </button>
                      </td>
                    </tr>
                  );
                }

                return (
                  <tr key={layer.id} className="hairline-b">
                    <td className="p-4">
                      <div className="text-sm font-medium text-[#F0EFEB]">
                        {lang === 'zh' ? layer.labelZh : layer.labelEn}
                      </div>
                      <div className="text-[11px] text-[#969DA5]">
                        {lang === 'zh' ? layer.descZh : layer.descEn}
                      </div>
                    </td>
                    {songsData.songs.map((song) => {
                      const active =
                        state.mode === 'single' &&
                        state.activeSongId === song.id &&
                        state.activeLayer === layer.id;
                      return (
                        <td key={song.id} className="p-3 border-l border-[#30353B]">
                          <button
                            type="button"
                            onClick={() =>
                              void engine.playSingle(
                                song.id as SongId,
                                layer.id,
                                state.currentTime
                              )
                            }
                            className={`w-full py-2.5 px-3 border flex items-center justify-between font-mono-tabular text-xs transition-colors ${
                              active
                                ? 'bg-[#20242A] text-[#F0EFEB]'
                                : 'border-[#30353B] bg-[#101214] text-[#969DA5] hover:text-[#F0EFEB]'
                            }`}
                            style={
                              active
                                ? { borderColor: song.color }
                                : undefined
                            }
                          >
                            <span>
                              {song.code} · {lang === 'zh' ? layer.labelZh : layer.labelEn}
                            </span>
                            <Play
                              className="w-3.5 h-3.5"
                              style={{ color: active ? song.color : '#676E77' }}
                            />
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3.3 Multi-Track Audio Workstation (DAW) */}
      <div className="bg-[#191C20] hairline-border p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 hairline-b">
          <div>
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#C2A478]" />
              <h3 className="font-mono-tabular text-xs uppercase tracking-[0.14em] text-[#C2A478]">
                3.3 · {lang === 'zh' ? '五轨交互式音频工作站 (DAW)' : '5-Track Multi-Stem Workstation'}
              </h3>
              <ProvenanceBadge status={state.sourceType} />
            </div>
            <p className="text-xs text-[#969DA5] mt-1">
              {lang === 'zh'
                ? '独立静音 (M)、独奏 (S) 与电平推子，同步观测真实计算音频波形与乐句时间轴。'
                : 'Independent Mute (M), Solo (S), and gain faders synced with real PCM waveform telemetry.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {songsData.songs.map((song) => {
              const isDawActive = state.mode === 'daw' && state.activeSongId === song.id;
              return (
                <button
                  key={song.id}
                  type="button"
                  onClick={() => void engine.playDaw(song.id as SongId, state.currentTime)}
                  className={`px-3 py-1.5 text-xs font-mono-tabular border flex items-center gap-1.5 ${
                    isDawActive
                      ? 'bg-[#242930] text-[#F0EFEB]'
                      : 'border-[#30353B] bg-[#101214] text-[#969DA5] hover:text-[#F0EFEB]'
                  }`}
                  style={isDawActive ? { borderColor: song.color } : undefined}
                >
                  <Play className="w-3 h-3" style={{ color: song.color }} />
                  <span>{song.titleOriginal}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Synchronized Master Waveform */}
        <div className="bg-[#101214] hairline-border p-3">
          <div className="flex justify-between font-mono-tabular text-[10px] text-[#676E77] mb-1">
            <span>
              ACTIVE STEM BUS · {activeSong.titleOriginal} ({state.mode === 'daw' ? '5-TRACK MIX' : 'SINGLE BUS'})
            </span>
            <span>COMPUTED REAL-SAMPLE PCM WAVEFORM</span>
          </div>
          <WaveformCanvas
            peaks={state.waveformPeaks}
            progress={progress}
            color={activeSong.color}
            height={72}
            markersNorm={[0.25, 0.5, 0.75]}
            onSeekRatio={(r) => engine.seek(r * state.duration)}
          />
        </div>

        {/* Five Stem Lanes */}
        <div className="space-y-2">
          {DAW_STEMS.map((stem) => {
            const cfg = state.dawTracks[stem.id];
            return (
              <div
                key={stem.id}
                className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center bg-[#101214] hairline-border px-4 py-2.5"
              >
                <div className="md:col-span-4 flex items-center gap-2.5">
                  <span
                    className="w-1.5 h-6"
                    style={{ backgroundColor: stem.color }}
                  />
                  <div>
                    <div className="text-xs font-medium text-[#F0EFEB]">
                      {lang === 'zh' ? stem.labelZh : stem.labelEn}
                    </div>
                    <div className="font-mono-tabular text-[10px] text-[#676E77]">
                      GAIN {Math.round(cfg.gain * 100)}%
                    </div>
                  </div>
                </div>

                <div className="md:col-span-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      engine.updateDawTrack(stem.id, { muted: !cfg.muted })
                    }
                    className={`w-8 h-7 font-mono-tabular text-xs border ${
                      cfg.muted
                        ? 'border-[#C8844B] bg-[#C8844B]/20 text-[#C8844B]'
                        : 'border-[#30353B] text-[#969DA5] hover:text-[#F0EFEB]'
                    }`}
                  >
                    M
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      engine.updateDawTrack(stem.id, { solo: !cfg.solo })
                    }
                    className={`w-8 h-7 font-mono-tabular text-xs border ${
                      cfg.solo
                        ? 'border-[#C2A478] bg-[#C2A478]/20 text-[#C2A478]'
                        : 'border-[#30353B] text-[#969DA5] hover:text-[#F0EFEB]'
                    }`}
                  >
                    S
                  </button>
                </div>

                <div className="md:col-span-5 flex items-center gap-3">
                  <Volume2 className="w-3.5 h-3.5 text-[#676E77] shrink-0" />
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={cfg.gain}
                    onChange={(e) =>
                      engine.updateDawTrack(stem.id, {
                        gain: parseFloat(e.target.value),
                      })
                    }
                    className="studio-fader w-full"
                    aria-label={`${stem.labelEn} volume`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
