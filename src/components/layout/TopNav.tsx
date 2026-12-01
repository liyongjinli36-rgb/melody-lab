import React from 'react';
import { Disc3, Languages, MonitorPlay, Settings2, BookOpen } from 'lucide-react';
import { ResearchMode } from '@/types/lab';
import { useI18n } from '@/i18n/I18nContext';

interface Props {
  researchMode: ResearchMode;
  onToggleResearchMode: () => void;
  presentationMode: boolean;
  onTogglePresentation: () => void;
  onLoadExample: () => void;
  exampleLoaded: boolean;
  onOpenSettings: () => void;
  backendOnline: boolean;
}

export const TopNav: React.FC<Props> = ({
  researchMode,
  onToggleResearchMode,
  presentationMode,
  onTogglePresentation,
  onLoadExample,
  exampleLoaded,
  onOpenSettings,
  backendOnline,
}) => {
  const { lang, toggleLang } = useI18n();

  return (
    <header className="sticky top-0 z-40 bg-[#0E1013]/94 backdrop-blur-md hairline-b">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-3">
        {/* Left: Brand + Load 1989 Case Study */}
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-full bg-[#C8A977]/15 border border-[#C8A977]/40 flex items-center justify-center">
              <Disc3 className="w-4 h-4 text-[#C8A977]" />
            </div>
            <div className="leading-tight">
              <div className="text-sm font-medium tracking-tight text-[#F2F1EE]">
                Melody Lab
              </div>
              <div className="hidden sm:block text-[10px] text-[#6B7280]">
                {lang === 'zh' ? '跨文化音乐本体与溯源工作台' : 'Cross-Cultural Music Analysis Studio'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onLoadExample}
            className={`px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 border transition-colors ${
              exampleLoaded
                ? 'bg-[#C8A977]/15 border-[#C8A977]/50 text-[#C8A977]'
                : 'bg-[#15181D] border-white/10 hover:border-[#C8A977]/50 text-[#F2F1EE]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 text-[#C8A977]" />
            <span>{lang === 'zh' ? 'Load Example · 1989课程案例' : 'Load Example (1989 Case)'}</span>
          </button>
        </div>

        {/* Right: Basic/Advanced, EN/中文, Presentation, Settings */}
        <div className="flex items-center gap-2">
          <div
            className="hidden xl:flex items-center gap-1.5 px-2 py-1 text-[11px] text-[#9CA3AF]"
            title={backendOnline ? 'FastAPI MIR Engine Online' : 'Backend Offline'}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${backendOnline ? 'bg-[#5AA382]' : 'bg-[#D4894A]'}`} />
            <span>{backendOnline ? 'MIR Online' : 'MIR Offline'}</span>
          </div>

          <button
            type="button"
            onClick={onToggleResearchMode}
            className="px-2.5 py-1.5 rounded-md text-xs bg-[#15181D] border border-white/10 hover:border-white/25 text-[#F2F1EE] transition-colors"
            title={lang === 'zh' ? '切换普通解读模式与专业研究模式' : 'Toggle Basic vs Advanced Research Mode'}
          >
            {researchMode === 'basic'
              ? lang === 'zh'
                ? '模式：简洁解读'
                : 'Mode: Basic'
              : lang === 'zh'
                ? '模式：专业研究'
                : 'Mode: Advanced'}
          </button>

          <button
            type="button"
            onClick={toggleLang}
            className="flex items-center gap-1 px-2.5 py-1.5 text-xs text-[#9CA3AF] hover:text-[#F2F1EE] rounded-md hover:bg-white/5 transition-colors"
          >
            <Languages className="w-3.5 h-3.5 text-[#C8A977]" />
            <span>{lang === 'zh' ? 'EN' : '中文'}</span>
          </button>

          <button
            type="button"
            onClick={onTogglePresentation}
            className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md transition-colors ${
              presentationMode
                ? 'bg-[#C8A977]/20 text-[#C8A977]'
                : 'text-[#9CA3AF] hover:text-[#F2F1EE] hover:bg-white/5'
            }`}
          >
            <MonitorPlay className="w-3.5 h-3.5" />
            <span>{lang === 'zh' ? '课堂演示' : 'Present'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[#9CA3AF] hover:text-[#F2F1EE] bg-[#15181D] border border-white/10 rounded-md transition-colors"
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{lang === 'zh' ? '设置' : 'Settings'}</span>
          </button>
        </div>
      </div>
    </header>
  );
};
