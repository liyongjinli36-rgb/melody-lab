import React, { useMemo, useState } from 'react';
import { Play, Download, RotateCcw, Eye, BookOpen } from 'lucide-react';
import experimentData from '@data/research/experiment.json';
import cultureData from '@data/research/culture.json';
import archiveData from '@data/references/archive.json';
import { useAudio } from '@/audio/AudioContext';
import { useI18n } from '@/i18n/I18nContext';
import { ExperimentResponse, SongId } from '@/types/music';
import { SectionHeader } from '@/components/common/SectionHeader';
import { ProvenanceBadge } from '@/components/common/ProvenanceBadge';

const STORAGE_KEY = 'melody_identity_experiment_v1';

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export const ResearchChapter: React.FC = () => {
  const { engine } = useAudio();
  const { lang, bi } = useI18n();

  const [responses, setResponses] = useState<ExperimentResponse[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as ExperimentResponse[]) : [];
    } catch {
      return [];
    }
  });

  const [showDemoPreview, setShowDemoPreview] = useState(false);

  // Randomized blind stimulus order per participant
  const [stimulusOrder, setStimulusOrder] = useState(() =>
    shuffleArray(experimentData.stimuli)
  );
  const [languageBg, setLanguageBg] = useState('Cantonese + Mandarin');
  const [familiarity, setFamiliarity] = useState<'none' | 'heard' | 'familiar'>('heard');
  const [draftRatings, setDraftRatings] = useState<
    Record<
      string,
      {
        perceivedOrigin: 'jp' | 'hk' | 'other' | 'unsure';
        emotion: 'nostalgic' | 'tender' | 'tragic' | 'resilient';
        confidence: number;
      }
    >
  >({});
  const [submittedBanner, setSubmittedBanner] = useState(false);

  const playStimulus = (stim: (typeof experimentData.stimuli)[number]) => {
    if (stim.layer === 'melody') {
      void engine.playSingle('shared', 'melody', 0, { alignedMode: true });
    } else if (stim.layer === 'reconstruction') {
      engine.updateReconConfig({
        instrumentalSongId: 'jp',
        vocalSongId: 'pc',
        abCompareOriginal: false,
        vocalMuted: false,
        instrumentalMuted: false,
      });
      void engine.playReconstruction(0);
    } else {
      void engine.playSingle(stim.songId as SongId, 'instrumental', 0, {
        alignedMode: true,
      });
    }
  };

  const handleSubmitResponse = (e: React.FormEvent) => {
    e.preventDefault();
    const ratings = stimulusOrder.map((stim) => {
      const r = draftRatings[stim.id] ?? {
        perceivedOrigin: 'unsure',
        emotion: 'nostalgic',
        confidence: 3,
      };
      return { stimulusId: stim.id, ...r };
    });

    const newEntry: ExperimentResponse = {
      id: `resp_${Date.now()}`,
      timestamp: new Date().toISOString(),
      stimulusOrder: stimulusOrder.map((s) => s.id),
      languageBg,
      familiarity,
      ratings,
    };

    const next = [...responses, newEntry];
    setResponses(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
    setDraftRatings({});
    setStimulusOrder(shuffleArray(experimentData.stimuli));
    setSubmittedBanner(true);
    setTimeout(() => setSubmittedBanner(false), 3500);
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(responses, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `melody_identity_survey_n${responses.length}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportCsv = () => {
    const rows = ['response_id,timestamp,language_bg,familiarity,stimulus_id,perceived_origin,emotion,confidence'];
    for (const resp of responses) {
      for (const r of resp.ratings) {
        rows.push(
          `${resp.id},${resp.timestamp},"${resp.languageBg}",${resp.familiarity},${r.stimulusId},${r.perceivedOrigin},${r.emotion},${r.confidence}`
        );
      }
    }
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `melody_identity_survey_n${responses.length}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const liveStats = useMemo(() => {
    if (responses.length === 0) return null;
    return experimentData.stimuli.map((stim) => {
      const allForStim = responses.flatMap((resp) =>
        resp.ratings.filter((r) => r.stimulusId === stim.id)
      );
      const n = Math.max(1, allForStim.length);
      const jpPct = Math.round((allForStim.filter((r) => r.perceivedOrigin === 'jp').length / n) * 100);
      const hkPct = Math.round((allForStim.filter((r) => r.perceivedOrigin === 'hk').length / n) * 100);
      const otherPct = Math.max(0, 100 - jpPct - hkPct);
      return {
        label: lang === 'zh' ? stim.labelZh : stim.labelEn,
        jpPct,
        hkPct,
        otherPct,
      };
    });
  }, [responses, lang]);

  return (
    <section className="space-y-12">
      <SectionHeader
        chapterNum="06"
        kicker="RESEARCH & CULTURE"
        title={lang === 'zh' ? '从文化借用到文化归属' : 'From Borrowing to Belonging'}
        subtitle={
          lang === 'zh'
            ? '匿名分层盲听调查、实证统计面板、东亚流行音乐文化理论阐释与完整学术文献档案。'
            : 'Anonymous multi-layer listening experiment, empirical findings, East Asian cultural interpretation, and academic archive.'
        }
        status={responses.length > 0 ? 'verified_local' : 'empty_waiting_collection'}
      />

      {/* 6.1 & 6.2 Listening Experiment + Empirical Findings */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Anonymous Listening Experiment */}
        <form
          onSubmit={handleSubmitResponse}
          className="lg:col-span-6 bg-[#191C20] hairline-border p-5 space-y-5"
        >
          <div className="flex items-center justify-between pb-3 hairline-b">
            <div>
              <h3 className="font-editorial text-2xl text-[#F0EFEB]">
                {lang === 'zh' ? '匿名分层盲听调查' : 'Anonymous Blind Listening Survey'}
              </h3>
              <p className="text-[11px] text-[#969DA5] mt-0.5">
                {lang === 'zh'
                  ? '音频刺激序列已随机打乱 · 本地匿名保存并支持导出'
                  : 'Randomized stimulus sequence · Anonymous local storage & export'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStimulusOrder(shuffleArray(experimentData.stimuli))}
              className="p-2 border border-[#30353B] text-[#969DA5] hover:text-[#F0EFEB]"
              title="Re-randomize Stimulus Order"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="font-mono-tabular text-[10px] uppercase text-[#969DA5]">
                {lang === 'zh' ? '受试者语言背景' : 'Language Background'}
              </span>
              <select
                value={languageBg}
                onChange={(e) => setLanguageBg(e.target.value)}
                className="w-full bg-[#101214] border border-[#30353B] px-2.5 py-2 text-[#F0EFEB]"
              >
                <option value="Cantonese + Mandarin">Cantonese + Mandarin</option>
                <option value="Mandarin (Non-Cantonese)">Mandarin (Non-Cantonese)</option>
                <option value="Japanese">Japanese</option>
                <option value="International / Other">International / Other</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-mono-tabular text-[10px] uppercase text-[#969DA5]">
                {lang === 'zh' ? '对原曲熟悉度' : 'Prior Familiarity'}
              </span>
              <select
                value={familiarity}
                onChange={(e) =>
                  setFamiliarity(e.target.value as 'none' | 'heard' | 'familiar')
                }
                className="w-full bg-[#101214] border border-[#30353B] px-2.5 py-2 text-[#F0EFEB]"
              >
                <option value="none">{lang === 'zh' ? '完全未听过' : 'Never heard'}</option>
                <option value="heard">{lang === 'zh' ? '隐约听过旋律' : 'Vaguely familiar'}</option>
                <option value="familiar">{lang === 'zh' ? '非常熟悉（知道歌名）' : 'Very familiar'}</option>
              </select>
            </label>
          </div>

          <div className="space-y-3">
            {stimulusOrder.map((stim, idx) => {
              const rating = draftRatings[stim.id] ?? {
                perceivedOrigin: 'unsure',
                emotion: 'nostalgic',
                confidence: 3,
              };
              return (
                <div key={stim.id} className="bg-[#101214] hairline-border p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-tabular text-xs text-[#F0EFEB]">
                      Trial #{idx + 1} · {lang === 'zh' ? stim.layer.toUpperCase() : stim.layer.toUpperCase()}
                    </span>
                    <button
                      type="button"
                      onClick={() => playStimulus(stim)}
                      className="px-2.5 py-1 border border-[#C2A478] text-[#C2A478] hover:bg-[#C2A478]/15 font-mono-tabular text-[11px] flex items-center gap-1.5"
                    >
                      <Play className="w-3 h-3" />
                      <span>{lang === 'zh' ? '播放盲听样本' : 'Play Stimulus'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                    <select
                      value={rating.perceivedOrigin}
                      onChange={(e) =>
                        setDraftRatings((prev) => ({
                          ...prev,
                          [stim.id]: {
                            ...rating,
                            perceivedOrigin: e.target.value as 'jp' | 'hk' | 'other' | 'unsure',
                          },
                        }))
                      }
                      className="bg-[#191C20] border border-[#30353B] px-2 py-1.5 text-[#F0EFEB]"
                    >
                      <option value="jp">{lang === 'zh' ? '感知来源：日本' : 'Origin: Japan'}</option>
                      <option value="hk">{lang === 'zh' ? '感知来源：香港' : 'Origin: Hong Kong'}</option>
                      <option value="other">{lang === 'zh' ? '感知来源：其他' : 'Origin: Other'}</option>
                      <option value="unsure">{lang === 'zh' ? '无法判断' : 'Unsure'}</option>
                    </select>

                    <select
                      value={rating.emotion}
                      onChange={(e) =>
                        setDraftRatings((prev) => ({
                          ...prev,
                          [stim.id]: {
                            ...rating,
                            emotion: e.target.value as
                              | 'nostalgic'
                              | 'tender'
                              | 'tragic'
                              | 'resilient',
                          },
                        }))
                      }
                      className="bg-[#191C20] border border-[#30353B] px-2 py-1.5 text-[#F0EFEB]"
                    >
                      <option value="nostalgic">{lang === 'zh' ? '情绪：怀旧' : 'Mood: Nostalgic'}</option>
                      <option value="tender">{lang === 'zh' ? '情绪：温柔惜别' : 'Mood: Tender'}</option>
                      <option value="tragic">{lang === 'zh' ? '情绪：悲壮宿命' : 'Mood: Tragic'}</option>
                      <option value="resilient">{lang === 'zh' ? '情绪：坚毅孤勇' : 'Mood: Resilient'}</option>
                    </select>

                    <select
                      value={rating.confidence}
                      onChange={(e) =>
                        setDraftRatings((prev) => ({
                          ...prev,
                          [stim.id]: {
                            ...rating,
                            confidence: Number(e.target.value),
                          },
                        }))
                      }
                      className="bg-[#191C20] border border-[#30353B] px-2 py-1.5 text-[#F0EFEB]"
                    >
                      {[1, 2, 3, 4, 5].map((c) => (
                        <option key={c} value={c}>
                          {lang === 'zh' ? `把握度 ${c}/5` : `Confidence ${c}/5`}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="submit"
              className="px-4 py-2 bg-[#C2A478] text-[#101214] font-mono-tabular text-xs font-medium hover:bg-[#d3b68b]"
            >
              {lang === 'zh' ? '提交并记录本份匿名问卷' : 'Submit Anonymous Response'}
            </button>
            {submittedBanner && (
              <span className="font-mono-tabular text-xs text-[#8FC5AF]">
                {lang === 'zh' ? '已记录至本地样本库' : 'Recorded to local dataset'}
              </span>
            )}
          </div>
        </form>

        {/* Empirical Findings Panel (Honest Empty State + Real Local + Optional Demo Preview) */}
        <div className="lg:col-span-6 bg-[#191C20] hairline-border p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 hairline-b">
            <div>
              <h3 className="font-editorial text-2xl text-[#F0EFEB]">
                {lang === 'zh' ? '实证研究发现' : 'Empirical Research Findings'}
              </h3>
              <div className="font-mono-tabular text-[11px] text-[#969DA5]">
                N = {responses.length} {lang === 'zh' ? '份真实采集样本' : 'collected local responses'}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {responses.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={exportJson}
                    className="px-2.5 py-1 border border-[#30353B] hover:border-[#C2A478] font-mono-tabular text-[11px] text-[#F0EFEB] flex items-center gap-1"
                  >
                    <Download className="w-3 h-3" /> JSON
                  </button>
                  <button
                    type="button"
                    onClick={exportCsv}
                    className="px-2.5 py-1 border border-[#30353B] hover:border-[#C2A478] font-mono-tabular text-[11px] text-[#F0EFEB] flex items-center gap-1"
                  >
                    <Download className="w-3 h-3" /> CSV
                  </button>
                </>
              )}
            </div>
          </div>

          {liveStats ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono-tabular text-[11px] text-[#8FC5AF]">
                  {lang === 'zh' ? '当前展示：真实提交汇总' : 'LIVE LOCAL COLLECTION'}
                </span>
                <ProvenanceBadge status="verified_local" />
              </div>
              {liveStats.map((row) => (
                <div key={row.label} className="bg-[#101214] hairline-border p-3 space-y-1.5">
                  <div className="text-xs text-[#F0EFEB]">{row.label}</div>
                  <div className="flex h-5 font-mono-tabular text-[10px]">
                    <div
                      style={{ width: `${row.jpPct}%` }}
                      className="bg-[#6189A8] flex items-center justify-center text-[#101214]"
                    >
                      {row.jpPct > 12 ? `JP ${row.jpPct}%` : ''}
                    </div>
                    <div
                      style={{ width: `${row.hkPct}%` }}
                      className="bg-[#56927A] flex items-center justify-center text-[#101214]"
                    >
                      {row.hkPct > 12 ? `HK ${row.hkPct}%` : ''}
                    </div>
                    <div
                      style={{ width: `${row.otherPct}%` }}
                      className="bg-[#30353B] flex items-center justify-center text-[#969DA5]"
                    >
                      {row.otherPct > 12 ? `? ${row.otherPct}%` : ''}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="bg-[#101214] hairline-border p-6 space-y-4">
              <div className="flex items-center justify-between">
                <span className="font-mono-tabular text-xs text-[#C2A478]">
                  {lang === 'zh' ? '等待真实调查数据 (N = 0)' : 'EMPTY STATE — AWAITING REAL SURVEY DATA (N = 0)'}
                </span>
                <ProvenanceBadge status="empty_waiting_collection" />
              </div>
              <p className="text-xs text-[#969DA5] leading-relaxed">
                {bi(experimentData.note)}
              </p>

              <button
                type="button"
                onClick={() => setShowDemoPreview((v) => !v)}
                className="px-3 py-1.5 border border-[#30353B] hover:border-[#C2A478] font-mono-tabular text-[11px] text-[#969DA5] hover:text-[#F0EFEB] flex items-center gap-1.5"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>
                  {showDemoPreview
                    ? lang === 'zh'
                      ? '隐藏界面演示样例'
                      : 'Hide UI Demo Preview'
                    : lang === 'zh'
                      ? '预览图表布局 (Demo Sample Only)'
                      : 'Preview Chart Layout (Demo Sample Only)'}
                </span>
              </button>

              {showDemoPreview && (
                <div className="pt-4 hairline-t space-y-3">
                  <div className="p-2 bg-[#C8844B]/15 border border-[#C8844B]/50 font-mono-tabular text-[10px] text-[#C8844B]">
                    {experimentData.demoPreviewDataset.warning} (n={experimentData.demoPreviewDataset.sampleSize})
                  </div>
                  {experimentData.demoPreviewDataset.culturalAttributionPct.map((row) => (
                    <div key={row.stimulus} className="space-y-1">
                      <div className="flex justify-between font-mono-tabular text-[11px] text-[#969DA5]">
                        <span>{row.stimulus}</span>
                        <span>JP {row.jp}% / HK {row.hk}% / ? {row.uncertain}%</span>
                      </div>
                      <div className="flex h-4">
                        <div style={{ width: `${row.jp}%` }} className="bg-[#6189A8]" />
                        <div style={{ width: `${row.hk}%` }} className="bg-[#56927A]" />
                        <div style={{ width: `${row.uncertain}%` }} className="bg-[#30353B]" />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="text-[11px] text-[#676E77] leading-relaxed hairline-t pt-3">
            <strong className="text-[#969DA5]">
              {lang === 'zh' ? '研究方法局限性：' : 'Methodological Limitations: '}
            </strong>
            {lang === 'zh'
              ? '课堂/校园样本可能高度熟悉《千千闕歌》，存在先验记忆偏差；应分别统计“未听过原曲组”与“熟悉组”的层级归属判断差异。'
              : 'University classroom cohorts may carry strong prior familiarity with Cantopop versions; responses should be stratified by prior familiarity and language background.'}
          </div>
        </div>
      </div>

      {/* 6.3 Historical & Cultural Interpretation */}
      <div className="space-y-4">
        <div className="flex items-baseline justify-between hairline-b pb-3">
          <h3 className="font-editorial text-2xl sm:text-3xl text-[#F0EFEB]">
            {lang === 'zh' ? '东亚流行音乐文化理论阐释' : 'Historical & Cultural Interpretation'}
          </h3>
          <span className="font-mono-tabular text-[11px] text-[#C2A478]">
            AUTHENTICITY · IDENTITY · COLLECTIVE MEMORY
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {cultureData.essays.map((essay) => (
            <article key={essay.id} className="bg-[#191C20] hairline-border p-5 space-y-3">
              <div className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#C2A478]">
                {lang === 'zh' ? essay.tagZh : essay.tagEn}
              </div>
              <h4 className="font-editorial text-2xl text-[#F0EFEB] leading-snug">
                {lang === 'zh' ? essay.titleZh : essay.titleEn}
              </h4>
              <p className="text-xs text-[#969DA5] leading-relaxed">
                {lang === 'zh' ? essay.bodyZh : essay.bodyEn}
              </p>
            </article>
          ))}
        </div>
      </div>

      {/* 6.4 Academic Archive & Team Contributions */}
      <div className="bg-[#191C20] hairline-border p-6 space-y-6">
        <div className="flex items-center gap-2 pb-3 hairline-b">
          <BookOpen className="w-4 h-4 text-[#C2A478]" />
          <h3 className="font-mono-tabular text-xs uppercase tracking-[0.14em] text-[#C2A478]">
            {lang === 'zh'
              ? '学术文献档案、技术方法与双人分工说明'
              : 'ACADEMIC ARCHIVE, METHODS & TEAM CONTRIBUTIONS'}
          </h3>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            <div className="font-mono-tabular text-[11px] uppercase text-[#969DA5]">
              {lang === 'zh' ? '核心参考文献 Bibliography' : 'Core Bibliography'}
            </div>
            <div className="space-y-3">
              {archiveData.bibliography.map((b) => (
                <div key={b.id} className="bg-[#101214] hairline-border p-3.5 space-y-1">
                  <div className="text-xs text-[#F0EFEB] font-medium">{b.citation}</div>
                  <div className="text-[11px] text-[#969DA5]">
                    {lang === 'zh' ? b.roleZh : b.roleEn}
                  </div>
                </div>
              ))}
            </div>

            <div className="font-mono-tabular text-[11px] uppercase text-[#969DA5] pt-2">
              {lang === 'zh' ? '音频与量化分析方法' : 'Audio & MIR Pipeline Methods'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {archiveData.technicalMethods.map((m, idx) => (
                <div key={idx} className="bg-[#101214] hairline-border p-3 space-y-1">
                  <div className="font-mono-tabular text-[10px] text-[#C2A478]">
                    {lang === 'zh' ? m.stageZh : m.stageEn}
                  </div>
                  <div className="text-[11px] text-[#969DA5]">
                    {lang === 'zh' ? m.detailZh : m.detailEn}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-4">
            <div className="font-mono-tabular text-[11px] uppercase text-[#969DA5]">
              {lang === 'zh' ? '双人团队贡献说明' : 'Team Contribution Statement'}
            </div>
            {archiveData.teamContributions.map((member, idx) => (
              <div key={idx} className="bg-[#101214] hairline-border p-4 space-y-2">
                <div className="text-xs font-medium text-[#C2A478]">
                  {lang === 'zh' ? member.memberZh : member.memberEn}
                </div>
                <ul className="space-y-1 text-xs text-[#969DA5]">
                  {(lang === 'zh' ? member.itemsZh : member.itemsEn).map((item) => (
                    <li key={item}>· {item}</li>
                  ))}
                </ul>
              </div>
            ))}

            <div className="bg-[#101214] hairline-border p-4 space-y-1.5">
              <div className="font-mono-tabular text-[10px] uppercase text-[#969DA5]">
                {lang === 'zh' ? '唱片与历史档案来源' : 'Discographic Sources'}
              </div>
              {archiveData.historicalSources.map((src) => (
                <div key={src} className="text-[11px] text-[#676E77]">
                  · {src}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
