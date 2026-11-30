import React, { useEffect, useState } from 'react';
import {
  AnalysisJob,
  LyricsPayload,
  PairComparisonResult,
  TrackSlot,
  UploadedTrack,
  LabTab,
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
  const [activeTab, setActiveTab] = useState<LabTab>('overview');
  const [lyricsByTrack, setLyricsByTrack] = useState<Record<string, LyricsPayload>>({});
  const [overrideComp, setOverrideComp] = useState<PairComparisonResult | null>(null);

  // Clear project when storage is cleaned from Settings
  useEffect(() => {
    if (clearSignal > 0) {
      setTracks({});
      setJob(null);
      setLyricsByTrack({});
      setOverrideComp(null);
      setShowTrackC(false);
    }
  }, [clearSignal]);

  // Poll running job progressively
  useEffect(() => {
    if (!job || (job.status !== 'queued' && job.status !== 'running')) return;
    const timer = window.setInterval(async () => {
      try {
        const latest = await api.getJob(job.jobId);
        setJob(latest);
      } catch {
        // ignore transient poll failure
      }
    }, 800);
    return () => window.clearInterval(timer);
  }, [job]);

  const handleUpload = async (file: File, slot: TrackSlot) => {
    setUploadingSlot(slot);
    setUploadError(null);
    try {
      const uploaded = await api.uploadTrack(file, slot);
      setTracks((prev) => ({ ...prev, [slot]: uploaded }));
      // Clear stale comparison job when a track is replaced so old data never lingers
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

  const handleAnalyze = async (forceRecompute = false) => {
    const ids = (['A', 'B', 'C'] as TrackSlot[])
      .map((s) => tracks[s]?.trackId)
      .filter((id): id is string => Boolean(id));
    if (ids.length < 2) return;
    setUploadError(null);
    setOverrideComp(null);
    try {
      const started = await api.startAnalysis(ids, { forceRecompute, runStems: false });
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

  const tabs: { id: LabTab; labelEn: string; labelZh: string }[] = [
    { id: 'overview', labelEn: 'Overview', labelZh: '总览与相似度' },
    { id: 'melody', labelEn: 'Melody & Harmony', labelZh: '旋律与和声' },
    { id: 'lyrics', labelEn: 'Lyrics & Language', labelZh: '歌词与语义' },
    { id: 'stems', labelEn: 'Stems & Mixing', labelZh: '分轨与混音' },
    { id: 'report', labelEn: 'Research Report', labelZh: '研究报告' },
  ];

  return (
    <div className="space-y-6">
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

      <DualPlayerPanel tracks={tracks} />

      <JobProgressStrip
        job={job}
        tracks={tracks}
        onCancel={() => void handleCancelJob()}
        onRetry={(force) => void handleAnalyze(force)}
      />

      {/* Local Analysis Views inside the single-page workbench */}
      {(hasAnalysisData || tracks.A || tracks.B) && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-1.5 pb-3 hairline-b">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    active
                      ? 'bg-[#232830] text-[#F2F1EE]'
                      : 'text-[#9CA3AF] hover:text-[#F2F1EE] hover:bg-white/5'
                  }`}
                >
                  {lang === 'zh' ? tab.labelZh : tab.labelEn}
                </button>
              );
            })}
          </div>

          {activeTab === 'overview' && job && hasAnalysisData && (
            <OverviewTab
              tracks={tracks}
              job={job}
              overrideComparison={overrideComp}
            />
          )}

          {activeTab === 'melody' && job && hasAnalysisData && (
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
          )}

          {activeTab === 'lyrics' && (
            <LyricsLanguageTab
              tracks={tracks}
              lyricsByTrack={lyricsByTrack}
              onUpdateLyrics={(tid, payload) =>
                setLyricsByTrack((prev) => ({ ...prev, [tid]: payload }))
              }
              onSimilarityUpdated={(comp) => setOverrideComp(comp)}
            />
          )}

          {activeTab === 'stems' && (
            <StemsMixingTab
              tracks={tracks}
              onTrackUpdated={(slot, updated) =>
                setTracks((prev) => ({ ...prev, [slot]: updated }))
              }
            />
          )}

          {activeTab === 'report' && job && hasAnalysisData && (
            <ResearchReportTab
              tracks={tracks}
              job={job}
              lyricsByTrack={lyricsByTrack}
            />
          )}

          {!hasAnalysisData && (activeTab === 'overview' || activeTab === 'melody' || activeTab === 'report') && (
            <div className="studio-surface p-8 text-center text-xs text-[#9CA3AF]">
              {lang === 'zh'
                ? '上传 Track A 与 Track B 并点击“Analyze Music”后，这里将展示真实分析结果。'
                : 'Upload Track A and Track B and click Analyze Music to populate real MIR metrics here.'}
            </div>
          )}
        </div>
      )}

      <AiAssistantPanel
        tracks={tracks}
        deepseekConfigured={deepseekConfigured}
        onOpenSettings={onOpenSettings}
      />
    </div>
  );
};
