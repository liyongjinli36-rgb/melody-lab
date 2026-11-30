import React from 'react';
import { CheckCircle2, Loader2, XCircle, RotateCw, Ban } from 'lucide-react';
import { AnalysisJob, TrackSlot, UploadedTrack } from '@/types/lab';
import { useI18n } from '@/i18n/I18nContext';

interface Props {
  job: AnalysisJob | null;
  tracks: Partial<Record<TrackSlot, UploadedTrack>>;
  onCancel: () => void;
  onRetry: (forceRecompute?: boolean) => void;
}

export const JobProgressStrip: React.FC<Props> = ({ job, tracks, onCancel, onRetry }) => {
  const { lang } = useI18n();
  if (!job) return null;

  const trackA = tracks.A;
  const trackB = tracks.B;
  const featA = trackA ? job.results.tracks[trackA.trackId]?.features : undefined;
  const featB = trackB ? job.results.tracks[trackB.trackId]?.features : undefined;

  return (
    <section className="studio-surface p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {job.status === 'running' || job.status === 'queued' ? (
            <Loader2 className="w-4 h-4 text-[#C8A977] animate-spin" />
          ) : job.status === 'completed' ? (
            <CheckCircle2 className="w-4 h-4 text-[#5AA382]" />
          ) : (
            <XCircle className="w-4 h-4 text-[#D4894A]" />
          )}
          <span className="text-xs font-medium text-[#F2F1EE]">
            {job.status === 'completed'
              ? lang === 'zh'
                ? '音频分析完成'
                : 'Analysis Complete'
              : job.status === 'failed'
                ? lang === 'zh'
                  ? '分析失败'
                  : 'Analysis Failed'
                : job.status === 'cancelled'
                  ? lang === 'zh'
                    ? '任务已取消'
                    : 'Job Cancelled'
                  : lang === 'zh'
                    ? `正在运行：${job.currentStage}`
                    : `Running: ${job.currentStage}`}
          </span>
          {job.cacheHit && (
            <span className="px-2 py-0.5 rounded-full bg-[#5AA382]/15 text-[#8FC5AF] text-[10px]">
              {lang === 'zh' ? '命中哈希缓存' : 'Cached by SHA-256'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono-tabular text-xs text-[#9CA3AF]">{job.progress}%</span>
          {(job.status === 'running' || job.status === 'queued') && (
            <button
              type="button"
              onClick={onCancel}
              className="px-2.5 py-1 rounded text-[11px] text-[#9CA3AF] hover:text-[#D4894A] border border-white/10 flex items-center gap-1"
            >
              <Ban className="w-3 h-3" />
              <span>{lang === 'zh' ? '取消' : 'Cancel'}</span>
            </button>
          )}
          {(job.status === 'failed' || job.status === 'cancelled' || job.status === 'completed') && (
            <button
              type="button"
              onClick={() => onRetry(true)}
              className="px-2.5 py-1 rounded text-[11px] text-[#9CA3AF] hover:text-[#F2F1EE] border border-white/10 flex items-center gap-1"
            >
              <RotateCw className="w-3 h-3" />
              <span>{lang === 'zh' ? '重新计算' : 'Recompute'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Progress Bar */}
      <div className="h-1.5 w-full bg-[#0E1013] rounded-full overflow-hidden">
        <div
          className="h-full bg-[#C8A977] transition-all duration-300"
          style={{ width: `${job.progress}%` }}
        />
      </div>

      {/* Progressive Stage Pills */}
      <div className="flex flex-wrap gap-2">
        {job.stages.map((st) => (
          <div
            key={st.id}
            className={`px-2.5 py-1 rounded-md text-[11px] flex items-center gap-1.5 ${
              st.status === 'done'
                ? 'bg-[#5AA382]/12 text-[#8FC5AF]'
                : st.status === 'running'
                  ? 'bg-[#C8A977]/15 text-[#C8A977]'
                  : st.status === 'failed'
                    ? 'bg-[#D4894A]/15 text-[#D4894A]'
                    : 'bg-[#0E1013] text-[#6B7280]'
            }`}
          >
            <span>{st.label}</span>
          </div>
        ))}
      </div>

      {job.error && (
        <div className="p-3 rounded-md bg-[#D4894A]/15 text-xs text-[#F2F1EE]">
          {job.error}
        </div>
      )}

      {/* Immediate Key Feature Cards (appear as soon as basic_features stage completes) */}
      {(featA || featB) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 hairline-t">
          {[
            { slot: 'A', track: trackA, feat: featA, color: '#5D93C4' },
            { slot: 'B', track: trackB, feat: featB, color: '#D4894A' },
          ].map(({ slot, track, feat, color }) =>
            track && feat ? (
              <div key={slot} className="studio-inset p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-medium truncate" style={{ color }}>
                    {slot} · {track.title}
                  </div>
                  <div className="text-[11px] text-[#6B7280] mt-0.5">
                    {feat.sections.length} {lang === 'zh' ? '个候选结构段' : 'sections'} · RMS {feat.rmsDb} dB
                  </div>
                </div>
                <div className="flex items-center gap-4 text-xs font-mono-tabular">
                  <div>
                    <span className="text-[#6B7280] mr-1">BPM</span>
                    <span className="text-[#F2F1EE]">{feat.bpm}</span>
                  </div>
                  <div>
                    <span className="text-[#6B7280] mr-1">KEY</span>
                    <span className="text-[#F2F1EE]">{feat.key}</span>
                    <span className="text-[10px] text-[#6B7280] ml-1">
                      ({Math.round(feat.keyConfidence * 100)}%)
                    </span>
                  </div>
                </div>
              </div>
            ) : null
          )}
        </div>
      )}
    </section>
  );
};
