import React, { useState } from 'react';
import { Search, ExternalLink, BookOpen, Database, Globe, Sparkles, Send, CheckCircle2 } from 'lucide-react';
import timelineCaseData from '@data/research/timeline.json';
import cultureCaseData from '@data/research/culture.json';
import archiveCaseData from '@data/references/archive.json';
import {
  AIInterpretResponse,
  DiscoveryResult,
  EvidenceTier,
  ResearchMode,
  TrackSlot,
  UploadedTrack,
} from '@/types/lab';
import { api } from '@/api/client';
import { useI18n } from '@/i18n/I18nContext';

interface Props {
  tracks: Partial<Record<TrackSlot, UploadedTrack>>;
  discovery: DiscoveryResult | null;
  onDiscoveryLoaded: (d: DiscoveryResult) => void;
  deepseekConfigured: boolean;
  onOpenSettings: () => void;
  researchMode: ResearchMode;
  exampleLoaded: boolean;
}

const TIER_META: Record<EvidenceTier, { en: string; zh: string; cls: string }> = {
  verified_historical_record: {
    en: 'Verified Historical / Academic Source',
    zh: '已核实历史/学术文献',
    cls: 'bg-[#5AA382]/15 text-[#8FC5AF] border-[#5AA382]/40',
  },
  music_database_record: {
    en: 'Music Database Record',
    zh: '音乐数据库档案',
    cls: 'bg-[#5D93C4]/15 text-[#91B5D1] border-[#5D93C4]/40',
  },
  acoustic_analysis_finding: {
    en: 'Acoustic Analysis Finding',
    zh: '音频量化分析发现',
    cls: 'bg-[#C8A977]/15 text-[#C8A977] border-[#C8A977]/40',
  },
  unverified_hypothesis: {
    en: 'Web / Unverified Source',
    zh: '网页资料 / 待核实',
    cls: 'bg-[#D4894A]/15 text-[#D4894A] border-[#D4894A]/40',
  },
  ai_interpretation: {
    en: 'AI Interpretation / Hypothesis',
    zh: 'AI 阐释 / 研究假设',
    cls: 'bg-white/10 text-[#9CA3AF] border-white/15',
  },
};

