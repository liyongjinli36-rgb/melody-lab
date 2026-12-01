import React, { useCallback, useEffect, useState } from 'react';
import { AudioProvider } from '@/audio/AudioContext';
import { I18nProvider } from '@/i18n/I18nContext';
import { BackendHealth, ResearchMode } from '@/types/lab';
import { api } from '@/api/client';
import { TopNav } from '@/components/layout/TopNav';
import { GlobalPlayerBar } from '@/components/layout/GlobalPlayerBar';
import { SettingsDrawer } from '@/components/layout/SettingsDrawer';
import { MusicLabView } from '@/views/MusicLabView';

const StudioShell: React.FC = () => {
  const [researchMode, setResearchMode] = useState<ResearchMode>('basic');
  const [presentationMode, setPresentationMode] = useState(false);
  const [exampleLoaded, setExampleLoaded] = useState(false);
  const [loadExampleSignal, setLoadExampleSignal] = useState(0);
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
        researchMode={researchMode}
        onToggleResearchMode={() =>
          setResearchMode((m) => (m === 'basic' ? 'advanced' : 'basic'))
        }
        presentationMode={presentationMode}
        onTogglePresentation={() => setPresentationMode((v) => !v)}
        onLoadExample={() => {
          setExampleLoaded(true);
          setLoadExampleSignal((s) => s + 1);
        }}
        exampleLoaded={exampleLoaded}
        onOpenSettings={() => setSettingsOpen(true)}
        backendOnline={Boolean(health)}
      />

      {presentationMode && (
        <div className="bg-[#15181D] hairline-b px-4 sm:px-6 lg:px-8 py-2 text-xs flex items-center justify-between max-w-[1440px] mx-auto">
          <span className="text-[#C8A977] font-medium">
            CLASSROOM PRESENTATION MODE · UCUG 2603 (8 MIN DUAL-PRESENTER)
          </span>
          <span className="text-[#9CA3AF]">
            Focus: 1. Upload/Real MP3s → 2. Aligned Phrases → 3. Melody & Chords → 4. History & Authenticity → 5. Audio Studio
          </span>
        </div>
      )}

      <main className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-7">
        <MusicLabView
          backendOnline={Boolean(health)}
          deepseekConfigured={Boolean(health?.deepseekConfigured)}
          onOpenSettings={() => setSettingsOpen(true)}
          researchMode={researchMode}
          exampleLoaded={exampleLoaded}
          loadExampleSignal={loadExampleSignal}
          clearSignal={clearSignal}
        />
      </main>

      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        health={health}
        onRefreshHealth={() => void refreshHealth()}
        onStorageCleaned={() => {
          setExampleLoaded(false);
          setClearSignal((c) => c + 1);
        }}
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
