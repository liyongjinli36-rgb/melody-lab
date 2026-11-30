import React, { useState } from 'react';
import { ExternalLink, Play, AlertTriangle } from 'lucide-react';
import songsData from '@data/songs/songs.json';
import timelineData from '@data/research/timeline.json';
import { useAudio } from '@/audio/AudioContext';
import { useI18n } from '@/i18n/I18nContext';
import { SongId } from '@/types/music';
import { SectionHeader } from '@/components/common/SectionHeader';
import { ProvenanceBadge } from '@/components/common/ProvenanceBadge';

export const GenealogyChapter: React.FC = () => {
  const { engine } = useAudio();
  const { lang, bi } = useI18n();
  const [selectedSongId, setSelectedSongId] = useState<SongId>('jp');

  const selectedSong =
    songsData.songs.find((s) => s.id === selectedSongId) ?? songsData.songs[0];

  return (
    <section className="space-y-12">
      <SectionHeader
        chapterNum="02"
        kicker="MUSIC GENEALOGY"
        title={lang === 'zh' ? '一条旋律的跨国迁徙谱系' : 'The Journey of a Melody'}
        subtitle={
          lang === 'zh'
            ? '以唱片档案与版权史料为依据，追踪 1989 年同一曲调如何在东京与香港之间衍生出“双胞胎”粤语名曲。'
            : 'Archival discography and licensing lineage tracing how a 1989 Tokyo single spawned two rival Cantopop classics.'
        }
        status="verified"
      />

      {/* Methodological Distinction Callout */}
      <div className="p-4 bg-[#191C20] hairline-border border-l-2 border-l-[#C2A478] flex items-start gap-3">
        <AlertTriangle className="w-4 h-4 text-[#C2A478] shrink-0 mt-0.5" />
        <p className="text-xs text-[#969DA5] leading-relaxed">
          <strong className="text-[#F0EFEB] font-medium">
            {lang === 'zh' ? '历史溯源 vs 声学相似：' : 'Archival Provenance vs. Acoustic Similarity: '}
          </strong>
          {bi(timelineData.distinctionNote)}
        </p>
      </div>

      {/* Lineage Diagram + Archival Dossier */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Interactive SVG Lineage Graph */}
        <div className="lg:col-span-5 bg-[#191C20] hairline-border p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 hairline-b">
            <span className="font-mono-tabular text-[11px] uppercase tracking-wider text-[#969DA5]">
              {lang === 'zh' ? '版权改编关系图谱' : 'LICENSED ADAPTATION TREE'}
            </span>
            <span className="font-mono-tabular text-[10px] text-[#C2A478]">
              JASRAC → HK SUB-PUBLISHING
            </span>
          </div>

          <svg viewBox="0 0 460 350" className="w-full">
            {/* Connector Lines */}
            <path
              d="M 230 92 L 230 148 L 115 148 L 115 198"
              fill="none"
              stroke="#56927A"
              strokeWidth="1.6"
              strokeDasharray="4,3"
            />
            <path
              d="M 230 92 L 230 148 L 345 148 L 345 198"
              fill="none"
              stroke="#C8844B"
              strokeWidth="1.6"
              strokeDasharray="4,3"
            />

            {/* Licensing Hub Label */}
            <rect x="145" y="134" width="170" height="24" fill="#101214" stroke="#30353B" />
            <text
              x="230"
              y="150"
              textAnchor="middle"
              fill="#C2A478"
              fontSize="9.5"
              fontFamily="var(--font-mono)"
            >
              DUAL HK LICENSING · 1989
            </text>

            {/* JP Node */}
            <g
              onClick={() => setSelectedSongId('jp')}
              className="cursor-pointer"
            >
              <rect
                x="110"
                y="14"
                width="240"
                height="78"
                fill={selectedSongId === 'jp' ? '#20242A' : '#101214'}
                stroke="#6189A8"
                strokeWidth={selectedSongId === 'jp' ? 2 : 1}
              />
              <text x="230" y="36" textAnchor="middle" fill="#6189A8" fontSize="9.5" fontFamily="var(--font-mono)">
                ORIGIN · 1989-02-03 · TOKYO
              </text>
              <text x="230" y="59" textAnchor="middle" fill="#F0EFEB" fontSize="18" fontFamily="var(--font-serif)">
                夕焼けの歌
              </text>
              <text x="230" y="78" textAnchor="middle" fill="#969DA5" fontSize="10" fontFamily="var(--font-mono)">
                Masahiko Kondo · CBS/Sony
              </text>
            </g>

            {/* PC Node */}
            <g
              onClick={() => setSelectedSongId('pc')}
              className="cursor-pointer"
            >
              <rect
                x="16"
                y="198"
                width="198"
                height="112"
                fill={selectedSongId === 'pc' ? '#20242A' : '#101214'}
                stroke="#56927A"
                strokeWidth={selectedSongId === 'pc' ? 2 : 1}
              />
              <text x="115" y="220" textAnchor="middle" fill="#56927A" fontSize="9.5" fontFamily="var(--font-mono)">
                ADAPTATION 1 · 1989-07
              </text>
              <text x="115" y="247" textAnchor="middle" fill="#F0EFEB" fontSize="19" fontFamily="var(--font-serif)">
                千千闕歌
              </text>
              <text x="115" y="268" textAnchor="middle" fill="#969DA5" fontSize="10" fontFamily="var(--font-mono)">
                陳慧嫻 · PolyGram HK
              </text>
              <text x="115" y="288" textAnchor="middle" fill="#676E77" fontSize="9" fontFamily="var(--font-mono)">
                Lyricist: 林振強
              </text>
            </g>

            {/* AM Node */}
            <g
              onClick={() => setSelectedSongId('am')}
              className="cursor-pointer"
            >
              <rect
                x="246"
                y="198"
                width="198"
                height="112"
                fill={selectedSongId === 'am' ? '#20242A' : '#101214'}
                stroke="#C8844B"
                strokeWidth={selectedSongId === 'am' ? 2 : 1}
              />
              <text x="345" y="220" textAnchor="middle" fill="#C8844B" fontSize="9.5" fontFamily="var(--font-mono)">
                ADAPTATION 2 · 1989-09
              </text>
              <text x="345" y="247" textAnchor="middle" fill="#F0EFEB" fontSize="19" fontFamily="var(--font-serif)">
                夕陽之歌
              </text>
              <text x="345" y="268" textAnchor="middle" fill="#969DA5" fontSize="10" fontFamily="var(--font-mono)">
                梅艷芳 · Capital Artists
              </text>
              <text x="345" y="288" textAnchor="middle" fill="#676E77" fontSize="9" fontFamily="var(--font-mono)">
                Lyricist: 陳少琪
              </text>
            </g>
          </svg>

          <p className="text-[11px] text-[#969DA5]">
            {lang === 'zh'
              ? '点击图中任意唱片节点，右侧即展示完整制作人员档案与历史来源。'
              : 'Select any node in the lineage tree to inspect full archival credits, historical context, and citations.'}
          </p>
        </div>

        {/* Right: Detailed Archival Dossier */}
        <div
          className="lg:col-span-7 bg-[#191C20] hairline-border p-6 space-y-6"
          style={{ borderTopWidth: '3px', borderTopColor: selectedSong.color }}
        >
          <div className="flex flex-col sm:flex-row gap-5 items-start">
            <img
              src={selectedSong.artwork}
              alt={selectedSong.titleOriginal}
              className="w-32 h-32 shrink-0 bg-[#101214] hairline-border"
            />
            <div className="flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="font-mono-tabular text-[11px] uppercase tracking-wider px-2 py-0.5 bg-[#101214] border"
                  style={{ borderColor: selectedSong.color, color: selectedSong.color }}
                >
                  VERSION {selectedSong.code} · {selectedSong.releaseDate}
                </span>
                <ProvenanceBadge status="verified" />
              </div>

              <h3 className="font-editorial text-3xl sm:text-4xl text-[#F0EFEB]">
                {selectedSong.titleOriginal}
              </h3>
              <div className="text-sm text-[#969DA5]">
                {selectedSong.artistOriginal} ({selectedSong.artistEn}) · {bi(selectedSong.region)}
              </div>

              <button
                type="button"
                onClick={() => void engine.playSingle(selectedSong.id as SongId, 'full', 0)}
                className="mt-2 inline-flex items-center gap-2 px-3 py-1.5 border border-[#30353B] hover:border-[#C2A478] bg-[#101214] text-xs font-mono-tabular text-[#F0EFEB]"
              >
                <Play className="w-3.5 h-3.5" style={{ color: selectedSong.color }} />
                <span>{lang === 'zh' ? '试听此档案版本' : 'Audition Archival Track'}</span>
              </button>
            </div>
          </div>

          {/* Credits Table */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 py-4 hairline-t hairline-b text-xs">
            <div>
              <div className="font-mono-tabular text-[10px] text-[#676E77] uppercase">
                {lang === 'zh' ? '作曲 Composer' : 'Composer'}
              </div>
              <div className="text-[#F0EFEB] mt-1">{selectedSong.composer}</div>
            </div>
            <div>
              <div className="font-mono-tabular text-[10px] text-[#676E77] uppercase">
                {lang === 'zh' ? '填词 Lyricist' : 'Lyricist'}
              </div>
              <div className="text-[#F0EFEB] mt-1">{selectedSong.lyricist}</div>
            </div>
            <div>
              <div className="font-mono-tabular text-[10px] text-[#676E77] uppercase">
                {lang === 'zh' ? '编曲 Arranger' : 'Arranger'}
              </div>
              <div className="text-[#F0EFEB] mt-1">{selectedSong.arranger}</div>
            </div>
            <div>
              <div className="font-mono-tabular text-[10px] text-[#676E77] uppercase">
                {lang === 'zh' ? '唱片公司 Label' : 'Record Label'}
              </div>
              <div className="text-[#F0EFEB] mt-1">{selectedSong.label}</div>
            </div>
            <div className="col-span-2">
              <div className="font-mono-tabular text-[10px] text-[#676E77] uppercase">
                {lang === 'zh' ? '收录专辑 / 编号' : 'Album / Catalog'}
              </div>
              <div className="text-[#F0EFEB] mt-1">{selectedSong.album}</div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="font-mono-tabular text-[11px] uppercase tracking-wider text-[#C2A478]">
              {lang === 'zh' ? '历史语境与改编说明' : 'Historical Context & Adaptation Provenance'}
            </div>
            <p className="text-sm text-[#F0EFEB]/90 leading-relaxed">
              {bi(selectedSong.historicalContext)}
            </p>
            <p className="text-xs text-[#969DA5] italic">
              {bi(selectedSong.adaptationNote)}
            </p>
          </div>

          <div className="pt-2 space-y-1.5">
            <div className="font-mono-tabular text-[10px] uppercase text-[#676E77]">
              {lang === 'zh' ? '资料来源 Sources' : 'Archival Sources'}
            </div>
            {selectedSong.sources.map((src, i) => (
              <div key={i} className="flex items-center gap-2 text-xs text-[#969DA5]">
                <ExternalLink className="w-3 h-3 text-[#C2A478] shrink-0" />
                <span>{src.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Interactive Historical Timeline (1970s–1990s) */}
      <div className="space-y-4">
        <div className="flex items-baseline justify-between hairline-b pb-3">
          <h3 className="font-editorial text-2xl sm:text-3xl text-[#F0EFEB]">
            {lang === 'zh'
              ? '1970s–1990s 日港流行音乐跨文化交流时间轴'
              : '1970s–1990s Japan–Hong Kong Pop Exchange Timeline'}
          </h3>
          <span className="font-mono-tabular text-[11px] text-[#969DA5]">
            {lang === 'zh' ? '日曲粤唱 · 跨国版权 · 本土化' : 'LICENSING · TRANSLATION · LOCALIZATION'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {timelineData.events.map((ev, idx) => {
            const songColor =
              ev.songId === 'jp'
                ? '#6189A8'
                : ev.songId === 'pc'
                  ? '#56927A'
                  : ev.songId === 'am'
                    ? '#C8844B'
                    : '#C2A478';
            return (
              <article
                key={idx}
                className="bg-[#191C20] hairline-border p-5 flex flex-col justify-between space-y-4"
                style={{ borderTop: `2px solid ${songColor}` }}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between font-mono-tabular text-[11px]">
                    <span style={{ color: songColor }}>{ev.year}</span>
                    <span className="text-[#676E77] uppercase">{ev.category}</span>
                  </div>
                  <h4 className="text-base font-medium text-[#F0EFEB]">
                    {lang === 'zh' ? ev.titleZh : ev.titleEn}
                  </h4>
                  <p className="text-xs text-[#969DA5] leading-relaxed">
                    {lang === 'zh' ? ev.bodyZh : ev.bodyEn}
                  </p>
                </div>
                <div className="pt-3 hairline-t font-mono-tabular text-[10px] text-[#676E77]">
                  SRC: {ev.source}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
};