export const HistorySourcesTab: React.FC<Props> = ({
  tracks,
  discovery,
  onDiscoveryLoaded,
  deepseekConfigured,
  onOpenSettings,
  researchMode,
  exampleLoaded,
}) => {
  const { lang } = useI18n();
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // RAG DeepSeek state
  const [task, setTask] = useState<'compare_songs' | 'explain_features' | 'translate_lyrics' | 'compare_themes' | 'research_questions'>('compare_songs');
  const [audienceMode, setAudienceMode] = useState<'general' | 'researcher'>(
    researchMode === 'advanced' ? 'researcher' : 'general'
  );
  const [prompt, setPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<AIInterpretResponse | null>(null);

  const trkA = tracks.A;
  const trkB = tracks.B;
  if (!trkA) return null;

  const handleRunDiscovery = async (forceRefresh = false) => {
    setSearching(true);
    setSearchError(null);
    try {
      const res = await api.runDiscovery(trkA.trackId, trkB?.trackId, forceRefresh);
      onDiscoveryLoaded(res);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Discovery search failed');
    } finally {
      setSearching(false);
    }
  };

  const handleRunAI = async (e: React.FormEvent) => {
    e.preventDefault();
    setAiLoading(true);
    try {
      const res = await api.aiInterpret({
        trackAId: trkA.trackId,
        trackBId: trkB?.trackId,
        task,
        targetLanguage: lang,
        audienceMode,
        customPrompt: prompt.trim() || undefined,
      });
      setAiResult(res);
    } catch (err) {
      setAiResult({
        status: 'error',
        provider: 'deepseek',
        model: 'deepseek-chat',
        content: '',
        message: err instanceof Error ? err.message : 'AI request failed',
      });
    } finally {
      setAiLoading(false);
    }
  };

  const renderTierBadge = (tier: EvidenceTier) => {
    const m = TIER_META[tier];
    return (
      <span className={`inline-flex px-2 py-0.5 rounded text-[10px] border ${m.cls}`}>
        {lang === 'zh' ? m.zh : m.en}
      </span>
    );
  };

  return (
    <div className="space-y-8">
      {/* Discovery Trigger Header */}
      <div className="studio-surface p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-medium text-[#F2F1EE]">
            {lang === 'zh'
              ? '自动音乐数据库与学术文献检索 (MusicBrainz · OpenAlex · Crossref)'
              : 'Automated Music Genealogy & Academic Literature Discovery'}
          </h3>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            {lang === 'zh'
              ? '严格区分“已有数据库/历史文献记录”与“音频信号相似度”；找不到条目仅代表未收录，不直接认定无关系。'
              : 'Explicitly separates documented database/scholarly provenance from acoustic similarity.'}
          </p>
        </div>

        <button
          type="button"
          disabled={searching}
          onClick={() => void handleRunDiscovery(Boolean(discovery))}
          className="px-4 py-2 rounded-md bg-[#C8A977] text-[#0E1013] text-xs font-medium hover:bg-[#d6b98b] disabled:opacity-40 flex items-center gap-2"
        >
          <Search className="w-3.5 h-3.5" />
          <span>
            {searching
              ? lang === 'zh'
                ? '正在检索数据库与论文...'
                : 'Searching Databases & Papers...'
              : discovery
                ? lang === 'zh'
                  ? '刷新历史与文献检索'
                  : 'Refresh Discovery'
                : lang === 'zh'
                  ? '检索创作谱系与学术文献'
                  : 'Discover History & Literature'}
          </span>
        </button>
      </div>

      {searchError && (
        <div className="p-3 rounded bg-[#D4894A]/15 text-xs text-[#D4894A]">{searchError}</div>
      )}

      {/* MusicBrainz & Academic Papers Results */}
      {discovery && (
        <div className="space-y-6">
          {/* Shared Work Evidence */}
          {discovery.musicbrainz.sharedWorkEvidence.length > 0 && (
            <div className="p-4 rounded-lg bg-[#5AA382]/12 border border-[#5AA382]/40 flex items-start gap-2.5 text-xs text-[#F2F1EE]">
              <CheckCircle2 className="w-4 h-4 text-[#5AA382] shrink-0 mt-0.5" />
              <div>
                <div className="font-medium text-[#8FC5AF] mb-1">
                  {lang === 'zh' ? 'MusicBrainz 检测到作品改编/同源关系' : 'Documented MusicBrainz Work Link'}
                </div>
                {discovery.musicbrainz.sharedWorkEvidence.map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
              </div>
            </div>
          )}

          {/* MusicBrainz Track A & Track B Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              { label: `Track A · ${trkA.title}`, mb: discovery.musicbrainz.trackA },
              ...(trkB && discovery.musicbrainz.trackB
                ? [{ label: `Track B · ${trkB.title}`, mb: discovery.musicbrainz.trackB }]
                : []),
            ].map(({ label, mb }) => (
              <div key={label} className="studio-surface p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#F2F1EE] flex items-center gap-1.5">
                    <Database className="w-3.5 h-3.5 text-[#5D93C4]" />
                    {label}
                  </span>
                  {renderTierBadge('music_database_record')}
                </div>
                <p className="text-[11px] text-[#9CA3AF]">{mb.note}</p>

                {mb.recordings.map((rec) => (
                  <div key={rec.mbid} className="studio-inset p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-[#F2F1EE]">{rec.title}</span>
                      {rec.url && (
                        <a href={rec.url} target="_blank" rel="noreferrer" className="text-[#C8A977] hover:underline flex items-center gap-1 text-[11px]">
                          MB <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                    <div className="text-[#9CA3AF]">{rec.artist} {rec.date ? `· ${rec.date}` : ''}</div>
                    {rec.release && <div className="text-[11px] text-[#6B7280]">{rec.release}</div>}
                  </div>
                ))}

                {mb.works.map((w) => (
                  <div key={w.mbid} className="studio-inset p-3 text-xs space-y-1.5">
                    <div className="text-[#C8A977] font-medium">Work: {w.title}</div>
                    {w.creators.length > 0 && (
                      <div className="text-[11px] text-[#9CA3AF]">
                        {w.creators.map((c) => `${c.role}: ${c.name}`).join(' · ')}
                      </div>
                    )}
                    {w.relatedWorks.length > 0 && (
                      <div className="text-[11px] text-[#8FC5AF]">
                        Related Works: {w.relatedWorks.map((rw) => `${rw.title} (${rw.relation})`).join(', ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>

          {/* OpenAlex + Crossref Academic Literature */}
          <div className="studio-surface p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-medium text-[#F2F1EE]">
                <BookOpen className="w-4 h-4 text-[#C8A977]" />
                <span>{lang === 'zh' ? '学术文献检索结果 (OpenAlex & Crossref)' : 'Academic Literature (OpenAlex & Crossref)'}</span>
              </div>
              <span className="text-xs text-[#9CA3AF]">{discovery.academicPapers.length} papers</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {discovery.academicPapers.map((p, idx) => (
                <article key={idx} className="studio-inset p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    {renderTierBadge(p.evidenceTier)}
                    <span className="text-[10px] font-mono-tabular text-[#6B7280]">
                      {p.source} {p.year ? `· ${p.year}` : ''} {p.openAccess ? '· Open Access' : ''}
                    </span>
                  </div>
                  <h4 className="text-xs font-medium text-[#F2F1EE] leading-snug">{p.title}</h4>
                  <div className="text-[11px] text-[#9CA3AF]">
                    {p.authors.join(', ')}{p.venue ? ` — ${p.venue}` : ''}
                  </div>
                  {p.abstract && (
                    <p className="text-[11px] text-[#6B7280] line-clamp-3 leading-relaxed">{p.abstract}</p>
                  )}
                  <div className="flex items-center justify-between pt-1 text-[11px]">
                    {p.doi && <span className="font-mono-tabular text-[#6B7280]">DOI: {p.doi}</span>}
                    {p.url && (
                      <a href={p.url} target="_blank" rel="noreferrer" className="text-[#C8A977] hover:underline flex items-center gap-1 ml-auto">
                        Open Source <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </div>

          {/* Optional Web Search Results */}
          {discovery.webSearch.results.length > 0 && (
            <div className="studio-surface p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium text-[#F2F1EE]">
                <Globe className="w-4 h-4 text-[#D4894A]" />
                <span>{lang === 'zh' ? '网页补充资料（需人工核验）' : 'Web Sources (Requires Manual Verification)'}</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {discovery.webSearch.results.map((w, idx) => (
                  <div key={idx} className="studio-inset p-3 space-y-1.5 text-xs">
                    {renderTierBadge(w.evidenceTier)}
                    <a href={w.url} target="_blank" rel="noreferrer" className="block font-medium text-[#F2F1EE] hover:text-[#C8A977]">
                      {w.title}
                    </a>
                    <p className="text-[11px] text-[#9CA3AF]">{w.snippet}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Built-in UCUG 2603 Historical & Cultural Context (when 1989 Case Study is loaded) */}
      {exampleLoaded && (
        <div className="studio-surface p-5 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 hairline-b">
            <div>
              <h3 className="text-base font-medium text-[#F2F1EE]">
                {lang === 'zh'
                  ? 'UCUG 2603 课程内置档案：1989 日港跨国改编史与文化原真性研究'
                  : 'UCUG 2603 Archival Dossier: 1989 Japan–HK Adaptation & Cultural Authenticity'}
              </h3>
              <p className="text-xs text-[#9CA3AF]">
                {lang === 'zh'
                  ? '基于唱片档案、丘凯茵 (Hoi Yan Yau) 翻唱研究文献与双人项目分工。'
                  : 'Grounded in label discographies, Hoi Yan Yau’s authenticity scholarship, and course bibliography.'}
              </p>
            </div>
            {renderTierBadge('verified_historical_record')}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {cultureCaseData.essays.map((essay) => (
              <article key={essay.id} className="studio-inset p-4 space-y-2">
                <div className="text-[10px] font-mono-tabular text-[#C8A977]">
                  {lang === 'zh' ? essay.tagZh : essay.tagEn}
                </div>
                <h4 className="text-sm font-medium text-[#F2F1EE]">
                  {lang === 'zh' ? essay.titleZh : essay.titleEn}
                </h4>
                <p className="text-xs text-[#9CA3AF] leading-relaxed">
                  {lang === 'zh' ? essay.bodyZh : essay.bodyEn}
                </p>
              </article>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {timelineCaseData.events.map((ev, idx) => (
              <div key={idx} className="studio-inset p-3.5 space-y-1.5 text-xs">
                <div className="font-mono-tabular text-[11px] text-[#C8A977]">{ev.year}</div>
                <div className="font-medium text-[#F2F1EE]">{lang === 'zh' ? ev.titleZh : ev.titleEn}</div>
                <p className="text-[11px] text-[#9CA3AF] leading-relaxed">{lang === 'zh' ? ev.bodyZh : ev.bodyEn}</p>
                <div className="text-[10px] text-[#6B7280] pt-1">Source: {ev.source}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 hairline-t text-xs">
            <div className="space-y-2">
              <div className="font-medium text-[#C8A977]">
                {lang === 'zh' ? '核心学术参考文献' : 'Core Course Bibliography'}
              </div>
              {archiveCaseData.bibliography.map((b) => (
                <div key={b.id} className="studio-inset p-2.5 text-[11px] text-[#9CA3AF]">
                  <div className="text-[#F2F1EE]">{b.citation}</div>
                  <div className="mt-0.5">{lang === 'zh' ? b.roleZh : b.roleEn}</div>
                </div>
              ))}
            </div>
            <div className="space-y-2">
              <div className="font-medium text-[#C8A977]">
                {lang === 'zh' ? '双人团队贡献说明' : 'Two-Member Team Contributions'}
              </div>
              {archiveCaseData.teamContributions.map((m, idx) => (
                <div key={idx} className="studio-inset p-2.5 text-[11px] text-[#9CA3AF] space-y-1">
                  <div className="text-[#F2F1EE] font-medium">{lang === 'zh' ? m.memberZh : m.memberEn}</div>
                  {(lang === 'zh' ? m.itemsZh : m.itemsEn).map((it) => (
                    <div key={it}>· {it}</div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* RAG-Grounded DeepSeek Research Assistant */}
      <div className="studio-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#C8A977]" />
            <div>
              <h3 className="text-sm font-medium text-[#F2F1EE]">
                {lang === 'zh'
                  ? 'DeepSeek RAG 音乐学研究助手（严格基于实测数据与检索文献）'
                  : 'DeepSeek RAG Research Assistant (Evidence-Grounded)'}
              </h3>
              <p className="text-[11px] text-[#9CA3AF]">
                {lang === 'zh'
                  ? '严格分为五部分：Observed Evidence / Musical Interpretation / Historical Context / Cultural Interpretation / Uncertainties。'
                  : 'Outputs 5 structured sections separating observed evidence, interpretations, and uncertainties.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex bg-[#0E1013] p-0.5 rounded-md text-[11px]">
              <button
                type="button"
                onClick={() => setAudienceMode('general')}
                className={`px-2.5 py-1 rounded ${audienceMode === 'general' ? 'bg-[#232830] text-[#F2F1EE]' : 'text-[#9CA3AF]'}`}
              >
                {lang === 'zh' ? '简明解释' : 'General'}
              </button>
              <button
                type="button"
                onClick={() => setAudienceMode('researcher')}
                className={`px-2.5 py-1 rounded ${audienceMode === 'researcher' ? 'bg-[#232830] text-[#F2F1EE]' : 'text-[#9CA3AF]'}`}
              >
                {lang === 'zh' ? '学术研究' : 'Researcher'}
              </button>
            </div>

            {!deepseekConfigured && (
              <button type="button" onClick={onOpenSettings} className="text-xs text-[#C8A977] hover:underline">
                {lang === 'zh' ? '配置 API Key' : 'Set API Key'}
              </button>
            )}
          </div>
        </div>

        <form onSubmit={handleRunAI} className="flex flex-col sm:flex-row gap-2.5">
          <select
            value={task}
            onChange={(e) => setTask(e.target.value as typeof task)}
            className="bg-[#0E1013] border border-white/10 rounded-md px-3 py-2 text-xs text-[#F2F1EE]"
          >
            <option value="compare_songs">{lang === 'zh' ? '综合阐释两首歌的音乐与历史联系' : 'Synthesize Musical & Historical Findings'}</option>
            <option value="explain_features">{lang === 'zh' ? '解读旋律、和弦与对齐数据' : 'Explain Aligned Melody & Harmony'}</option>
            <option value="translate_lyrics">{lang === 'zh' ? '翻译并解析已导入歌词' : 'Translate & Gloss Lyrics'}</option>
            <option value="compare_themes">{lang === 'zh' ? '比较跨语言歌词主题与叙事' : 'Compare Lyrical Themes & Narrative'}</option>
            <option value="research_questions">{lang === 'zh' ? '提出东亚文化研究问题' : 'Propose Research Questions'}</option>
          </select>

          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={lang === 'zh' ? '可选补充问题...' : 'Optional research question...'}
            className="flex-1 bg-[#0E1013] border border-white/10 rounded-md px-3 py-2 text-xs text-[#F2F1EE]"
          />

          <button
            type="submit"
            disabled={aiLoading}
            className="px-4 py-2 rounded-md bg-[#1D2128] hover:bg-[#232830] border border-white/10 text-xs text-[#F2F1EE] flex items-center justify-center gap-1.5 shrink-0"
          >
            <Send className="w-3.5 h-3.5 text-[#C8A977]" />
            <span>{aiLoading ? (lang === 'zh' ? '生成中...' : 'Thinking...') : lang === 'zh' ? '生成研究阐释' : 'Interpret'}</span>
          </button>
        </form>

        {aiResult && (
          <div className="studio-inset p-4 space-y-2 text-xs leading-relaxed whitespace-pre-wrap text-[#F2F1EE]/90">
            <div>{renderTierBadge('ai_interpretation')}</div>
            {aiResult.status === 'ok' ? (
              <div>{aiResult.content}</div>
            ) : (
              <div className="text-[#D4894A]">{aiResult.message}</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
