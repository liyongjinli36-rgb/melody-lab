import React from 'react';
import { MonitorPlay, Languages } from 'lucide-react';
import { ChapterId } from '@/types/music';
import { useI18n } from '@/i18n/I18nContext';

interface Props {
  activeChapter: ChapterId;
  onSelectChapter: (c: ChapterId) => void;
  presentationMode: boolean;
  onTogglePresentation: () => void;
}

const CHAPTER_ORDER: ChapterId[] = [
  'prologue',
  'genealogy',
  'listening',
  'forensics',
  'reconstruction',
  'research',
];

export const TopNav: React.FC<Props> = ({
  activeChapter,
  onSelectChapter,
  presentationMode,
  onTogglePresentation,
}) => {
  const { t, toggleLang } = useI18n();

  return (
    <header className="sticky top-0 z-40 bg-[#101214]/95 backdrop-blur-sm hairline-b">
      <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-8">
        {/* Top Metadata Strip */}
        <div className="flex items-center justify-between py-2 hairline-b text-[11px] font-mono-tabular text-[#969DA5]">
          <div className="flex items-center gap-3 truncate">
            <span className="text-[#C2A478] tracking-[0.12em]">MELODY / IDENTITY</span>
            <span className="hidden sm:inline text-[#30353B]">|</span>
            <span className="hidden sm:inline truncate">{t.courseTag}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden xl:inline text-[#676E77] mr-2">
              {t.nav.shortcutsHint}
            </span>
            <button
              type="button"
              onClick={toggleLang}
              className="flex items-center gap-1.5 px-2.5 py-1 border border-[#30353B] hover:border-[#C2A478] text-[#F0EFEB] transition-colors rounded-[2px]"
            >
              <Languages className="w-3.5 h-3.5 text-[#C2A478]" />
              <span>{t.nav.langSwitch}</span>
            </button>
            <button
              type="button"
              onClick={onTogglePresentation}
              className={`flex items-center gap-1.5 px-2.5 py-1 border transition-colors rounded-[2px] ${
                presentationMode
                  ? 'border-[#C2A478] bg-[#C2A478]/15 text-[#C2A478]'
                  : 'border-[#30353B] hover:border-[#454C55] text-[#969DA5] hover:text-[#F0EFEB]'
              }`}
            >
              <MonitorPlay className="w-3.5 h-3.5" />
              <span>{presentationMode ? t.nav.exitPresentation : t.nav.presentation}</span>
            </button>
          </div>
        </div>

        {/* Numbered 01–06 Chapter Navigation */}
        <nav
          aria-label="Primary chapters"
          className="flex items-center overflow-x-auto no-scrollbar gap-1 py-2"
        >
          {CHAPTER_ORDER.map((id) => {
            const active = activeChapter === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectChapter(id)}
                className={`px-3 py-1.5 text-xs font-mono-tabular whitespace-nowrap transition-colors border-b-2 ${
                  active
                    ? 'border-[#C2A478] text-[#F0EFEB] bg-[#191C20]'
                    : 'border-transparent text-[#969DA5] hover:text-[#F0EFEB] hover:bg-[#191C20]/60'
                }`}
              >
                {t.chapters[id]}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
};
