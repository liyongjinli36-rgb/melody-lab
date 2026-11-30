import React, { useEffect, useRef, useState } from 'react';
import {
  AnalysisJob,
  LyricsPayload,
  PairComparisonResult,
  TrackSlot,
  UploadedTrack,
} from '@/types/lab';
import { api } from '@/api/client';
import { useI18n } from '@/i18n/I18nContext';
import { UploadDeck } from '@/components/lab/UploadDeck';
import { DualPlayerPanel } from '@/components/lab/DualPlayerPanel';
import { JobProgressStrip } from '@/components/lab/JobProgressStrip';
import { OverviewTab } from '@/components/lab/OverviewTab';
import { MelodyHarmonyTab } from '@/components/lab/MelodyHarmonyTab';
import { LyricsLanguageTab } from '@/components/lab/LyricsLanguageTab';
import { StemsMixingTab } from '@/components/lab/StemsMixingTab';
import { ResearchReportTab } from '@/components/lab/ResearchReportTab';
import { AiAssistantPanel } from '@/components/lab/AiAssistantPanel';
import { SectionHeader } from '@/components/common/SectionHeader';

interface Props {
  backendOnline: boolean;
  deepseekConfigured: boolean;
  onOpenSettings: () => void;
  onOpenCaseStudy: () => void;
  clearSignal: number;
}

