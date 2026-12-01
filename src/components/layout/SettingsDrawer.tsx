import React, { useState } from 'react';
import { X, KeyRound, Trash2, CheckCircle2, AlertTriangle, Globe } from 'lucide-react';
import { BackendHealth } from '@/types/lab';
import { api } from '@/api/client';
import { useI18n } from '@/i18n/I18nContext';

interface Props {
  open: boolean;
  onClose: () => void;
  health: BackendHealth | null;
  onRefreshHealth: () => void;
  onStorageCleaned: () => void;
}

export const SettingsDrawer: React.FC<Props> = ({
  open,
  onClose,
  health,
  onRefreshHealth,
  onStorageCleaned,
}) => {
  const { lang } = useI18n();
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState(health?.deepseekModel || 'deepseek-chat');
  const [searchProvider, setSearchProvider] = useState<'tavily' | 'brave' | ''>(
    health?.webSearchProvider === 'tavily' || health?.webSearchProvider === 'brave'
      ? health.webSearchProvider
      : ''
  );
  const [searchKey, setSearchKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  if (!open) return null;

  const handleSaveKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      await api.saveDeepSeekSettings({ apiKey, model });
      setApiKey('');
      setStatusMsg(
        lang === 'zh'
          ? 'DeepSeek API Key 已安全保存至后端 backend/.env.local。'
          : 'DeepSeek API key saved securely to backend .env.local.'
      );
      onRefreshHealth();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to save key');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      await api.saveSearchSettings({ provider: searchProvider, apiKey: searchKey });
      setSearchKey('');
      setStatusMsg(
        lang === 'zh'
          ? '网页检索 API 配置已保存（未配置时 MusicBrainz 与学术库仍可独立检索）。'
          : 'Web Search API settings saved.'
      );
      onRefreshHealth();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to save search key');
    } finally {
      setSaving(false);
    }
  };

  const handleCleanup = async () => {
    await api.cleanupStorage();
    setStatusMsg(lang === 'zh' ? '已清理临时音频与分析缓存。' : 'Temporary tracks and cache cleared.');
    onStorageCleaned();
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-md bg-[#15181D] h-full border-l border-white/10 p-6 overflow-y-auto flex flex-col justify-between space-y-6">
        <div className="space-y-6">
          <div className="flex items-center justify-between pb-4 hairline-b">
            <h2 className="text-lg font-medium text-[#F2F1EE]">
              {lang === 'zh' ? '引擎状态与 API 设置' : 'Engine Status & API Settings'}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-[#9CA3AF] hover:text-[#F2F1EE] hover:bg-white/5"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-[#9CA3AF]">
              {lang === 'zh' ? '后端音频与 MIR 组件' : 'Backend MIR Engine Capabilities'}
            </div>
            <div className="studio-inset p-3.5 space-y-2 text-xs">
              {!health ? (
                <div className="flex items-center gap-2 text-[#D4894A]">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    {lang === 'zh'
                      ? '未连接到 FastAPI 后端 (port 8000)。请运行 npm start。'
                      : 'Backend offline. Run npm start to connect.'}
                  </span>
                </div>
              ) : (
                <>
                  <div className="flex justify-between">
                    <span className="text-[#9CA3AF]">MIR Version</span>
                    <span className="text-[#F2F1EE] font-mono-tabular">v{health.analysisVersion}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9CA3AF]">FFmpeg Audio I/O</span>
                    <span className={health.ffmpegAvailable ? 'text-[#5AA382]' : 'text-[#D4894A]'}>
                      {health.ffmpegAvailable ? 'Ready' : 'Missing'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9CA3AF]">Demucs (htdemucs)</span>
                    <span className={health.demucsAvailable ? 'text-[#5AA382]' : 'text-[#9CA3AF]'}>
                      {health.demucsAvailable ? `Ready (${health.computeDevice.toUpperCase()})` : 'Optional'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9CA3AF]">MusicBrainz + OpenAlex + Crossref</span>
                    <span className="text-[#5AA382]">Built-in</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9CA3AF]">DeepSeek AI</span>
                    <span className={health.deepseekConfigured ? 'text-[#5AA382]' : 'text-[#9CA3AF]'}>
                      {health.deepseekConfigured ? `Configured (${health.deepseekModel})` : 'Not configured'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9CA3AF]">Web Search Provider</span>
                    <span className={health.webSearchProvider && health.webSearchProvider !== 'none' ? 'text-[#5AA382]' : 'text-[#9CA3AF]'}>
                      {health.webSearchProvider && health.webSearchProvider !== 'none' ? health.webSearchProvider : 'None (optional)'}
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* DeepSeek Config */}
          <form onSubmit={handleSaveKey} className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-medium text-[#C8A977]">
              <KeyRound className="w-3.5 h-3.5" />
              <span>{lang === 'zh' ? 'DeepSeek API（仅存后端）' : 'DeepSeek API (Backend-Only)'}</span>
            </div>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="sk-..."
              className="w-full px-3 py-2 text-xs bg-[#0E1013] border border-white/10 rounded-md text-[#F2F1EE]"
            />
            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="deepseek-chat"
              className="w-full px-3 py-2 text-xs bg-[#0E1013] border border-white/10 rounded-md text-[#F2F1EE]"
            />
            <button
              type="submit"
              disabled={saving || !health}
              className="w-full py-2 rounded-md bg-[#C8A977] text-[#0E1013] text-xs font-medium hover:bg-[#d6b98b] disabled:opacity-40"
            >
              {lang === 'zh' ? '保存 DeepSeek 配置' : 'Save DeepSeek Key'}
            </button>
          </form>

          {/* Optional Web Search Provider */}
          <form onSubmit={handleSaveSearch} className="space-y-2.5 pt-2 hairline-t">
            <div className="flex items-center gap-2 text-xs font-medium text-[#9CA3AF]">
              <Globe className="w-3.5 h-3.5 text-[#C8A977]" />
              <span>{lang === 'zh' ? '可选网页检索 API (Tavily / Brave)' : 'Optional Web Search API (Tavily / Brave)'}</span>
            </div>
            <select
              value={searchProvider}
              onChange={(e) => setSearchProvider(e.target.value as 'tavily' | 'brave' | '')}
              className="w-full px-3 py-2 text-xs bg-[#0E1013] border border-white/10 rounded-md text-[#F2F1EE]"
            >
              <option value="">None (MusicBrainz + Academic DBs only)</option>
              <option value="tavily">Tavily Search API</option>
              <option value="brave">Brave Web Search API</option>
            </select>
            <input
              type="password"
              value={searchKey}
              onChange={(e) => setSearchKey(e.target.value)}
              placeholder="Search API key..."
              className="w-full px-3 py-2 text-xs bg-[#0E1013] border border-white/10 rounded-md text-[#F2F1EE]"
            />
            <button
              type="submit"
              disabled={saving || !health}
              className="w-full py-2 rounded-md bg-[#1D2128] border border-white/10 text-[#F2F1EE] text-xs hover:bg-[#232830] disabled:opacity-40"
            >
              {lang === 'zh' ? '保存检索配置' : 'Save Search Settings'}
            </button>
          </form>

          {statusMsg && (
            <div className="p-3 rounded-md bg-[#5AA382]/15 text-[#8FC5AF] text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{statusMsg}</span>
            </div>
          )}
        </div>

        <div className="pt-4 hairline-t">
          <button
            type="button"
            onClick={handleCleanup}
            disabled={!health}
            className="w-full py-2 px-3 rounded-md border border-white/10 hover:border-[#D4894A] text-xs text-[#9CA3AF] hover:text-[#D4894A] flex items-center justify-center gap-2 disabled:opacity-40"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{lang === 'zh' ? '清理临时上传文件与缓存' : 'Clear Uploaded Audio & Cache'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
