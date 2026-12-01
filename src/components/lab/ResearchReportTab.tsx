import React from 'react';
import { Download } from 'lucide-react';
import { AnalysisJob, LyricsPayload, TrackSlot, UploadedTrack } from '@/types/lab';
import { useI18n } from '@/i18n/I18nContext';

interface Props {
  tracks: Partial<Record<TrackSlot, UploadedTrack>>;
  job: AnalysisJob;
  lyricsByTrack: Record<string, LyricsPayload>;
}

export const ResearchReportTab: React.FC<Props> = ({ tracks, job, lyricsByTrack }) => {
  const { lang } = useI18n();
  const a = tracks.A;
  const b = tracks.B;
  if (!a || !b) return null;

  const firstComp = Object.values(job.results.comparisons)[0];

  const downloadJsonReport = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      tracks: { A: a, B: b, C: tracks.C ?? null },
      analysis: job.results,
      lyrics: lyricsByTrack,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `melody_lab_report_${a.trackId}_${b.trackId}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const downloadMarkdownReport = () => {
    const featA = job.results.tracks[a.trackId]?.features;
    const featB = job.results.tracks[b.trackId]?.features;
    const lines = [
      `# Melody Lab — Quantitative Comparison Report`,
      ``,
      `- **Track A**: ${a.title} — ${a.artist} (${a.format}, ${a.durationSec}s)`,
      `- **Track B**: ${b.title} — ${b.artist} (${b.format}, ${b.durationSec}s)`,
      ``,
      `## Acoustic Features`,
      `- Track A: ${featA?.bpm ?? '-'} BPM, Key ${featA?.key ?? '-'} (corr ${featA?.keyProfileCorrelation ?? '-'}), RMS ${featA?.rmsDb ?? '-'} dB`,
      `- Track B: ${featB?.bpm ?? '-'} BPM, Key ${featB?.key ?? '-'} (corr ${featB?.keyProfileCorrelation ?? '-'}), RMS ${featB?.rmsDb ?? '-'} dB`,
      ``,
      `## Pairwise Similarity Metrics`,
      ...(firstComp?.dimensions.map(
        (d) => `- **${d.nameEn}**: ${d.score !== null ? `${Math.round(d.score * 100)}%` : d.status} — _${d.method}_`
      ) ?? []),
      ``,
      `## Methodological Note`,
      firstComp?.policyNote ?? '',
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `melody_lab_report_${a.trackId}_${b.trackId}.md`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="studio-surface p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 hairline-b">
        <div>
          <h3 className="text-lg font-medium text-[#F2F1EE]">
            {lang === 'zh' ? '研究报告、数据溯源与方法局限' : 'Research Report, Provenance & Export'}
          </h3>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            {lang === 'zh'
              ? '所有量化指标均来自 Python Librosa/FFmpeg 实际计算，支持导出结构化 JSON 与 Markdown 报告。'
              : 'All quantitative metrics trace directly to Python MIR outputs on your uploaded recordings.'}
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={downloadJsonReport}
            className="px-3.5 py-2 rounded-md bg-[#0E1013] border border-white/10 hover:border-[#C8A977] text-xs text-[#F2F1EE] flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-[#C8A977]" />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            onClick={downloadMarkdownReport}
            className="px-3.5 py-2 rounded-md bg-[#C8A977] text-[#0E1013] text-xs font-medium flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Markdown</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs leading-relaxed">
        <div className="studio-inset p-4 space-y-2">
          <div className="font-medium text-[#C8A977]">
            {lang === 'zh' ? '数据处理与可追溯性' : 'Data Provenance'}
          </div>
          <p className="text-[#9CA3AF]">
            Track A SHA-256: <span className="font-mono-tabular text-[#F2F1EE]">{a.fileHash.slice(0, 16)}…</span>
          </p>
          <p className="text-[#9CA3AF]">
            Track B SHA-256: <span className="font-mono-tabular text-[#F2F1EE]">{b.fileHash.slice(0, 16)}…</span>
          </p>
          <p className="text-[#9CA3AF]">
            Job ID: <span className="font-mono-tabular text-[#F2F1EE]">{job.jobId}</span> ({job.cacheHit ? 'Cache Hit' : 'Fresh Computation'})
          </p>
        </div>

        <div className="studio-inset p-4 space-y-2">
          <div className="font-medium text-[#D4894A]">
            {lang === 'zh' ? '研究方法边界声明' : 'Methodological Boundaries'}
          </div>
          <p className="text-[#9CA3AF]">
            {lang === 'zh'
              ? '声学相似度无法独立证明历史版权改编关系。高旋律相似可能源于翻唱授权、同源素材或偶然动机趋同，需结合出版档案与歌词互文分析共同判断。'
              : 'Acoustic similarity never substitutes for historical adaptation evidence. High contour proximity must be interpreted alongside licensing records and cultural context.'}
          </p>
        </div>
      </div>
    </div>
  );
};
