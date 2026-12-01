import React, { useState } from 'react';
import { Search, ExternalLink, BookOpen, Database, Globe, Sparkles, Send, CheckCircle2 } from 'lucide-react';
import timelineCaseData from '@data/research/timeline.json';
import cultureCaseData from '@data/research/culture.json';
import archiveCaseData from '@data/references/archive.json';
import {
  AIInterpretResponse,
  DiscoveryResult,
  EvidenceTier,
  PaperCategory,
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
  const [paperFilter, setPaperFilter] = useState<PaperCategory | 'all'>('all');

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

          {/* Music Genealogy Graph SVG */}
          {discovery.genealogyGraph && discovery.genealogyGraph.nodes.length > 0 && (
            <div className="studio-surface p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-medium text-[#F2F1EE]">
                    {lang === 'zh' ? '音乐作品谱系与关联图谱 (Music Genealogy Graph)' : 'Music Genealogy & Relationship Graph'}
                  </h4>
                  <p className="text-[11px] text-[#9CA3AF]">
                    {lang === 'zh'
                      ? '实线表示来自 MusicBrainz 的已登记作品/词曲作者关系；虚线表示尚未找到历史佐证的声学配对。'
                      : 'Solid links come from MusicBrainz work/creator records; dashed links show unverified acoustic pairings (similarity ≠ historical derivation).'}
                  </p>
                </div>
              </div>
              <div className="studio-inset p-3 overflow-x-auto">
                <svg viewBox="0 0 820 190" className="w-full min-w-[540px] h-44">
                  {(() => {
                    const nodes = discovery.genealogyGraph!.nodes.slice(0, 12);
                    const edges = discovery.genealogyGraph!.edges;
                    const coords: Record<string, { x: number; y: number }> = {};
                    const trks = nodes.filter((n) => n.kind === 'track');
                    const works = nodes.filter((n) => n.kind === 'work');
                    const creators = nodes.filter((n) => n.kind === 'creator');

                    trks.forEach((n, i) => {
                      coords[n.id] = { x: 115, y: i === 0 ? 48 : 138 };
                    });
                    works.forEach((n, i) => {
                      coords[n.id] = { x: 400, y: 34 + i * Math.min(46, 125 / Math.max(1, works.length)) };
                    });
                    creators.forEach((n, i) => {
                      coords[n.id] = { x: 690, y: 34 + i * Math.min(46, 125 / Math.max(1, creators.length)) };
                    });

                    return (
                      <>
                        {edges.map((e, idx) => {
                          const p0 = coords[e.source];
                          const p1 = coords[e.target];
                          if (!p0 || !p1) return null;
                          return (
                            <g key={idx}>
                              <line
                                x1={p0.x}
                                y1={p0.y}
                                x2={p1.x}
                                y2={p1.y}
                                stroke={e.verified ? '#5AA382' : '#D4894A'}
                                strokeWidth={e.verified ? 1.6 : 1.3}
                                strokeDasharray={e.verified ? undefined : '4 3'}
                                strokeOpacity={0.75}
                              />
                              <text
                                x={(p0.x + p1.x) / 2}
                                y={(p0.y + p1.y) / 2 - 4}
                                textAnchor="middle"
                                fill={e.verified ? '#8FC5AF' : '#D4894A'}
                                fontSize="8"
                              >
                                {e.relation}
                              </text>
                            </g>
                          );
                        })}
                        {nodes.map((n) => {
                          const p = coords[n.id];
                          if (!p) return null;
                          const color =
                            n.kind === 'track' ? '#5D93C4' : n.kind === 'work' ? '#C8A977' : '#5AA382';
                          return (
                            <g key={n.id}>
                              <rect
                                x={p.x - 86}
                                y={p.y - 14}
                                width={172}
                                height={28}
                                rx={6}
                                fill="#14171C"
                                stroke={color}
                                strokeWidth={1.2}
                              />
                              <text x={p.x} y={p.y + 3} textAnchor="middle" fill="#F2F1EE" fontSize="9.5">
                                {n.label.length > 24 ? `${n.label.slice(0, 22)}…` : n.label}
                              </text>
                            </g>
                          );
                        })}
                      </>
                    );
                  })()}
                </svg>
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

          {/* OpenAlex + Crossref Academic Literature (5-Category Verified Classification) */}
          <div className="studio-surface p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-medium text-[#F2F1EE]">
                <BookOpen className="w-4 h-4 text-[#C8A977]" />
                <span>{lang === 'zh' ? '学术文献与证据分级检索 (OpenAlex & Crossref)' : 'Categorized Academic Literature (OpenAlex & Crossref)'}</span>
              </div>
              <div className="flex flex-wrap gap-1 text-[10px]">
                {(
                  [
                    ['all', lang === 'zh' ? '全部' : 'All'],
                    ['direct_evidence', lang === 'zh' ? '直接提及曲目' : 'Direct Evidence'],
                    ['musical_research', lang === 'zh' ? '音乐理论分析' : 'Musical Research'],
                    ['cultural_context', lang === 'zh' ? '文化语境' : 'Cultural Context'],
                    ['industry_context', lang === 'zh' ? '产业研究' : 'Industry Context'],
                    ['related_reading', lang === 'zh' ? '延伸阅读' : 'Related Reading'],
                  ] as const
                ).map(([cat, lbl]) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setPaperFilter(cat)}
                    className={`px-2 py-0.5 rounded border ${
                      paperFilter === cat
                        ? 'border-[#C8A977]/60 bg-[#C8A977]/15 text-[#C8A977]'
                        : 'border-white/10 text-[#9CA3AF]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {discovery.academicPapers
                .filter((p) => paperFilter === 'all' || (p.category ?? 'related_reading') === paperFilter)
                .map((p, idx) => {
                  const catLabel: Record<PaperCategory, string> = {
                    direct_evidence: lang === 'zh' ? '直接证据' : 'Direct Evidence',
                    musical_research: lang === 'zh' ? '音乐理论研究' : 'Musical Research',
                    cultural_context: lang === 'zh' ? '文化背景' : 'Cultural Context',
                    industry_context: lang === 'zh' ? '产业研究' : 'Industry Context',
                    related_reading: lang === 'zh' ? '延伸阅读' : 'Related Reading',
                  };
                  const catKey = (p.category ?? 'related_reading') as PaperCategory;
                  return (
                    <article key={idx} className="studio-inset p-3.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {renderTierBadge(p.evidenceTier)}
                          <span className="px-1.5 py-0.5 rounded bg-white/6 text-[#9CA3AF] text-[10px]">
                            {catLabel[catKey]}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono-tabular text-[#6B7280]">
                          {p.source} {p.year ? `· ${p.year}` : ''} {p.openAccess ? '· OA' : ''}
                        </span>
                      </div>
                      <h4 className="text-xs font-medium text-[#F2F1EE] leading-snug">{p.title}</h4>
                      <div className="text-[11px] text-[#9CA3AF]">
                        {p.authors.join(', ')}{p.venue ? ` — ${p.venue}` : ''}
                      </div>
                      {p.abstract && (
                        <p className="text-[11px] text-[#6B7280] line-clamp-3 leading-relaxed">{p.abstract}</p>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px]">
                        <span className={p.directlyMentionsTrack ? 'text-[#8FC5AF]' : 'text-[#6B7280]'}>
                          {p.directlyMentionsTrack
                            ? lang === 'zh' ? '✓ 标题/摘要提及当前歌曲 · 全文待核实' : '✓ Mentions Track · Verify full text'
                            : lang === 'zh' ? '背景文献（未直接提及本曲 · 仅读摘要）' : 'General context (abstract only · verify)'}
                        </span>
                        <div className="flex items-center gap-2 ml-auto">
                          {p.doi && <span className="font-mono-tabular text-[#6B7280]">DOI: {p.doi}</span>}
                          {p.url && (
                            <a href={p.url} target="_blank" rel="noreferrer" className="text-[#C8A977] hover:underline flex items-center gap-1">
                              Open <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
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
                  ? '严格按六段结构输出：Key Findings / Musical Explanation / Professional Analysis / Historical Connections / Cultural Interpretation / Uncertainties。'
                  : '6 structured sections separating Key Findings, Musical/Pro Analysis, Historical Links, Cultural Context, and Uncertainties.'}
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
            <option value="research_questions">{lang === 'zh' ? '提出跨文化比较音乐学研究问题' : 'Propose Comparative Musicology Research Questions'}</option>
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
          <div className="studio-inset p-4 space-y-3 text-xs leading-relaxed text-[#F2F1EE]/90">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {renderTierBadge('ai_interpretation')}
              {aiResult.validatedCitations && aiResult.validatedCitations.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {aiResult.validatedCitations.map((cit) => (
                    <span
                      key={cit.id}
                      className="px-2 py-0.5 rounded bg-[#5AA382]/15 border border-[#5AA382]/35 text-[10px] text-[#8FC5AF]"
                      title={cit.label}
                    >
                      [{cit.id}] {cit.label.slice(0, 32)}
                    </span>
                  ))}
                </div>
              )}
            </div>
            {aiResult.status === 'ok' ? (
              <div className="whitespace-pre-wrap">{aiResult.content}</div>
            ) : (
              <div className="text-[#D4894A]">{aiResult.message}</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
