import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { AudioProvider } from '@/audio/AudioContext';
import { I18nProvider, useI18n } from '@/i18n/I18nContext';
import { ChapterId } from '@/types/music';
import { TopNav } from '@/components/layout/TopNav';
import { PresentationBar } from '@/components/layout/PresentationBar';
import { GlobalPlayerBar } from '@/components/layout/GlobalPlayerBar';
import { PrologueChapter } from '@/chapters/PrologueChapter';
import { GenealogyChapter } from '@/chapters/GenealogyChapter';
import { ListeningLabChapter } from '@/chapters/ListeningLabChapter';
import { ForensicsChapter } from '@/chapters/ForensicsChapter';
import { ReconstructionChapter } from '@/chapters/ReconstructionChapter';
import { ResearchChapter } from '@/chapters/ResearchChapter';

const CHAPTERS: ChapterId[] = [
  'prologue',
  'genealogy',
  'listening',
  'forensics',
  'reconstruction',
  'research',
];

const LabShell: React.FC = () => {
  const { t, lang } = useI18n();
  const [activeChapter, setActiveChapter] = useState<ChapterId>('prologue');
  const [presentationMode, setPresentationMode] = useState(false);

  useEffect(() => {
    document.body.classList.toggle('presentation-mode', presentationMode);
    return () => document.body.classList.remove('presentation-mode');
  }, [presentationMode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.key.toLowerCase() === 'p') {
        setPresentationMode((v) => !v);
      } else if (e.key === 'Escape' && presentationMode) {
        setPresentationMode(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [presentationMode]);

  const navigateChapter = (c: ChapterId) => {
    setActiveChapter(c);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const currentIdx = CHAPTERS.indexOf(activeChapter);
  const prevChapter = currentIdx > 0 ? CHAPTERS[currentIdx - 1] : null;
  const nextChapter = currentIdx < CHAPTERS.length - 1 ? CHAPTERS[currentIdx + 1] : null;

  return (
    <div className="min-h-screen bg-[#101214] text-[#F0EFEB] pb-28">
      <TopNav
        activeChapter={activeChapter}
        onSelectChapter={navigateChapter}
        presentationMode={presentationMode}
        onTogglePresentation={() => setPresentationMode((v) => !v)}
      />

      {presentationMode && (
        <PresentationBar
          activeChapter={activeChapter}
          onSelectChapter={navigateChapter}
          onExit={() => setPresentationMode(false)}
        />
      )}

      <main className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        {activeChapter === 'prologue' && <PrologueChapter onNavigate={navigateChapter} />}
        {activeChapter === 'genealogy' && <GenealogyChapter />}
        {activeChapter === 'listening' && <ListeningLabChapter />}
        {activeChapter === 'forensics' && <ForensicsChapter />}
        {activeChapter === 'reconstruction' && <ReconstructionChapter />}
        {activeChapter === 'research' && <ResearchChapter />}

        {/* Sequential Narrative Footer */}
        <div className="mt-14 pt-6 hairline-t flex items-center justify-between gap-4">
          {prevChapter ? (
            <button
              type="button"
              onClick={() => navigateChapter(prevChapter)}
              className="flex items-center gap-2 px-4 py-2.5 bg-[#191C20] hairline-border hover:border-[#C2A478] text-xs font-mono-tabular text-[#F0EFEB]"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#C2A478]" />
              <span>{t.chapters[prevChapter]}</span>
            </button>
          ) : (
            <div />
          )}

          <div className="hidden md:block font-mono-tabular text-[10px] text-[#676E77] text-center">
            {t.player.sourceBadgeNote}
          </div>

          {nextChapter ? (
            <button
              type="button"
              onClick={() => navigateChapter(nextChapter)}
              className="flex items-center gap-2 px-4 py-2.5 bg-[#191C20] hairline-border hover:border-[#C2A478] text-xs font-mono-tabular text-[#F0EFEB]"
            >
              <span>
                {lang === 'zh' ? '下一章：' : 'Next: '}
                {t.chapters[nextChapter]}
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-[#C2A478]" />
            </button>
          ) : (
            <div />
          )}
        </div>
      </main>

      <GlobalPlayerBar />
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <I18nProvider>
      <AudioProvider>
        <LabShell />
      </AudioProvider>
    </I18nProvider>
  );
};

export default App;
