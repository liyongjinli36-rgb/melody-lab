import React, { useEffect, useRef, useState } from 'react';
import {
  AlignmentResult,
  AnalysisJob,
  DiscoveryResult,
  LyricsPayload,
  ResearchMode,
  SelectedWindow,
  TrackSlot,
  UploadedTrack,
} from '@/types/lab';
import { api } from '@/api/client';
import { useI18n } from '@/i18n/I18nContext';
import { UploadDeck } from '@/components/lab/UploadDeck';
import { DualPlayerPanel } from '@/components/lab/DualPlayerPanel';
import { JobProgressStrip } from '@/components/lab/JobProgressStrip';
import { OverviewTab } from '@/components/lab/OverviewTab';
import { EvidenceSubTab, MusicalEvidenceTab } from '@/components/lab/MusicalEvidenceTab';
import { HistorySourcesTab } from '@/components/lab/HistorySourcesTab';
import { StemsMixingTab } from '@/components/lab/StemsMixingTab';

interface Props {
  backendOnline: boolean;
  deepseekConfigured: boolean;
  onOpenSettings: () => void;
  researchMode: ResearchMode;
  exampleLoaded: boolean;
  loadExampleSignal: number;
  clearSignal: number;
}

export const MusicLabView: React.FC<Props> = ({
  backendOnline,
  deepseekConfigured,
  onOpenSettings,
  researchMode,
  exampleLoaded,
  loadExampleSignal,
  clearSignal,
}) => {
  const { lang } = useI18n();
  const [tracks, setTracks] = useState<Partial<Record<TrackSlot, UploadedTrack>>>({});
  const [showTrackC, setShowTrackC] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState<TrackSlot | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [job, setJob] = useState<AnalysisJob | null>(null);
  const [lyricsByTrack, setLyricsByTrack] = useState<Record<string, LyricsPayload>>({});
  const [discovery, setDiscovery] = useState<DiscoveryResult | null>(null);
  const [selectedWindow, setSelectedWindow] = useState<SelectedWindow | null>(null);
  const [activeEvidenceTab, setActiveEvidenceTab] = useState<EvidenceSubTab>('melody');
  const hydratedRef = useRef(false);

  const hydrateFromWorkspace = async (): Promise<{
    ok: boolean;
    trackA?: UploadedTrack;
    trackB?: UploadedTrack;
    hasV3Data: boolean;
  }> => {
    try {
      const ws = await api.listWorkspaceTracks();
      if (!ws.tracks || Object.keys(ws.tracks).length === 0) {
        return { ok: false, hasV3Data: false };
      }
      setTracks(ws.tracks);
      if (ws.tracks.C) setShowTrackC(true);
      if (ws.lyrics) setLyricsByTrack(ws.lyrics);

      const trackIds = (['A', 'B', 'C'] as TrackSlot[])
        .map((s) => ws.tracks[s]?.trackId)
        .filter((id): id is string => Boolean(id));

      const hasV3Data = Boolean(
        Object.keys(ws.analyses).length > 0 &&
          ws.alignments &&
          Object.keys(ws.alignments).length > 0 &&
          ws.comparisons &&
          Object.keys(ws.comparisons).length > 0
      );

      if (hasV3Data) {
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
            {
              id: 'stems',
              label: 'Demucs Source Separation',
              status: Object.values(ws.tracks).some((t) => t?.stemsStatus === 'ready') ? 'done' : 'skipped',
            },
            { id: 'basic_features', label: 'Tempo, Key & Energy Features', status: 'done' },
            { id: 'alignment', label: '12-Transposition Music Alignment', status: 'done' },
            { id: 'melody', label: 'Vocal Melody F0 & MIDI', status: 'done' },
            { id: 'harmony', label: 'Beat-Aligned Chord & Roman Analysis', status: 'done' },
            { id: 'similarity', label: 'Musicological Correspondence Metrics', status: 'done' },
          ],
          results: {
            tracks: ws.analyses,
            alignments: ws.alignments ?? {},
            comparisons: ws.comparisons ?? {},
          },
        });
      }
      return {
        ok: true,
        trackA: ws.tracks.A,
        trackB: ws.tracks.B,
        hasV3Data,
      };
    } catch {
      return { ok: false, hasV3Data: false };
    }
  };

  useEffect(() => {
    if (!backendOnline || hydratedRef.current) return;
    hydratedRef.current = true;
    void hydrateFromWorkspace();
  }, [backendOnline]);

  // When Load Example is clicked, hydrate workspace & trigger fresh v3 analysis if needed
  useEffect(() => {
    if (loadExampleSignal === 0) return;
    void (async () => {
      const ws = await hydrateFromWorkspace();
      if (ws.ok && ws.trackA && ws.trackB && !ws.hasV3Data) {
        const started = await api.startAnalysis([ws.trackA.trackId, ws.trackB.trackId], {
          forceRecompute: false,
          runStems: true,
        });
        setJob(started);
      }
    })();
  }, [loadExampleSignal]);

  useEffect(() => {
    if (clearSignal > 0) {
      setTracks({});
      setJob(null);
      setLyricsByTrack({});
      setDiscovery(null);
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
      setDiscovery(null);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleUpdateMeta = async (
    trackId: string,
    slot: TrackSlot,
    patch: { title?: string; artist?: string; language?: string; album?: string; year?: string }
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
    setDiscovery(null);
  };

  const handleClearAll = () => {
    Object.values(tracks).forEach((t) => {
      if (t) void api.deleteTrack(t.trackId).catch(() => {});
    });
    setTracks({});
    setJob(null);
    setLyricsByTrack({});
    setDiscovery(null);
    setShowTrackC(false);
    setUploadError(null);
  };

  const handleAnalyze = async (forceRecompute = false, runStems = true) => {
    const ids = (['A', 'B', 'C'] as TrackSlot[])
      .map((s) => tracks[s]?.trackId)
      .filter((id): id is string => Boolean(id));
    if (ids.length < 2) return;
    setUploadError(null);
    try {
      const started = await api.startAnalysis(ids, { forceRecompute, runStems });
      setJob(started);
      setSelectedWindow(null);
      // Kick off MusicBrainz & academic paper lookup in parallel without blocking audio analysis
      void api.runDiscovery(ids[0], ids[1], false).then(setDiscovery).catch(() => {});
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
  const hasAnalysisData = Boolean(job && Object.keys(job.results.comparisons).length > 0);
  const hasAnyTrack = Boolean(tracks.A || tracks.B || tracks.C);

  const primaryPairKey =
    tracks.A && tracks.B ? `${tracks.A.trackId}__${tracks.B.trackId}` : '';
  const activeAlignment: AlignmentResult | null =
    (primaryPairKey && job?.results.alignments?.[primaryPairKey]) || null;

  const sectionsMeta: { id: string; labelEn: string; labelZh: string }[] = [
    { id: 'overview', labelEn: 'Research Overview', labelZh: '研究总览 · 核心结论与量化对照' },
    { id: 'evidence', labelEn: 'Musical Evidence', labelZh: '音乐证据 · 旋律 / 和弦 / 节奏 / 歌词' },
    { id: 'studio', labelEn: 'Audio Studio', labelZh: '音频工作室 · 音源分轨与乐句混音' },
    { id: 'history', labelEn: 'Music Discovery', labelZh: '音乐溯源 · 谱系图、文献与 DeepSeek' },
  ];

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-7">
      <UploadDeck
        tracks={tracks}
        showTrackC={showTrackC}
        onShowTrackC={() => setShowTrackC(true)}
        onUploadFile={handleUpload}
        onUpdateMeta={handleUpdateMeta}
        onRemoveTrack={handleRemoveTrack}
        onClearAll={handleClearAll}
        onAnalyze={handleAnalyze}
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

      <DualPlayerPanel
        tracks={tracks}
        alignment={activeAlignment}
        selectedWindow={selectedWindow}
        onSelectWindow={setSelectedWindow}
        onAlignmentUpdated={(updated) => {
          if (!primaryPairKey) return;
          setJob((prev) =>
            prev
              ? {
                  ...prev,
                  results: {
                    ...prev.results,
                    alignments: { ...prev.results.alignments, [primaryPairKey]: updated },
                  },
                }
              : prev
          );
        }}
      />

      {/* Unified Continuous Single-Page Layout (All Sections Expanded Vertically) */}
      {hasAnyTrack && (
        <div className="space-y-10">
          {/* Quick-Jump Directory Strip (No Tab Hiding) */}
          <nav
            aria-label="Analysis Sections"
            className="flex flex-wrap items-center gap-2 pb-3 hairline-b"
          >
            {sectionsMeta.map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => scrollToSection(sec.id)}
                className="px-3.5 py-1.5 rounded-md text-xs font-medium bg-[#181B20] border border-white/10 text-[#9CA3AF] hover:text-[#F2F1EE] hover:border-[#C8A977]/45 transition-colors"
              >
                {lang === 'zh' ? sec.labelZh.split(' · ')[0] : sec.labelEn}
              </button>
            ))}
          </nav>

          {!hasAnalysisData && (
            <div className="studio-surface p-6 text-center text-xs text-[#9CA3AF]">
              {lang === 'zh'
                ? '请点击上方「Analyze & Discover」运行 12 半音移调对齐、人声旋律/和弦分析与历史文献检索，以下全部分析模块将在同一页面连续展开。'
                : 'Click "Analyze & Discover" above to run 12-shift alignment, melody/harmony analysis, and historical lookup. All sections render continuously on this page.'}
            </div>
          )}

          {hasAnalysisData && job && (
            <>
              <section id="overview" className="scroll-mt-20 space-y-4">
                <div className="flex items-baseline justify-between pb-2 hairline-b">
                  <h2 className="text-lg font-editorial text-[#F2F1EE]">
                    {lang === 'zh' ? sectionsMeta[0].labelZh : sectionsMeta[0].labelEn}
                  </h2>
                </div>
                <OverviewTab
                  tracks={tracks}
                  job={job}
                  alignment={activeAlignment}
                  discovery={discovery}
                  researchMode={researchMode}
                  exampleLoaded={exampleLoaded}
                  onJumpToEvidence={(tab) => {
                    if (tab) setActiveEvidenceTab(tab);
                    scrollToSection('evidence');
                  }}
                />
              </section>

              <section id="evidence" className="scroll-mt-20 pt-4 space-y-4">
                <div className="flex items-baseline justify-between pb-2 hairline-b">
                  <h2 className="text-lg font-editorial text-[#F2F1EE]">
                    {lang === 'zh' ? sectionsMeta[1].labelZh : sectionsMeta[1].labelEn}
                  </h2>
                </div>
                <MusicalEvidenceTab
                  tracks={tracks}
                  job={job}
                  alignment={activeAlignment}
                  lyricsByTrack={lyricsByTrack}
                  onUpdateLyrics={(tid, payload) =>
                    setLyricsByTrack((prev) => ({ ...prev, [tid]: payload }))
                  }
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
                  researchMode={researchMode}
                  exampleLoaded={exampleLoaded}
                  selectedWindow={selectedWindow}
                  onSelectWindow={setSelectedWindow}
                  activeTab={activeEvidenceTab}
                  onChangeTab={setActiveEvidenceTab}
                />
              </section>
            </>
          )}

          <section id="studio" className="scroll-mt-20 pt-4 space-y-4">
            <div className="flex items-baseline justify-between pb-2 hairline-b">
              <h2 className="text-lg font-editorial text-[#F2F1EE]">
                {lang === 'zh' ? sectionsMeta[2].labelZh : sectionsMeta[2].labelEn}
              </h2>
            </div>
            <StemsMixingTab
              tracks={tracks}
              alignment={activeAlignment}
              onTrackUpdated={(slot, updated) =>
                setTracks((prev) => ({ ...prev, [slot]: updated }))
              }
            />
          </section>

          <section id="history" className="scroll-mt-20 pt-4 space-y-4">
            <div className="flex items-baseline justify-between pb-2 hairline-b">
              <h2 className="text-lg font-editorial text-[#F2F1EE]">
                {lang === 'zh' ? sectionsMeta[3].labelZh : sectionsMeta[3].labelEn}
              </h2>
            </div>
            <HistorySourcesTab
              tracks={tracks}
              discovery={discovery}
              onDiscoveryLoaded={setDiscovery}
              deepseekConfigured={deepseekConfigured}
              onOpenSettings={onOpenSettings}
              researchMode={researchMode}
              exampleLoaded={exampleLoaded}
            />
          </section>
        </div>
      )}
    </div>
  );
};
