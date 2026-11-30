import React, { useState } from 'react';
import { X, KeyRound, Trash2, CheckCircle2, AlertTriangle } from 'lucide-react';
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
      setStatusMsg(lang === 'zh' ? 'DeepSeek API Key 已安全保存至后端本地环境变量。' : 'DeepSeek API key saved securely to backend .env.local.');
      onRefreshHealth();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to save key');
    } finally {
      setSaving(false);
    }
  };

  const handleCleanup = async () => {
    await api.cleanupStorage();
    setStatusMsg(lang === 'zh' ? '已清理临时上传文件与分析缓存。' : 'Temporary tracks and cache cleared.');
    onStorageCleaned();
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-md bg-[#15181D] h-full border-l border-white/10 p-6 overflow-y-auto flex flex-col justify-between space-y-6">
        <div className="space-y-6">
          <div className="flex items-center justify-between pb-4 hairline-b">
            <h2 className="text-lg font-medium text-[#F2F1EE]">
              {lang === 'zh' ? '实验室设置与引擎状态' : 'Lab Settings & Engine Status'}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-[#9CA3AF] hover:text-[#F2F1EE] hover:bg-white/5"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Backend Capabilities */}
          <div className="space-y-2.5">
            <div className="text-xs font-medium text-[#9CA3AF]">
              {lang === 'zh' ? 'Python FastAPI 后端组件检测' : 'Backend Audio & MIR Capabilities'}
            </div>
            <div className="studio-inset p-3.5 space-y-2 text-xs">
              {!health ? (
                <div className="flex items-center gap-2 text-[#D4894A]">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    {lang === 'zh'
                      ? '未连接到 FastAPI 后端 (http://127.0.0.1:8000)。请先运行后端服务。'
                      : 'Backend offline. Start FastAPI with uvicorn backend.main:app --port 8000.'}
                  </span>
                </div>
              ) : (
                <>
                  <div className="flex justify-between">
                    <span className="text-[#9CA3AF]">FFmpeg Audio I/O</span>
                    <span className={health.ffmpegAvailable ? 'text-[#5AA382]' : 'text-[#D4894A]'}>
                      {health.ffmpegAvailable ? 'Ready' : 'Missing'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9CA3AF]">Demucs Stem Separation</span>
                    <span className={health.demucsAvailable ? 'text-[#5AA382]' : 'text-[#9CA3AF]'}>
                      {health.demucsAvailable ? `Ready (${health.computeDevice.toUpperCase()})` : 'Not installed (optional)'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9CA3AF]">Local Whisper ASR</span>
                    <span className={health.whisperAvailable ? 'text-[#5AA382]' : 'text-[#9CA3AF]'}>
                      {health.whisperAvailable ? 'Ready' : 'Not installed (optional)'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9CA3AF]">Rubber Band Time-Stretch</span>
                    <span className={health.rubberbandAvailable ? 'text-[#5AA382]' : 'text-[#9CA3AF]'}>
                      {health.rubberbandAvailable ? 'Ready' : 'Librosa fallback'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9CA3AF]">DeepSeek API</span>
                    <span className={health.deepseekConfigured ? 'text-[#5AA382]' : 'text-[#9CA3AF]'}>
                      {health.deepseekConfigured ? `Configured (${health.deepseekModel})` : 'Not configured'}
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* DeepSeek Configuration */}
          <form onSubmit={handleSaveKey} className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-medium text-[#C8A977]">
              <KeyRound className="w-3.5 h-3.5" />
              <span>{lang === 'zh' ? 'DeepSeek API 安全配置（仅存后端）' : 'DeepSeek API (Stored Backend-Only)'}</span>
            </div>
            <p className="text-xs text-[#9CA3AF] leading-relaxed">
              {lang === 'zh'
                ? 'Key 仅保存在本地 backend/.env.local，绝不写入前端代码。不配置时所有音频分析功能仍可完整运行。'
                : 'Saved exclusively in backend/.env.local and never exposed to browser JS. All MIR features run without an API key.'}
            </p>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="sk-..."
              className="w-full px-3 py-2 text-xs bg-[#0E1013] border border-white/10 rounded-md text-[#F2F1EE] focus:outline-none focus:border-[#C8A977]"
            />
            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="deepseek-chat"
              className="w-full px-3 py-2 text-xs bg-[#0E1013] border border-white/10 rounded-md text-[#F2F1EE] focus:outline-none focus:border-[#C8A977]"
            />
            <button
              type="submit"
              disabled={saving || !health}
              className="w-full py-2 rounded-md bg-[#C8A977] text-[#0E1013] text-xs font-medium hover:bg-[#d6b98b] disabled:opacity-40 transition-colors"
            >
              {saving ? 'Saving...' : lang === 'zh' ? '保存至后端配置' : 'Save Backend Key'}
            </button>
          </form>

          {statusMsg && (
            <div className="p-3 rounded-md bg-[#5AA382]/15 text-[#8FC5AF] text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{statusMsg}</span>
            </div>
          )}
        </div>

        {/* Cleanup */}
        <div className="pt-4 hairline-t">
          <button
            type="button"
            onClick={handleCleanup}
            disabled={!health}
            className="w-full py-2 px-3 rounded-md border border-white/10 hover:border-[#D4894A] text-xs text-[#9CA3AF] hover:text-[#D4894A] flex items-center justify-center gap-2 transition-colors disabled:opacity-40"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{lang === 'zh' ? '清理临时音频与缓存文件' : 'Clear Uploaded Audio & Analysis Cache'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
