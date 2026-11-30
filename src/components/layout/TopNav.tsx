import React from 'react';
import { Disc3, Languages, MonitorPlay, Settings2 } from 'lucide-react';
import { AppView } from '@/types/lab';
import { useI18n } from '@/i18n/I18nContext';

interface Props {
  activeView: AppView;
  onSelectView: (v: AppView) => void;
  presentationMode: boolean;
  onTogglePresentation: () => void;
  onOpenSettings: () => void;
  backendOnline: boolean;
}

export const TopNav: React.FC<Props> = ({
  activeView,
  onSelectView,
  presentationMode,
  onTogglePresentation,
  onOpenSettings,
  backendOnline,
}) => {
  const { lang, toggleLang } = useI18n();

  return (
    <header className="sticky top-0 z-40 bg-[#0E1013]/92 backdrop-blur-md hairline-b">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
        {/* Brand + Two Primary Views */}
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-full bg-[#C8A977]/15 border border-[#C8A977]/40 flex items-center justify-center">
              <Disc3 className="w-4 h-4 text-[#C8A977]" />
            </div>
            <div className="leading-tight">
              <div className="text-sm font-medium tracking-tight text-[#F2F1EE]">
                Melody Lab
              </div>
              <div className="hidden sm:block text-[10px] text-[#6B7280]">
                {lang === 'zh' ? '通用双歌曲音乐分析工作台' : 'Dual-Song Music Analysis Studio'}
              </div>
            </div>
          </div>

          <nav aria-label="Primary" className="flex items-center bg-[#15181D] p-0.5 rounded-lg border border-white/8">
            <button
              type="button"
              onClick={() => onSelectView('lab')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                activeView === 'lab'
                  ? 'bg-[#232830] text-[#F2F1EE]'
                  : 'text-[#9CA3AF] hover:text-[#F2F1EE]'
              }`}
            >
              {lang === 'zh' ? 'Music Lab 分析台' : 'Music Lab'}
            </button>
            <button
              type="button"
              onClick={() => onSelectView('case_study')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                activeView === 'case_study'
                  ? 'bg-[#232830] text-[#F2F1EE]'
                  : 'text-[#9CA3AF] hover:text-[#F2F1EE]'
              }`}
            >
              {lang === 'zh' ? 'Case Study 课程案例' : 'Case Study'}
            </button>
          </nav>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-2">
          <div
            className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] text-[#9CA3AF]"
            title={backendOnline ? 'FastAPI MIR Backend Connected' : 'Backend Offline (Start uvicorn)'}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                backendOnline ? 'bg-[#5AA382]' : 'bg-[#D4894A]'
              }`}
            />
            <span>{backendOnline ? 'MIR Engine Online' : 'MIR Offline'}</span>
          </div>

          <button
            type="button"
            onClick={toggleLang}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[#9CA3AF] hover:text-[#F2F1EE] rounded-md hover:bg-white/5 transition-colors"
          >
            <Languages className="w-3.5 h-3.5 text-[#C8A977]" />
            <span>{lang === 'zh' ? 'EN' : '中文'}</span>
          </button>

          <button
            type="button"
            onClick={onTogglePresentation}
            className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md transition-colors ${
              presentationMode
                ? 'bg-[#C8A977]/15 text-[#C8A977]'
                : 'text-[#9CA3AF] hover:text-[#F2F1EE] hover:bg-white/5'
            }`}
          >
            <MonitorPlay className="w-3.5 h-3.5" />
            <span>{lang === 'zh' ? '演示模式' : 'Present'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[#9CA3AF] hover:text-[#F2F1EE] bg-[#15181D] border border-white/8 hover:border-white/15 rounded-md transition-colors"
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{lang === 'zh' ? '设置' : 'Settings'}</span>
          </button>
        </div>
      </div>
    </header>
  );
};
