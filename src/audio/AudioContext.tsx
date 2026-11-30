import React, { createContext, useContext, useEffect, useState } from 'react';
import { audioEngine, EngineSnapshot } from './AudioEngine';

interface AudioContextValue {
  engine: typeof audioEngine;
  state: EngineSnapshot;
}

const AudioReactContext = createContext<AudioContextValue | null>(null);

export const AudioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<EngineSnapshot>(audioEngine.state);

  useEffect(() => {
    const unsub = audioEngine.subscribe(() => {
      setState({ ...audioEngine.state });
    });
    void audioEngine.preloadWaveform('jp', 'full', true);
    return unsub;
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        void audioEngine.togglePlayPause();
      } else if (e.key === '1') {
        void audioEngine.playSingle('jp', audioEngine.state.activeLayer, audioEngine.state.currentTime);
      } else if (e.key === '2') {
        void audioEngine.playSingle('pc', audioEngine.state.activeLayer, audioEngine.state.currentTime);
      } else if (e.key === '3') {
        void audioEngine.playSingle('am', audioEngine.state.activeLayer, audioEngine.state.currentTime);
      } else if (e.key.toLowerCase() === 'l') {
        audioEngine.toggleLoop();
      } else if (e.key === 'ArrowLeft') {
        audioEngine.seek(Math.max(0, audioEngine.state.currentTime - 2));
      } else if (e.key === 'ArrowRight') {
        audioEngine.seek(Math.min(audioEngine.state.duration, audioEngine.state.currentTime + 2));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <AudioReactContext.Provider value={{ engine: audioEngine, state }}>
      {children}
    </AudioReactContext.Provider>
  );
};

export const useAudio = (): AudioContextValue => {
  const ctx = useContext(AudioReactContext);
  if (!ctx) throw new Error('useAudio must be used within AudioProvider');
  return ctx;
};
