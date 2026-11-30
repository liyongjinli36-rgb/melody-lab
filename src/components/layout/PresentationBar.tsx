import React from 'react';
import { ChapterId } from '@/types/music';
import { useI18n } from '@/i18n/I18nContext';
import { Maximize2, Minimize2 } from 'lucide-react';

interface Props {
  activeChapter: ChapterId;
  onSelectChapter: (c: ChapterId) => void;
  onExit: () => void;
}

export const PresentationBar: React.FC<Props> = ({
  activeChapter,
  onSelectChapter,
  onExit,
}) => {
  const { t } = useI18n();
  const [isFullscreen, setIsFullscreen] = React.useState(false);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // Fullscreen denied or unsupported
    }
  };

  return (
    <div className="bg-[#191C20] hairline-b border-[#C2A478]/40">
      <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 overflow-x-auto">
          <span className="font-mono-tabular text-[10px] uppercase tracking-[0.12em] text-[#C2A478] shrink-0">
            {t.presentation.cueLabel}
          </span>
          <div className="flex items-center gap-1.5">
            {t.presentation.cues.map((cue) => {
              const active = activeChapter === cue.chapter;
              return (
                <button
                  key={cue.id}
                  type="button"
                  title={cue.note}
                  onClick={() => onSelectChapter(cue.chapter)}
                  className={`px-2.5 py-1 text-[11px] font-mono-tabular border rounded-[2px] whitespace-nowrap transition-colors ${
                    active
                      ? 'border-[#C2A478] bg-[#C2A478]/20 text-[#F0EFEB]'
                      : 'border-[#30353B] text-[#969DA5] hover:text-[#F0EFEB]'
                  }`}
                >
                  {cue.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleFullscreen}
            className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-mono-tabular border border-[#30353B] text-[#969DA5] hover:text-[#F0EFEB]"
          >
            {isFullscreen ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
            <span>{isFullscreen ? 'Exit FS' : 'Fullscreen'}</span>
          </button>
          <button
            type="button"
            onClick={onExit}
            className="px-2.5 py-1 text-[11px] font-mono-tabular border border-[#30353B] text-[#C2A478] hover:border-[#C2A478]"
          >
            {t.nav.exitPresentation}
          </button>
        </div>
      </div>
    </div>
  );
};
