import React, { useState } from 'react';
import { Play, Info } from 'lucide-react';
import songsData from '@data/songs/songs.json';
import similarityData from '@data/analysis/similarity.json';
import harmonyData from '@data/analysis/harmony.json';
import lyricsData from '@data/analysis/lyrics.json';
import arrangementData from '@data/analysis/arrangement.json';
import phrasesData from '@data/alignment/phrases.json';
import { useAudio } from '@/audio/AudioContext';
import { useI18n } from '@/i18n/I18nContext';
import { SimilarityDimension, SongId } from '@/types/music';
import { SectionHeader } from '@/components/common/SectionHeader';
import { ProvenanceBadge } from '@/components/common/ProvenanceBadge';
import { RadarChart } from '@/components/viz/RadarChart';
import { SimilarityMatrix } from '@/components/viz/SimilarityMatrix';
import { PianoRollContour } from '@/components/viz/PianoRollContour';
import { ChromaHeatmap } from '@/components/viz/ChromaHeatmap';
import { ToneMelodyChart } from '@/components/viz/ToneMelodyChart';

type ForensicsTab = 'similarity' | 'melody' | 'harmony' | 'lyrics' | 'tones' | 'arrangement';

export const ForensicsChapter: React.FC = () => {
  const { engine, state } = useAudio();
  const { lang, bi } = useI18n();
  const [activeTab, setActiveTab] = useState<ForensicsTab>('similarity');
  const [selectedDimId, setSelectedDimId] = useState<string>('melodic');
  const [selectedToneLineId, setSelectedToneLineId] = useState<string>('pc_line1');
  const [harmonyAuditionSong, setHarmonyAuditionSong] = useState<SongId>('pc');

  const dimensions = similarityData.dimensions as SimilarityDimension[];
  const selectedDim = dimensions.find((d) => d.id === selectedDimId) ?? dimensions[0];
  const selectedToneLine =
    lyricsData.cantoneseToneMapping.lines.find((l) => l.id === selectedToneLineId) ??
    lyricsData.cantoneseToneMapping.lines[0];

  const tabs: { id: ForensicsTab; labelEn: string; labelZh: string }[] = [
    { id: 'similarity', labelEn: '4.1 Similarity Metrics', labelZh: '4.1 多维相似度' },
    { id: 'melody', labelEn: '4.2 Melody Alignment', labelZh: '4.2 旋律对齐' },
    { id: 'harmony', labelEn: '4.3 Harmonic Fingerprint', labelZh: '4.3 和声指纹' },
    { id: 'lyrics', labelEn: '4.4 Lyrical Shift', labelZh: '4.4 歌词语义' },
    { id: 'tones', labelEn: '4.5 Cantonese Tones', labelZh: '4.5 粤语声调协音' },
    { id: 'arrangement', labelEn: '4.6 Arrangement & Vocal', labelZh: '4.6 编曲与人声' },
  ];

  return (
    <section className="space-y-8">
      <SectionHeader
        chapterNum="04"
        kicker="MUSIC FORENSICS"
        title={lang === 'zh' ? '音乐指纹与量化比较分析' : 'Musical Fingerprints & Quantitative Analysis'}
        subtitle={
          lang === 'zh'
            ? '从旋律轮廓、和声功能、节奏结构、歌词语义与粤语声调五个维度拆解三首作品的继承与分化。'
            : 'Dissecting melodic contour, harmonic function, lyrical transformation, Cantonese tone-melody alignment, and orchestration.'
        }
        status="demo"
      />

      {/* Sub-module Tabs */}
      <div className="flex flex-wrap gap-1.5 pb-4 hairline-b">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-2 text-xs font-mono-tabular border transition-colors ${
                active
                  ? 'border-[#C2A478] bg-[#C2A478]/15 text-[#F0EFEB]'
                  : 'border-[#30353B] bg-[#191C20] text-[#969DA5] hover:text-[#F0EFEB]'
              }`}
            >
              {lang === 'zh' ? tab.labelZh : tab.labelEn}
            </button>
          );
        })}
      </div>

      {/* 4.1 Multi-Dimensional Similarity */}
      {activeTab === 'similarity' && (
        <div className="space-y-6">
          <div className="p-3.5 bg-[#191C20] hairline-border border-l-2 border-l-[#C2A478] text-xs text-[#969DA5] flex items-start gap-2.5">
            <Info className="w-4 h-4 text-[#C2A478] shrink-0 mt-0.5" />
            <span>{bi(similarityData.aggregationPolicy)}</span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 bg-[#191C20] hairline-border p-5">
              <div className="flex items-center justify-between mb-3">
                <span className="font-mono-tabular text-[11px] uppercase tracking-wider text-[#969DA5]">
                  {lang === 'zh' ? '七维对比雷达图' : '7-DIMENSION PROFILE'}
                </span>
                <ProvenanceBadge status="demo" />
              </div>
              <RadarChart
                dimensions={dimensions}
                selectedDimId={selectedDimId}
                onSelectDim={setSelectedDimId}
              />
            </div>

            <div className="lg:col-span-7 space-y-6">
              <div className="bg-[#191C20] hairline-border p-5">
                <div className="flex items-center justify-between mb-3">
                  <span className="font-mono-tabular text-[11px] uppercase tracking-wider text-[#969DA5]">
                    {lang === 'zh'
                      ? '三组配对量化矩阵（点击行查看计算方法）'
                      : 'PAIRWISE MATRIX (CLICK ROW TO INSPECT METHODOLOGY)'}
                  </span>
                </div>
                <SimilarityMatrix
                  dimensions={dimensions}
                  selectedDimId={selectedDimId}
                  onSelectDim={setSelectedDimId}
                />
              </div>

              {/* Methodology & Interpretation Drawer */}
              <div className="bg-[#191C20] hairline-border p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 hairline-b">
                  <h4 className="font-editorial text-2xl text-[#F0EFEB]">
                    {lang === 'zh' ? selectedDim.nameZh : selectedDim.nameEn}
                  </h4>
                  <ProvenanceBadge status={selectedDim.status} />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono-tabular text-xs">
                  {(['jp-pc', 'jp-am', 'pc-am'] as const).map((pk) => (
                    <div key={pk} className="bg-[#101214] hairline-border p-2.5">
                      <div className="text-[10px] text-[#969DA5] uppercase">{pk}</div>
                      <div className="text-lg text-[#F0EFEB] mt-0.5">
                        {(selectedDim.scores[pk] * 100).toFixed(1)}%
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs leading-relaxed">
                  <div>
                    <div className="font-mono-tabular text-[10px] uppercase text-[#C2A478] mb-1">
                      {lang === 'zh' ? '指标定义' : 'Definition'}
                    </div>
                    <p className="text-[#F0EFEB]/90">{bi(selectedDim.definition)}</p>
                  </div>
                  <div>
                    <div className="font-mono-tabular text-[10px] uppercase text-[#C2A478] mb-1">
                      {lang === 'zh' ? '计算方法' : 'Method & Pipeline'}
                    </div>
                    <p className="text-[#969DA5]">{bi(selectedDim.method)}</p>
                  </div>
                  <div>
                    <div className="font-mono-tabular text-[10px] uppercase text-[#C2A478] mb-1">
                      {lang === 'zh' ? '数据来源与范围' : 'Source & Scope'}
                    </div>
                    <p className="text-[#969DA5]">
                      {selectedDim.source} · {selectedDim.scope}
                    </p>
                  </div>
                  <div>
                    <div className="font-mono-tabular text-[10px] uppercase text-[#C2A478] mb-1">
                      {lang === 'zh' ? '音乐学解读' : 'Interpretation'}
                    </div>
                    <p className="text-[#F0EFEB]/90">{bi(selectedDim.interpretation)}</p>
                  </div>
                </div>

                <div className="pt-3 hairline-t text-xs text-[#969DA5]">
                  <strong className="text-[#C8844B] font-mono-tabular text-[10px] uppercase mr-2">
                    {lang === 'zh' ? '方法局限性:' : 'Limitations:'}
                  </strong>
                  {bi(selectedDim.limitations)}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4.2 Melody Alignment */}
      {activeTab === 'melody' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#969DA5] max-w-3xl">{bi(phrasesData.note)}</p>
            <div className="flex gap-2">
              {songsData.songs.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() =>
                    void engine.playSingle(s.id as SongId, 'vocals', 0, {
                      alignedMode: true,
                    })
                  }
                  className="px-2.5 py-1.5 bg-[#191C20] border border-[#30353B] hover:border-[#C2A478] font-mono-tabular text-[11px] text-[#F0EFEB] flex items-center gap-1.5"
                >
                  <Play className="w-3 h-3" style={{ color: s.color }} />
                  <span>{s.code} Vocals</span>
                </button>
              ))}
            </div>
          </div>

          <PianoRollContour
            notes={phrasesData.pianoRollNotes}
            currentTime={state.currentTime}
            duration={state.duration}
            onSeek={(sec) => {
              if (!state.isPlaying) {
                void engine.playSingle('shared', 'melody', sec, { alignedMode: true });
              } else {
                engine.seek(sec);
              }
            }}
          />

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {phrasesData.phrases.map((ph) => (
              <div key={ph.id} className="bg-[#191C20] hairline-border p-4 space-y-2">
                <div className="font-mono-tabular text-[10px] text-[#C2A478]">
                  {lang === 'zh' ? ph.labelZh : ph.labelEn}
                </div>
                <p className="text-xs text-[#969DA5] leading-relaxed">
                  {lang === 'zh' ? ph.annotationZh : ph.annotationEn}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    void engine.playSingle('shared', 'melody', ph.alignedStartSec, {
                      alignedMode: true,
                      loopRange: [ph.alignedStartSec, ph.alignedEndSec],
                    })
                  }
                  className="px-2.5 py-1 text-[10px] font-mono-tabular border border-[#30353B] hover:border-[#C2A478] text-[#F0EFEB]"
                >
                  {lang === 'zh' ? '循环试听乐句' : 'Audition Phrase'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4.3 Harmonic Fingerprint */}
      {activeTab === 'harmony' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#969DA5] max-w-2xl">{bi(harmonyData.note)}</p>
            <div className="flex items-center gap-2">
              <span className="font-mono-tabular text-[11px] text-[#969DA5]">
                {lang === 'zh' ? '试听对应版本：' : 'Audition Version:'}
              </span>
              {songsData.songs.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setHarmonyAuditionSong(s.id as SongId)}
                  className={`px-2.5 py-1 text-xs font-mono-tabular border ${
                    harmonyAuditionSong === s.id
                      ? 'bg-[#20242A] text-[#F0EFEB]'
                      : 'border-[#30353B] text-[#969DA5]'
                  }`}
                  style={
                    harmonyAuditionSong === s.id ? { borderColor: s.color } : undefined
                  }
                >
                  {s.titleOriginal}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {harmonyData.measures.map((m) => (
              <button
                key={m.bar}
                type="button"
                onClick={() =>
                  void engine.playSingle(
                    harmonyAuditionSong,
                    'instrumental',
                    m.beatStartSec,
                    {
                      alignedMode: true,
                      loopRange: [m.beatStartSec, m.beatEndSec],
                    }
                  )
                }
                className={`text-left p-4 bg-[#191C20] hairline-border hover:border-[#C2A478] transition-colors space-y-2 ${
                  m.substitution ? 'border-l-2 border-l-[#C8844B]' : ''
                }`}
              >
                <div className="flex items-center justify-between font-mono-tabular text-[10px]">
                  <span className="text-[#969DA5]">BAR {m.bar}</span>
                  <span className="text-[#C2A478]">
                    {m.substitution ? 'SUBSTITUTION' : 'SHARED FUNCTION'}
                  </span>
                </div>
                <div className="font-editorial text-3xl text-[#F0EFEB]">{m.roman}</div>
                <div className="grid grid-cols-3 gap-1 font-mono-tabular text-[11px] pt-1 hairline-t">
                  <span className="text-[#6189A8]">JP: {m.chords.jp}</span>
                  <span className="text-[#56927A]">PC: {m.chords.pc}</span>
                  <span className="text-[#C8844B]">AM: {m.chords.am}</span>
                </div>
                <p className="text-[11px] text-[#969DA5] leading-snug">
                  {lang === 'zh' ? m.functionNoteZh : m.functionNoteEn}
                </p>
              </button>
            ))}
          </div>

          <ChromaHeatmap
            pitchClasses={harmonyData.chromaNormalized.pitchClasses}
            vectors={harmonyData.chromaNormalized.vectors as Record<SongId, number[]>}
          />
        </div>
      )}

      {/* 4.4 Lyrical Transformation */}
      {activeTab === 'lyrics' && (
        <div className="space-y-6">
          <div className="p-3.5 bg-[#191C20] hairline-border text-xs text-[#969DA5]">
            {bi(lyricsData.copyrightNotice)}
          </div>

          <div className="space-y-4">
            {lyricsData.parallelPhrases.map((phrase) => (
              <div key={phrase.id} className="bg-[#191C20] hairline-border p-5 space-y-4">
                <div className="flex items-center justify-between pb-2 hairline-b">
                  <span className="font-mono-tabular text-xs text-[#C2A478]">
                    {lang === 'zh' ? phrase.phraseLabelZh : phrase.phraseLabelEn}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* JP */}
                  <div className="bg-[#101214] hairline-border p-4 border-t-2 border-t-[#6189A8] space-y-2">
                    <div className="font-mono-tabular text-[10px] text-[#6189A8]">
                      JP · 夕焼けの歌 · {phrase.jp.sentiment}
                    </div>
                    <div className="font-editorial text-xl text-[#F0EFEB]">{phrase.jp.text}</div>
                    <div className="font-mono-tabular text-[11px] text-[#676E77]">
                      {phrase.jp.romaji}
                    </div>
                    <div className="text-xs text-[#969DA5]">
                      {lang === 'zh' ? phrase.jp.glossZh : phrase.jp.glossEn}
                    </div>
                    <div className="flex flex-wrap gap-1 pt-1">
                      {phrase.jp.imagery.map((im) => (
                        <span
                          key={im}
                          className="px-1.5 py-0.5 text-[10px] font-mono-tabular bg-[#191C20] text-[#969DA5]"
                        >
                          {im}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* PC */}
                  <div className="bg-[#101214] hairline-border p-4 border-t-2 border-t-[#56927A] space-y-2">
                    <div className="font-mono-tabular text-[10px] text-[#56927A]">
                      PC · 千千闕歌 · {phrase.pc.sentiment}
                    </div>
                    <div className="font-editorial text-xl text-[#F0EFEB]">{phrase.pc.text}</div>
                    <div className="font-mono-tabular text-[11px] text-[#676E77]">
                      {phrase.pc.jyutping}
                    </div>
                    <div className="text-xs text-[#969DA5]">
                      {lang === 'zh' ? phrase.pc.glossZh : phrase.pc.glossEn}
                    </div>
                    <div className="flex flex-wrap gap-1 pt-1">
                      {phrase.pc.imagery.map((im) => (
                        <span
                          key={im}
                          className="px-1.5 py-0.5 text-[10px] font-mono-tabular bg-[#191C20] text-[#969DA5]"
                        >
                          {im}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* AM */}
                  <div className="bg-[#101214] hairline-border p-4 border-t-2 border-t-[#C8844B] space-y-2">
                    <div className="font-mono-tabular text-[10px] text-[#C8844B]">
                      AM · 夕陽之歌 · {phrase.am.sentiment}
                    </div>
                    <div className="font-editorial text-xl text-[#F0EFEB]">{phrase.am.text}</div>
                    <div className="font-mono-tabular text-[11px] text-[#676E77]">
                      {phrase.am.jyutping}
                    </div>
                    <div className="text-xs text-[#969DA5]">
                      {lang === 'zh' ? phrase.am.glossZh : phrase.am.glossEn}
                    </div>
                    <div className="flex flex-wrap gap-1 pt-1">
                      {phrase.am.imagery.map((im) => (
                        <span
                          key={im}
                          className="px-1.5 py-0.5 text-[10px] font-mono-tabular bg-[#191C20] text-[#969DA5]"
                        >
                          {im}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <p className="text-xs text-[#F0EFEB]/90 leading-relaxed pt-1">
                  {bi(phrase.interpretation)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4.5 Cantonese Tone-Melody Mapping */}
      {activeTab === 'tones' && (
        <div className="space-y-6">
          <div className="p-4 bg-[#191C20] hairline-border border-l-2 border-l-[#C2A478] text-xs text-[#969DA5] leading-relaxed">
            {bi(lyricsData.cantoneseToneMapping.methodologyNote)}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {lyricsData.cantoneseToneMapping.lines.map((line) => (
                <button
                  key={line.id}
                  type="button"
                  onClick={() => setSelectedToneLineId(line.id)}
                  className={`px-3 py-2 text-xs font-mono-tabular border ${
                    selectedToneLineId === line.id
                      ? 'border-[#C2A478] bg-[#C2A478]/15 text-[#F0EFEB]'
                      : 'border-[#30353B] bg-[#191C20] text-[#969DA5]'
                  }`}
                >
                  {lang === 'zh' ? line.titleZh : line.titleEn}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                void engine.playSingle(selectedToneLine.songId as SongId, 'vocals', 0, {
                  alignedMode: true,
                  loopRange: [0, 4.0],
                })
              }
              className="px-3 py-2 bg-[#191C20] border border-[#30353B] hover:border-[#C2A478] font-mono-tabular text-xs text-[#F0EFEB] flex items-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5 text-[#C2A478]" />
              <span>{lang === 'zh' ? '试听此句人声' : 'Audition Phrase Vocals'}</span>
            </button>
          </div>

          <ToneMelodyChart
            syllables={selectedToneLine.syllables}
            accentColor={selectedToneLine.songId === 'pc' ? '#56927A' : '#C8844B'}
          />

          <div className="bg-[#191C20] hairline-border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-xs text-[#F0EFEB]/90 leading-relaxed max-w-3xl">
              {bi(selectedToneLine.linguisticCommentary)}
            </p>
            <div className="shrink-0 text-right font-mono-tabular">
              <div className="text-[10px] text-[#969DA5] uppercase">
                {lang === 'zh' ? '声调—音程贴合率' : 'TONE–CONTOUR ALIGNMENT'}
              </div>
              <div className="text-2xl text-[#C2A478]">
                {(selectedToneLine.alignmentRate * 100).toFixed(0)}%
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4.6 Arrangement & Vocal Analysis */}
      {activeTab === 'arrangement' && (
        <div className="space-y-6">
          <div className="p-3.5 bg-[#191C20] hairline-border text-xs text-[#969DA5]">
            {bi(arrangementData.note)}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {arrangementData.versions.map((v) => {
              const song = songsData.songs.find((s) => s.id === v.songId)!;
              const [lowMidi, highMidi] = v.vocalMidiRange;
              const rangeLeft = ((lowMidi - 48) / 30) * 100;
              const rangeWidth = ((highMidi - lowMidi) / 30) * 100;

              return (
                <div
                  key={v.songId}
                  className="bg-[#191C20] hairline-border p-5 space-y-4"
                  style={{ borderTop: `3px solid ${song.color}` }}
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-editorial text-2xl text-[#F0EFEB]">
                        {song.titleOriginal}
                      </div>
                      <div className="text-xs text-[#969DA5]">{song.artistOriginal}</div>
                    </div>
                    <ProvenanceBadge status="demo" />
                  </div>

                  <div className="grid grid-cols-3 gap-2 py-3 hairline-t hairline-b font-mono-tabular text-xs">
                    <div>
                      <div className="text-[10px] text-[#676E77]">BPM</div>
                      <div className="text-[#F0EFEB]">{v.bpm}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#676E77]">KEY</div>
                      <div className="text-[#F0EFEB]">{v.key}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#676E77]">RANGE</div>
                      <div className="text-[#F0EFEB]">{v.vocalRange}</div>
                    </div>
                  </div>

                  {/* Vocal Register Bar */}
                  <div className="space-y-1">
                    <div className="flex justify-between font-mono-tabular text-[10px] text-[#969DA5]">
                      <span>C3</span>
                      <span>VOCAL REGISTER</span>
                      <span>F5</span>
                    </div>
                    <div className="h-3 bg-[#101214] hairline-border relative">
                      <div
                        className="absolute top-0 bottom-0"
                        style={{
                          left: `${Math.max(0, rangeLeft)}%`,
                          width: `${Math.min(100, rangeWidth)}%`,
                          backgroundColor: song.color,
                          opacity: 0.78,
                        }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="font-mono-tabular text-[10px] uppercase text-[#C2A478] mb-1.5">
                      {lang === 'zh' ? '核心配器编制' : 'Instrumentation'}
                    </div>
                    <ul className="space-y-1 text-xs text-[#969DA5]">
                      {(lang === 'zh' ? v.instrumentation.zh : v.instrumentation.en).map(
                        (item) => (
                          <li key={item}>· {item}</li>
                        )
                      )}
                    </ul>
                  </div>

                  <div className="space-y-1 text-xs text-[#969DA5]">
                    <div className="font-mono-tabular text-[10px] uppercase text-[#C2A478]">
                      {lang === 'zh' ? '音色与唱腔特征' : 'Timbre & Phrasing'}
                    </div>
                    <p>{bi(v.timbreProfile)}</p>
                    <p className="text-[#676E77]">{bi(v.vibratoAndPhrasing)}</p>
                  </div>

                  {/* Proportional Structure Bar */}
                  <div className="space-y-1.5 pt-2 hairline-t">
                    <div className="font-mono-tabular text-[10px] uppercase text-[#969DA5]">
                      {lang === 'zh' ? '曲式结构分布' : 'Macro Structure'}
                    </div>
                    <div className="flex h-5 gap-0.5">
                      {v.structure.map((sec, idx) => (
                        <div
                          key={idx}
                          title={`${sec.label}: ${sec.bars} bars`}
                          style={{
                            width: `${sec.pct}%`,
                            backgroundColor:
                              idx % 2 === 0 ? song.color : '#2B3036',
                            opacity: idx % 2 === 0 ? 0.55 : 0.9,
                          }}
                          className="flex items-center justify-center font-mono-tabular text-[9px] text-[#F0EFEB] truncate px-0.5"
                        >
                          {sec.label.slice(0, 5)}
                        </div>
                      ))}
                    </div>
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
