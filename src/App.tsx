import React, { useCallback, useEffect, useState } from 'react';
import { AudioProvider } from '@/audio/AudioContext';
import { I18nProvider } from '@/i18n/I18nContext';
import { AppView, BackendHealth } from '@/types/lab';
import { api } from '@/api/client';
import { TopNav } from '@/components/layout/TopNav';
import { GlobalPlayerBar } from '@/components/layout/GlobalPlayerBar';
import { SettingsDrawer } from '@/components/layout/SettingsDrawer';
import { MusicLabView } from '@/views/MusicLabView';
import { CaseStudyView } from '@/views/CaseStudyView';

const StudioShell: React.FC = () => {
  const [activeView, setActiveView] = useState<AppView>('lab');
  const [presentationMode, setPresentationMode] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [health, setHealth] = useState<BackendHealth | null>(null);
  const [clearSignal, setClearSignal] = useState(0);

  const refreshHealth = useCallback(async () => {
    try {
      const h = await api.getHealth();
      setHealth(h);
    } catch {
      setHealth(null);
    }
  }, []);

  useEffect(() => {
    void refreshHealth();
  }, [refreshHealth]);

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
      } else if (e.key === 'Escape') {
        if (settingsOpen) setSettingsOpen(false);
        else if (presentationMode) setPresentationMode(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [presentationMode, settingsOpen]);

  return (
    <div className="min-h-screen bg-[#0E1013] text-[#F2F1EE] pb-28">
      <TopNav
        activeView={activeView}
        onSelectView={setActiveView}
        presentationMode={presentationMode}
        onTogglePresentation={() => setPresentationMode((v) => !v)}
        onOpenSettings={() => setSettingsOpen(true)}
        backendOnline={Boolean(health)}
      />

      <main className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-7">
        <div className={activeView === 'lab' ? 'block' : 'hidden'}>
          <MusicLabView
            backendOnline={Boolean(health)}
            deepseekConfigured={Boolean(health?.deepseekConfigured)}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenCaseStudy={() => setActiveView('case_study')}
            clearSignal={clearSignal}
          />
        </div>
        <div className={activeView === 'case_study' ? 'block' : 'hidden'}>
          <CaseStudyView onBackToLab={() => setActiveView('lab')} />
        </div>
      </main>

      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        health={health}
        onRefreshHealth={() => void refreshHealth()}
        onStorageCleaned={() => setClearSignal((c) => c + 1)}
      />

      <GlobalPlayerBar />
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <I18nProvider>
      <AudioProvider>
        <StudioShell />
      </AudioProvider>
    </I18nProvider>
  );
};

export default App;
