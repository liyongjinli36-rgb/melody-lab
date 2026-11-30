import React from 'react';
import { Play, Pause, AlertCircle, Sparkles, ArrowLeftRight, Repeat } from 'lucide-react';
import songsData from '@data/songs/songs.json';
import { useAudio } from '@/audio/AudioContext';
import { useI18n } from '@/i18n/I18nContext';
import { SongId } from '@/types/music';
import { SectionHeader } from '@/components/common/SectionHeader';
import { WaveformCanvas } from '@/components/viz/WaveformCanvas';
import { ProvenanceBadge } from '@/components/common/ProvenanceBadge';

export const ReconstructionChapter: React.FC = () => {
  const { engine, state } = useAudio();
  const { lang } = useI18n();
  const recon = state.reconConfig;

  const isReconActive = state.mode === 'reconstruction';
  const isPlayingRecon = isReconActive && state.isPlaying;

  const vocalSong = songsData.songs.find((s) => s.id === recon.vocalSongId)!;
  const instSong = songsData.songs.find((s) => s.id === recon.instrumentalSongId)!;

  const semitoneDiff = vocalSong.audio.keySemitonesFromC - instSong.audio.keySemitonesFromC;
  const tempoRatio = (vocalSong.audio.bpm / instSong.audio.bpm).toFixed(3);
  const isCrossCulturalMix = vocalSong.id !== instSong.id;

  const progress = state.duration > 0 ? state.currentTime / state.duration : 0;

  return (
    <section className="space-y-10">
      <SectionHeader
        chapterNum="05"
        kicker="RECONSTRUCTION LAB"
        title={lang === 'zh' ? '跨版本音乐重构实验室' : 'Rebuild the Music'}
        subtitle={
          lang === 'zh'
            ? '把不同文化版本的人声与伴奏重新嫁接：当陈慧娴的粤语歌声遇上近藤真彦的日本原曲伴奏，这段音乐究竟属于哪种文化？'
            : 'Recombine isolated vocal stems and instrumentals across Tokyo and Hong Kong productions to test where cultural identity resides.'
        }
        status={state.sourceType}
      />

      {/* Experimental Disclaimer Banner */}
      <div className="p-4 bg-[#191C20] hairline-border border-l-2 border-l-[#C8844B] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 text-xs text-[#969DA5]">
          <AlertCircle className="w-4 h-4 text-[#C8844B] shrink-0 mt-0.5" />
          <div>
            <strong className="text-[#F0EFEB] uppercase font-mono-tabular text-[11px] mr-2">
              {lang === 'zh' ? '实验性重构混音声明：' : 'EXPERIMENTAL RECONSTRUCTION NOTICE:'}
            </strong>
            {lang === 'zh'
              ? '所有跨版本混音均属声学实验产物，绝非正式发行唱片；系统优先移调及拉伸伴奏以最大程度保护人声自然音色。'
              : 'Cross-version combinations are experimental research mixes—not official releases. The alignment pipeline shifts the instrumental rather than warping vocal formants.'}
          </div>
        </div>
        <ProvenanceBadge status="synthesized_reference" />
      </div>

      {/* Core Demo Highlight Preset */}
      <div className="bg-[#191C20] hairline-border p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 font-mono-tabular text-[11px] text-[#C2A478]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{lang === 'zh' ? '核心研究实验预设' : 'CORE RESEARCH DEMONSTRATION PRESET'}</span>
          </div>
          <h3 className="font-editorial text-2xl text-[#F0EFEB]">
            {lang === 'zh'
              ? '日本原曲伴奏（近藤真彦版） + 陈慧娴粤语人声'
              : 'Japanese Original Instrumental (Kondo) + Cantonese Lead Vocal (Priscilla Chan)'}
          </h3>
          <p className="text-xs text-[#969DA5]">
            {lang === 'zh'
              ? '对齐至共享副歌时间轴（C 大调 / 74 BPM），直接听辨“日式配器＋粤语人声”的听觉身份张力。'
              : 'Locked to the shared 16s chorus grid (C Major / 74 BPM) to isolate the tension between Japanese arrangement and Cantonese vocal delivery.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            engine.updateReconConfig({
              instrumentalSongId: 'jp',
              vocalSongId: 'pc',
              abCompareOriginal: false,
              vocalMuted: false,
              instrumentalMuted: false,
            });
            void engine.playReconstruction(0);
          }}
          className="px-5 py-3 bg-[#C2A478] hover:bg-[#d3b68b] text-[#101214] font-mono-tabular text-xs font-medium flex items-center gap-2 shrink-0 transition-colors"
        >
          <Play className="w-4 h-4" />
          <span>{lang === 'zh' ? '一键加载并试听核心实验' : 'Load & Audition Core JP+PC Mix'}</span>
        </button>
      </div>

      {/* DAW Cross-Version Mixer Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-3">
          {/* Track A: Vocals */}
          <div className="bg-[#191C20] hairline-border p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono-tabular text-xs text-[#F0EFEB]">
                TRACK A · {lang === 'zh' ? '人声来源 (Vocals)' : 'Lead Vocal Source'}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => engine.updateReconConfig({ vocalMuted: !recon.vocalMuted })}
                  className={`px-2.5 py-1 text-[11px] font-mono-tabular border ${
                    recon.vocalMuted
                      ? 'border-[#C8844B] bg-[#C8844B]/20 text-[#C8844B]'
                      : 'border-[#30353B] text-[#969DA5]'
                  }`}
                >
                  {recon.vocalMuted ? 'MUTED' : 'MUTE'}
                </button>
                <span className="font-mono-tabular text-[11px] text-[#969DA5] w-10 text-right">
                  {Math.round(recon.vocalGain * 100)}%
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {songsData.songs.map((s) => {
                const selected = recon.vocalSongId === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => engine.updateReconConfig({ vocalSongId: s.id as SongId })}
                    className={`p-2.5 text-left border transition-colors ${
                      selected
                        ? 'bg-[#20242A] text-[#F0EFEB]'
                        : 'border-[#30353B] bg-[#101214] text-[#969DA5]'
                    }`}
                    style={selected ? { borderColor: s.color } : undefined}
                  >
                    <div className="font-mono-tabular text-[10px]" style={{ color: s.color }}>
                      {s.code} · {s.id === 'jp' ? 'JAPANESE' : 'CANTONESE'}
                    </div>
                    <div className="text-xs font-medium mt-0.5">{s.artistOriginal}</div>
                    <div className="text-[11px] text-[#676E77]">{s.titleOriginal}</div>
                  </button>
                );
              })}
            </div>

            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={recon.vocalGain}
              onChange={(e) =>
                engine.updateReconConfig({ vocalGain: parseFloat(e.target.value) })
              }
              className="studio-fader w-full"
              aria-label="Track A Vocal Gain"
            />
          </div>

          {/* Track B: Instrumental */}
          <div className="bg-[#191C20] hairline-border p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono-tabular text-xs text-[#F0EFEB]">
                TRACK B · {lang === 'zh' ? '伴奏来源 (Instrumental)' : 'Instrumental Backing Source'}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    engine.updateReconConfig({
                      instrumentalMuted: !recon.instrumentalMuted,
                    })
                  }
                  className={`px-2.5 py-1 text-[11px] font-mono-tabular border ${
                    recon.instrumentalMuted
                      ? 'border-[#C8844B] bg-[#C8844B]/20 text-[#C8844B]'
                      : 'border-[#30353B] text-[#969DA5]'
                  }`}
                >
                  {recon.instrumentalMuted ? 'MUTED' : 'MUTE'}
                </button>
                <span className="font-mono-tabular text-[11px] text-[#969DA5] w-10 text-right">
                  {Math.round(recon.instrumentalGain * 100)}%
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {songsData.songs.map((s) => {
                const selected = recon.instrumentalSongId === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() =>
                      engine.updateReconConfig({ instrumentalSongId: s.id as SongId })
                    }
                    className={`p-2.5 text-left border transition-colors ${
                      selected
                        ? 'bg-[#20242A] text-[#F0EFEB]'
                        : 'border-[#30353B] bg-[#101214] text-[#969DA5]'
                    }`}
                    style={selected ? { borderColor: s.color } : undefined}
                  >
                    <div className="font-mono-tabular text-[10px]" style={{ color: s.color }}>
                      {s.code} · {s.audio.key} · {s.audio.bpm} BPM
                    </div>
                    <div className="text-xs font-medium mt-0.5">{s.titleOriginal}</div>
                    <div className="text-[11px] text-[#676E77]">{s.arranger}</div>
                  </button>
                );
              })}
            </div>

            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={recon.instrumentalGain}
              onChange={(e) =>
                engine.updateReconConfig({
                  instrumentalGain: parseFloat(e.target.value),
                })
              }
              className="studio-fader w-full"
              aria-label="Track B Instrumental Gain"
            />
          </div>

          {/* Track C: Melody Reference */}
          <div className="bg-[#191C20] hairline-border p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="font-mono-tabular text-xs text-[#C2A478]">
                TRACK C · {lang === 'zh' ? '统一旋律参考轨 (Melody Reference)' : 'Unified Melody Reference'}
              </div>
              <button
                type="button"
                onClick={() =>
                  engine.updateReconConfig({ melodyMuted: !recon.melodyMuted })
                }
                className={`px-2.5 py-1 text-[11px] font-mono-tabular border ${
                  !recon.melodyMuted
                    ? 'border-[#C2A478] bg-[#C2A478]/20 text-[#C2A478]'
                    : 'border-[#30353B] text-[#676E77]'
                }`}
              >
                {recon.melodyMuted ? 'MUTED (ENABLE GUIDE)' : 'ACTIVE GUIDE'}
              </button>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={recon.melodyGain}
              onChange={(e) =>
                engine.updateReconConfig({ melodyGain: parseFloat(e.target.value) })
              }
              className="studio-fader w-full"
              aria-label="Track C Melody Reference Gain"
            />
          </div>
        </div>

        {/* Right: Transport, A/B Compare & Technical Telemetry */}
        <div className="lg:col-span-4 bg-[#191C20] hairline-border p-5 space-y-5">
          <div className="flex items-center justify-between pb-3 hairline-b">
            <span className="font-mono-tabular text-[11px] uppercase tracking-wider text-[#C2A478]">
              {lang === 'zh' ? '混音总线与对齐状态' : 'RECONSTRUCTION BUS'}
            </span>
            <span className="font-mono-tabular text-[10px] text-[#56927A]">
              {isCrossCulturalMix ? 'HYBRID MIX' : 'NATIVE MATCH'}
            </span>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                if (isPlayingRecon) {
                  engine.pause();
                } else {
                  void engine.playReconstruction(state.currentTime);
                }
              }}
              className="flex-1 py-2.5 bg-[#C2A478] text-[#101214] font-mono-tabular text-xs font-medium flex items-center justify-center gap-2"
            >
              {isPlayingRecon ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              <span>{isPlayingRecon ? (lang === 'zh' ? '暂停混音' : 'Pause Mix') : (lang === 'zh' ? '同步播放混音' : 'Play Mix')}</span>
            </button>

            <button
              type="button"
              onClick={() => engine.toggleLoop()}
              className={`px-3 border font-mono-tabular text-xs ${
                state.loopEnabled
                  ? 'border-[#C2A478] text-[#C2A478]'
                  : 'border-[#30353B] text-[#969DA5]'
              }`}
              title="Loop Chorus"
            >
              <Repeat className="w-4 h-4" />
            </button>
          </div>

          {/* A/B Compare Original vs Reconstructed */}
          <button
            type="button"
            onClick={() =>
              engine.updateReconConfig({
                abCompareOriginal: !recon.abCompareOriginal,
              })
            }
            className={`w-full py-2 px-3 border font-mono-tabular text-xs flex items-center justify-between ${
              recon.abCompareOriginal
                ? 'border-[#56927A] bg-[#56927A]/15 text-[#8FC5AF]'
                : 'border-[#30353B] bg-[#101214] text-[#F0EFEB]'
            }`}
          >
            <span className="flex items-center gap-2">
              <ArrowLeftRight className="w-3.5 h-3.5" />
              {recon.abCompareOriginal
                ? lang === 'zh'
                  ? 'B 状态：原版匹配伴奏（对照中）'
                  : 'B: Original Matched Backing'
                : lang === 'zh'
                  ? 'A 状态：跨版本重构伴奏'
                  : 'A: Cross-Version Reconstructed Mix'}
            </span>
            <span className="text-[10px]">TOGGLE A/B</span>
          </button>

          <div className="bg-[#101214] hairline-border p-2.5">
            <WaveformCanvas
              peaks={state.waveformPeaks}
              progress={progress}
              color="#C2A478"
              height={54}
              onSeekRatio={(r) => engine.seek(r * state.duration)}
            />
          </div>

          {/* Alignment Telemetry */}
          <div className="space-y-2 pt-2 hairline-t font-mono-tabular text-xs">
            <div className="flex justify-between">
              <span className="text-[#969DA5]">
                {lang === 'zh' ? '调性差 (伴奏调整)' : 'Key Shift (Inst -> Vox)'}
              </span>
              <span className="text-[#F0EFEB]">
                {semitoneDiff >= 0 ? `+${semitoneDiff}` : semitoneDiff} semitones
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#969DA5]">
                {lang === 'zh' ? '速度拉伸比' : 'Tempo Ratio'}
              </span>
              <span className="text-[#F0EFEB]">{tempoRatio}x (Normalized 74 BPM)</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#969DA5]">
                {lang === 'zh' ? '和声兼容性' : 'Harmonic Fit'}
              </span>
              <span className="text-[#56927A]">I–V/vii–vi–iii–IV Compatible</span>
            </div>
          </div>

          {/* 3-Stage Technical Architecture Note */}
          <div className="pt-3 hairline-t text-[11px] text-[#969DA5] space-y-1 leading-relaxed">
            <div className="font-mono-tabular text-[10px] uppercase text-[#C2A478]">
              {lang === 'zh' ? '三级工程实现路径' : '3-Stage Pipeline'}
            </div>
            <p>
              {lang === 'zh'
                ? '阶段1：16秒副歌对齐混音；阶段2：离线 Demucs + LUFS + 人工锚点核验；阶段3：浏览器多轨实时混音与 A/B 切换。'
                : 'Stage 1: 16s chorus alignment; Stage 2: Offline Demucs + LUFS + manual anchors; Stage 3: Live multi-bus Web Audio mixing.'}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};
