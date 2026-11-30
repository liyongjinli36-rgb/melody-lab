import React, { useState } from 'react';
import { ChevronDown, ChevronRight, ArrowLeft } from 'lucide-react';
import { useI18n } from '@/i18n/I18nContext';
import { GenealogyChapter } from '@/chapters/GenealogyChapter';
import { ListeningLabChapter } from '@/chapters/ListeningLabChapter';
import { ForensicsChapter } from '@/chapters/ForensicsChapter';
import { ReconstructionChapter } from '@/chapters/ReconstructionChapter';
import { ResearchChapter } from '@/chapters/ResearchChapter';

interface Props {
  onBackToLab: () => void;
}

type CaseSection = 'listening' | 'forensics' | 'reconstruction' | 'genealogy' | 'research';

export const CaseStudyView: React.FC<Props> = ({ onBackToLab }) => {
  const { lang } = useI18n();
  const [activePair, setActivePair] = useState<'jp-pc' | 'jp-am' | 'pc-am'>('jp-pc');
  const [openDossiers, setOpenDossiers] = useState<Record<CaseSection, boolean>>({
    listening: true,
    forensics: true,
    reconstruction: false,
    genealogy: true,
    research: false,
  });

  const toggle = (k: CaseSection) =>
    setOpenDossiers((prev) => ({ ...prev, [k]: !prev[k] }));

  return (
    <div className="space-y-8">
      {/* Header Banner */}
      <div className="studio-surface p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-medium text-[#C8A977]">
            HKUST(GZ) UCUG 2603 · {lang === 'zh' ? '内置经典研究案例' : 'BUILT-IN CASE STUDY'}
          </div>
          <button
            type="button"
            onClick={onBackToLab}
            className="px-3 py-1.5 rounded-md bg-[#0E1013] border border-white/10 hover:border-[#C8A977] text-xs text-[#F2F1EE] flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{lang === 'zh' ? '返回通用 Music Lab' : 'Back to Music Lab'}</span>
          </button>
        </div>

        <div>
          <h1 className="font-editorial text-3xl sm:text-5xl text-[#F2F1EE]">
            {lang === 'zh'
              ? '旋律有国籍吗？—— 一条旋律，三首歌曲，两种文化'
              : 'Does a Melody Have a Nationality? — One Melody, Three Songs, Two Cultures'}
          </h1>
          <p className="text-xs sm:text-sm text-[#9CA3AF] mt-2 max-w-3xl leading-relaxed">
            {lang === 'zh'
              ? '预计算课程研究档案：以近藤真彦《夕焼けの歌》(1989.02)、陈慧娴《千千闕歌》(1989.07) 与梅艳芳《夕陽之歌》(1989.09) 为例，区分声学相似性与历史版权改编事实，考察东亚流行音乐本土化与文化原真性。'
              : 'Precomputed UCUG 2603 dossier comparing Masahiko Kondo’s Yūyake no Uta, Priscilla Chan’s 千千闕歌, and Anita Mui’s 夕陽之歌—explicitly separating acoustic similarity from documented historical licensing.'}
          </p>
        </div>

        {/* Pairwise Comparison Switch */}
        <div className="flex flex-wrap items-center gap-2 pt-2">
          <span className="text-xs text-[#9CA3AF] mr-1">
            {lang === 'zh' ? '焦点对照组合：' : 'Comparison Focus:'}
          </span>
          {[
            { id: 'jp-pc' as const, label: '夕焼けの歌 (JP) ↔ 千千闕歌 (PC)' },
            { id: 'jp-am' as const, label: '夕焼けの歌 (JP) ↔ 夕陽之歌 (AM)' },
            { id: 'pc-am' as const, label: '千千闕歌 (PC) ↔ 夕陽之歌 (AM)' },
          ].map((pair) => (
            <button
              key={pair.id}
              type="button"
              onClick={() => setActivePair(pair.id)}
              className={`px-3 py-1.5 rounded-md text-xs border transition-colors ${
                activePair === pair.id
                  ? 'bg-[#232830] border-[#C8A977] text-[#F2F1EE]'
                  : 'bg-[#0E1013] border-white/10 text-[#9CA3AF]'
              }`}
            >
              {pair.label}
            </button>
          ))}
        </div>
      </div>

      {/* Collapsible Scholarly Modules reusing Lab Components */}
      {[
        {
          id: 'genealogy' as const,
          titleEn: 'Historical Lineage, 1980s HK–Japan Industry & Adaptation Evidence',
          titleZh: '历史改编关系与 1980 年代日港唱片工业档案',
          node: <GenealogyChapter />,
        },
        {
          id: 'listening' as const,
          titleEn: 'Three-Version Comparative Player, Layer Matrix & Multi-Track Stems',
          titleZh: '三版本分层对照聆听与五轨音频工作站',
          node: <ListeningLabChapter />,
        },
        {
          id: 'forensics' as const,
          titleEn: 'Quantitative Forensics, Cantonese Chao Tone–Melody Alignment & Lyrics',
          titleZh: '量化音乐指纹、粤语五度声调协音与平行歌词分析',
          node: <ForensicsChapter />,
        },
        {
          id: 'reconstruction' as const,
          titleEn: 'Cross-Version Reconstruction Experiment (JP Instrumental + PC Vocals)',
          titleZh: '跨版本重构实验（日本原版伴奏 + 陈慧娴粤语人声）',
          node: <ReconstructionChapter />,
        },
        {
          id: 'research' as const,
          titleEn: 'Musical Authenticity (Hoi Yan Yau), Listener Survey, Bibliography & Team Roles',
          titleZh: '文化原真性讨论（丘凯茵）、盲听调查、学术文献与双人贡献说明',
          node: <ResearchChapter />,
        },
      ].map((sec) => {
        const isOpen = openDossiers[sec.id];
        return (
          <div key={sec.id} className="studio-surface overflow-hidden">
            <button
              type="button"
              onClick={() => toggle(sec.id)}
              className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-white/3 transition-colors"
            >
              <span className="text-sm sm:text-base font-medium text-[#F2F1EE]">
                {lang === 'zh' ? sec.titleZh : sec.titleEn}
              </span>
              {isOpen ? (
                <ChevronDown className="w-4 h-4 text-[#C8A977]" />
              ) : (
                <ChevronRight className="w-4 h-4 text-[#9CA3AF]" />
              )}
            </button>
            {isOpen && <div className="px-6 pb-8 pt-2 hairline-t">{sec.node}</div>}
          </div>
        );
      })}
    </div>
  );
};
