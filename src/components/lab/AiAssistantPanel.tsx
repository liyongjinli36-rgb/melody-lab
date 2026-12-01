import React, { useState } from 'react';
import { Sparkles, Send } from 'lucide-react';
import { AIInterpretResponse, TrackSlot, UploadedTrack } from '@/types/lab';
import { api } from '@/api/client';
import { useI18n } from '@/i18n/I18nContext';

interface Props {
  tracks: Partial<Record<TrackSlot, UploadedTrack>>;
  deepseekConfigured: boolean;
  onOpenSettings: () => void;
}

export const AiAssistantPanel: React.FC<Props> = ({
  tracks,
  deepseekConfigured,
  onOpenSettings,
}) => {
  const { lang } = useI18n();
  const [task, setTask] = useState<'compare_songs' | 'explain_features' | 'translate_lyrics' | 'compare_themes' | 'research_questions'>('compare_songs');
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AIInterpretResponse | null>(null);

  if (!tracks.A) return null;

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await api.aiInterpret({
        trackAId: tracks.A!.trackId,
        trackBId: tracks.B?.trackId,
        task,
        targetLanguage: lang,
        audienceMode: 'general',
        customPrompt: prompt.trim() || undefined,
      });
      setResult(res);
    } catch (err) {
      setResult({
        status: 'error',
        provider: 'deepseek',
        model: 'deepseek-chat',
        content: '',
        message: err instanceof Error ? err.message : 'Request failed',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="studio-surface p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#C8A977]" />
          <h3 className="text-sm font-medium text-[#F2F1EE]">
            {lang === 'zh' ? 'DeepSeek AI 音乐学辅助阐释（基于实测 JSON 证据）' : 'DeepSeek Research Assistant (Grounded in Python MIR JSON)'}
          </h3>
        </div>
        {!deepseekConfigured && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="text-xs text-[#C8A977] hover:underline"
          >
            {lang === 'zh' ? '配置 DeepSeek API Key' : 'Configure DeepSeek API Key'}
          </button>
        )}
      </div>

      <form onSubmit={handleRun} className="flex flex-col sm:flex-row gap-2.5">
        <select
          value={task}
          onChange={(e) => setTask(e.target.value as typeof task)}
          className="bg-[#0E1013] border border-white/10 rounded-md px-3 py-2 text-xs text-[#F2F1EE]"
        >
          <option value="compare_songs">{lang === 'zh' ? '比较两首歌的实测音乐特征' : 'Compare Observed Musical Features'}</option>
          <option value="explain_features">{lang === 'zh' ? '解读单曲声学与和声特征' : 'Explain Acoustic & Harmonic Evidence'}</option>
          <option value="translate_lyrics">{lang === 'zh' ? '翻译并解析已导入歌词' : 'Translate & Gloss Lyrics'}</option>
          <option value="compare_themes">{lang === 'zh' ? '跨语种歌词主题与情感比较' : 'Compare Lyrical Themes & Affect'}</option>
          <option value="research_questions">{lang === 'zh' ? '提出东亚音乐文化研究问题' : 'Generate Research Questions'}</option>
        </select>

        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={
            lang === 'zh'
              ? '可选：输入具体问题（AI 将严格区分事实证据、推测与不确定项）'
              : 'Optional question (AI separates observed facts, hypotheses, and uncertainties)'
          }
          className="flex-1 bg-[#0E1013] border border-white/10 rounded-md px-3 py-2 text-xs text-[#F2F1EE] focus:outline-none focus:border-[#C8A977]"
        />

        <button
          type="submit"
          disabled={loading}
          className="px-4 py-2 rounded-md bg-[#1D2128] hover:bg-[#232830] border border-white/10 text-xs text-[#F2F1EE] flex items-center justify-center gap-1.5 shrink-0"
        >
          <Send className="w-3.5 h-3.5 text-[#C8A977]" />
          <span>{loading ? (lang === 'zh' ? '生成中...' : 'Thinking...') : lang === 'zh' ? '请求阐释' : 'Interpret'}</span>
        </button>
      </form>

      {result && (
        <div className="studio-inset p-4 text-xs leading-relaxed whitespace-pre-wrap text-[#F2F1EE]/90">
          {result.status === 'ok' ? (
            result.content
          ) : (
            <span className="text-[#D4894A]">{result.message}</span>
          )}
        </div>
      )}
    </section>
  );
};