export const MusicLabView: React.FC<Props> = ({
  backendOnline,
  deepseekConfigured,
  onOpenSettings,
  onOpenCaseStudy,
  clearSignal,
}) => {
  const { lang } = useI18n();
  const [tracks, setTracks] = useState<Partial<Record<TrackSlot, UploadedTrack>>>({});
  const [showTrackC, setShowTrackC] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState<TrackSlot | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [job, setJob] = useState<AnalysisJob | null>(null);
  const [lyricsByTrack, setLyricsByTrack] = useState<Record<string, LyricsPayload>>({});
  const [overrideComp, setOverrideComp] = useState<PairComparisonResult | null>(null);
  const hydratedRef = useRef(false);

  // Hydrate previously uploaded tracks & cached MIR results on load/reload
  useEffect(() => {
    if (!backendOnline || hydratedRef.current) return;
    hydratedRef.current = true;

    void (async () => {
      try {
        const ws = await api.listWorkspaceTracks();
        if (!ws.tracks || Object.keys(ws.tracks).length === 0) return;
        setTracks(ws.tracks);
        if (ws.tracks.C) setShowTrackC(true);
        if (ws.lyrics) setLyricsByTrack(ws.lyrics);

        const trackIds = (['A', 'B', 'C'] as TrackSlot[])
          .map((s) => ws.tracks[s]?.trackId)
          .filter((id): id is string => Boolean(id));

        if (Object.keys(ws.analyses).length > 0) {
          setJob({
            jobId: 'restored_cache',
            trackIds,
            status: 'completed',
            progress: 100,
            currentStage: 'completed',
            cacheHit: true,
            error: null,
            stages: [
              { id: 'audio_read', label: 'Audio Validation & Reading', status: 'done' },
              { id: 'basic_features', label: 'Basic MIR Features (BPM / Key / Chroma / MFCC)', status: 'done' },
              {
                id: 'stems',
                label: 'Demucs Source Separation',
                status: Object.values(ws.tracks).some((t) => t?.stemsStatus === 'ready') ? 'done' : 'skipped',
              },
              { id: 'melody', label: 'Melody F0 & MIDI Extraction', status: 'done' },
              { id: 'harmony', label: 'Harmonic & Chord Progression Analysis', status: 'done' },
              { id: 'similarity', label: 'Cross-Track Quantitative Similarity', status: 'done' },
            ],
            results: {
              tracks: ws.analyses,
              comparisons: ws.comparisons,
            },
          });
        }
      } catch {
        // ignore restore error
      }
    })();
  }, [backendOnline]);

  useEffect(() => {
    if (clearSignal > 0) {
      setTracks({});
      setJob(null);
      setLyricsByTrack({});
      setOverrideComp(null);
      setShowTrackC(false);
    }
  }, [clearSignal]);

  // Poll running job progressively and refresh track records when completed
  useEffect(() => {
    if (!job || (job.status !== 'queued' && job.status !== 'running')) return;
    const timer = window.setInterval(async () => {
      try {
        const latest = await api.getJob(job.jobId);
        setJob(latest);
        if (latest.status === 'completed') {
          const ws = await api.listWorkspaceTracks();
          if (ws.tracks) setTracks(ws.tracks);
        }
      } catch {
        // ignore transient poll failure
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [job]);

  const handleUpload = async (file: File, slot: TrackSlot) => {
    setUploadingSlot(slot);
    setUploadError(null);
    try {
      const uploaded = await api.uploadTrack(file, slot);
      setTracks((prev) => ({ ...prev, [slot]: uploaded }));
      setJob(null);
      setOverrideComp(null);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleUpdateMeta = async (
    trackId: string,
    slot: TrackSlot,
    patch: { title?: string; artist?: string; language?: string }
  ) => {
    setTracks((prev) =>
      prev[slot] ? { ...prev, [slot]: { ...prev[slot]!, ...patch } } : prev
    );
    try {
      await api.updateMetadata(trackId, patch);
    } catch {
      // ignore if offline
    }
  };

  const handleRemoveTrack = (slot: TrackSlot) => {
    const trk = tracks[slot];
    if (trk) void api.deleteTrack(trk.trackId).catch(() => {});
    setTracks((prev) => {
      const copy = { ...prev };
      delete copy[slot];
      return copy;
    });
    if (slot === 'C') setShowTrackC(false);
    setJob(null);
    setOverrideComp(null);
  };

  const handleClearAll = () => {
    Object.values(tracks).forEach((t) => {
      if (t) void api.deleteTrack(t.trackId).catch(() => {});
    });
    setTracks({});
    setJob(null);
    setLyricsByTrack({});
    setOverrideComp(null);
    setShowTrackC(false);
    setUploadError(null);
  };

  const handleAnalyze = async (forceRecompute = false, runStems = false) => {
    const ids = (['A', 'B', 'C'] as TrackSlot[])
      .map((s) => tracks[s]?.trackId)
      .filter((id): id is string => Boolean(id));
    if (ids.length < 2) return;
    setUploadError(null);
    setOverrideComp(null);
    try {
      const started = await api.startAnalysis(ids, { forceRecompute, runStems });
      setJob(started);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to start analysis');
    }
  };

  const handleCancelJob = async () => {
    if (!job) return;
    await api.cancelJob(job.jobId);
    const updated = await api.getJob(job.jobId);
    setJob(updated);
  };

  const isAnalyzing = job?.status === 'queued' || job?.status === 'running';
  const hasAnalysisData = Boolean(job && Object.keys(job.results.tracks).length > 0);
  const hasAnyTrack = Boolean(tracks.A || tracks.B || tracks.C);

  const jumpAnchors = [
    { id: 'lab-player', labelEn: '01 · Player & Segments', labelZh: '01 · 双轨播放器' },
    { id: 'lab-stems', labelEn: '02 · Matrix & Stems DAW', labelZh: '02 · 分层矩阵与多轨' },
    { id: 'lab-overview', labelEn: '03 · Similarity & Features', labelZh: '03 · 特征与相似度雷达' },
    { id: 'lab-melody', labelEn: '04 · Piano Roll & Chords', labelZh: '04 · 旋律与和声时间轴' },
    { id: 'lab-lyrics', labelEn: '05 · Lyrics & DeepSeek AI', labelZh: '05 · 歌词与 AI 阐释' },
    { id: 'lab-report', labelEn: '06 · Report & Export', labelZh: '06 · 研究报告导出' },
  ];

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-12">
      {/* Upload Area & Job Status */}
      <div className="space-y-5">
        <UploadDeck
          tracks={tracks}
          showTrackC={showTrackC}
          onShowTrackC={() => setShowTrackC(true)}
          onUploadFile={handleUpload}
          onUpdateMeta={handleUpdateMeta}
          onRemoveTrack={handleRemoveTrack}
          onClearAll={handleClearAll}
          onAnalyze={handleAnalyze}
          onOpenCaseStudy={onOpenCaseStudy}
          uploadingSlot={uploadingSlot}
          analyzing={Boolean(isAnalyzing)}
          backendOnline={backendOnline}
        />

        {uploadError && (
          <div className="p-3.5 rounded-lg bg-[#D4894A]/15 border border-[#D4894A]/40 text-xs text-[#F2F1EE]">
            {uploadError}
          </div>
        )}

        <JobProgressStrip
          job={job}
          tracks={tracks}
          onCancel={() => void handleCancelJob()}
          onRetry={(force) => void handleAnalyze(force, true)}
        />
      </div>

      {/* Compact Sticky Quick-Jump Bar (All sections stay open below) */}
      {hasAnyTrack && (
        <div className="sticky top-14 z-30 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 py-2.5 bg-[#0E1013]/92 backdrop-blur-md hairline-t hairline-b flex items-center gap-2 overflow-x-auto no-scrollbar">
          <span className="text-[11px] font-mono-tabular text-[#C8A977] shrink-0 mr-1">
            {lang === 'zh' ? '工作台全览跳转：' : 'QUICK JUMP:'}
          </span>
          {jumpAnchors.map((anc) => (
            <button
              key={anc.id}
              type="button"
              onClick={() => scrollToSection(anc.id)}
              className="px-2.5 py-1 rounded-md bg-[#15181D] hover:bg-[#232830] border border-white/8 text-[11px] text-[#9CA3AF] hover:text-[#F2F1EE] whitespace-nowrap transition-colors"
            >
              {lang === 'zh' ? anc.labelZh : anc.labelEn}
            </button>
          ))}
        </div>
      )}

      {/* 01 · Dual-Track Player & Structural Sections */}
      {hasAnyTrack && (
        <section id="lab-player" className="scroll-mt-28">
          <SectionHeader
            chapterNum="01"
            kicker="LISTENING PLAYER"
            title={lang === 'zh' ? '双歌曲真实波形对照播放器' : 'Dual-Track Real Waveform Player'}
            subtitle={
              lang === 'zh'
                ? '直接在真实音频波形上定位、同位置 A/B 切换，或按检测到的曲式段落跳转与循环试听。'
                : 'Audition uploaded masters directly on real PCM waveforms, toggle A/B at cursor, and loop detected sections.'
            }
            status="verified_local"
          />
          <DualPlayerPanel tracks={tracks} job={job} />
        </section>
      )}

      {/* 02 · 2D Layer Matrix, Multi-Stem DAW & Experimental Remix */}
      {hasAnyTrack && (
        <section id="lab-stems" className="scroll-mt-28">
          <SectionHeader
            chapterNum="02"
            kicker="STEMS & MIXING"
            title={lang === 'zh' ? '二维分层对照矩阵、多轨 DAW 与跨版本混音' : '2D Layer Matrix, Multi-Stem DAW & Phrase Remix'}
            subtitle={
              lang === 'zh'
                ? '运行真实 Demucs (htdemucs) 人声与伴奏分离，独立播放、静音、独奏，并实验跨歌曲人声与伴奏嫁接。'
                : 'Isolate real vocals, drums, bass, and other stems via Demucs, control independent tracks, or render a 10–20s phrase remix.'
            }
            status={
              Object.values(tracks).some((t) => t?.stemsStatus === 'ready')
                ? 'verified_local'
                : 'pending'
            }
          />
          <StemsMixingTab
            tracks={tracks}
            onTrackUpdated={(slot, updated) =>
              setTracks((prev) => ({ ...prev, [slot]: updated }))
            }
          />
        </section>
      )}

      {/* 03 · Acoustic Telemetry & 7-Dimension Similarity */}
      {hasAnalysisData && job && (
        <section id="lab-overview" className="scroll-mt-28">
          <SectionHeader
            chapterNum="03"
            kicker="QUANTITATIVE OVERVIEW"
            title={lang === 'zh' ? '基础声学特征与七维相似度雷达图' : 'Acoustic Telemetry & Multi-Dimensional Similarity'}
            subtitle={
              lang === 'zh'
                ? '展示真实计算的 BPM、调性、音域分布、曲式段落与七维量化相似度（绝不合并成无依据总分）。'
                : 'Real Librosa BPM, key confidence, pitch register, structural bars, and 7 independent similarity metrics.'
            }
            status="verified_local"
          />
          <OverviewTab
            tracks={tracks}
            job={job}
            overrideComparison={overrideComp}
          />
        </section>
      )}

      {/* 04 · Melody Piano Roll, Auditionable Chords & Chroma Heatmap */}
      {hasAnalysisData && job && (
        <section id="lab-melody" className="scroll-mt-28">
          <SectionHeader
            chapterNum="04"
            kicker="MELODY & HARMONY"
            title={lang === 'zh' ? 'Piano Roll 旋律叠加、可试听和弦与色度热力图' : 'Piano Roll Contour, Auditionable Chords & Chroma'}
            subtitle={
              lang === 'zh'
                ? '支持原调/移调归一化对比、导出标准 MIDI 文件、点击和弦卡片试听原声片段及人工纠错。'
                : 'Inspect pYIN F0 contours & MIDI blocks, download .mid files, audition chord windows, and correct notes or chords inline.'
            }
            status="verified_local"
          />
          <MelodyHarmonyTab
            tracks={tracks}
            job={job}
            onUpdateJobTrack={(trackId, patch) => {
              setJob((prev) => {
                if (!prev) return prev;
                return {
                  ...prev,
                  results: {
                    ...prev.results,
                    tracks: {
                      ...prev.results.tracks,
                      [trackId]: { ...prev.results.tracks[trackId], ...patch },
                    },
                  },
                };
              });
            }}
          />
        </section>
      )}

      {/* 05 · Lyrics & DeepSeek AI Research Assistant */}
      {hasAnyTrack && (
        <section id="lab-lyrics" className="scroll-mt-28 space-y-6">
          <SectionHeader
            chapterNum="05"
            kicker="LYRICS & AI ASSISTANT"
            title={lang === 'zh' ? '歌词转录校对与 DeepSeek 音乐学辅助解释' : 'Lyrics Alignment & Evidence-Grounded AI Assistant'}
            subtitle={
              lang === 'zh'
                ? '支持 TXT/LRC 导入、人工粘贴校对或本地 Whisper 转录，并将 Python 实测 JSON 交给 DeepSeek 进行文化解读。'
                : 'Import TXT/LRC, proofread transcripts, or ask DeepSeek to interpret the real Python MIR telemetry.'
            }
          />
          <LyricsLanguageTab
            tracks={tracks}
            lyricsByTrack={lyricsByTrack}
            onUpdateLyrics={(tid, payload) =>
              setLyricsByTrack((prev) => ({ ...prev, [tid]: payload }))
            }
            onSimilarityUpdated={(comp) => setOverrideComp(comp)}
          />
          <AiAssistantPanel
            tracks={tracks}
            deepseekConfigured={deepseekConfigured}
            onOpenSettings={onOpenSettings}
          />
        </section>
      )}

      {/* 06 · Research Report & Export */}
      {hasAnalysisData && job && (
        <section id="lab-report" className="scroll-mt-28">
          <SectionHeader
            chapterNum="06"
            kicker="RESEARCH REPORT"
            title={lang === 'zh' ? '分析溯源报告与结构化数据导出' : 'Research Report, Provenance & Data Export'}
            subtitle={
              lang === 'zh'
                ? '查看文件哈希溯源、方法论边界并一键导出完整 JSON 或 Markdown 研究报告。'
                : 'Audit SHA-256 provenance, methodological boundaries, and export full JSON or Markdown reports.'
            }
          />
          <ResearchReportTab
            tracks={tracks}
            job={job}
            lyricsByTrack={lyricsByTrack}
          />
        </section>
      )}
    </div>
  );
};
