import React, { useRef, useState } from 'react';
import { Upload, Music2, Plus, X, Sparkles, BookOpen, RefreshCw, Disc3 } from 'lucide-react';
import { TrackSlot, UploadedTrack } from '@/types/lab';
import { useI18n } from '@/i18n/I18nContext';

interface Props {
  tracks: Partial<Record<TrackSlot, UploadedTrack>>;
  showTrackC: boolean;
  onShowTrackC: () => void;
  onUploadFile: (file: File, slot: TrackSlot) => Promise<void>;
  onUpdateMeta: (trackId: string, slot: TrackSlot, patch: { title?: string; artist?: string; language?: string }) => Promise<void>;
  onRemoveTrack: (slot: TrackSlot) => void;
  onClearAll: () => void;
  onAnalyze: (forceRecompute?: boolean, runStems?: boolean) => void;
  onOpenCaseStudy: () => void;
  uploadingSlot: TrackSlot | null;
  analyzing: boolean;
  backendOnline: boolean;
}

const SLOT_CONFIG: Record<TrackSlot, { titleEn: string; titleZh: string; color: string }> = {
  A: { titleEn: 'Track A — Reference Music', titleZh: 'Track A — 参考基准曲目', color: '#5D93C4' },
  B: { titleEn: 'Track B — Comparison Music', titleZh: 'Track B — 对比分析曲目', color: '#D4894A' },
  C: { titleEn: 'Track C — Additional Comparison', titleZh: 'Track C — 第三首对比曲目', color: '#5AA382' },
};

const TrackDropSlot: React.FC<{
  slot: TrackSlot;
  track?: UploadedTrack;
  isUploading: boolean;
  onFile: (f: File) => void;
  onMetaChange: (patch: { title?: string; artist?: string; language?: string }) => void;
  onRemove: () => void;
}> = ({ slot, track, isUploading, onFile, onMetaChange, onRemove }) => {
  const { lang } = useI18n();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const cfg = SLOT_CONFIG[slot];

  const handleFiles = (files: FileList | null) => {
    if (files && files[0]) onFile(files[0]);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        handleFiles(e.dataTransfer.files);
      }}
      className={`studio-surface p-4 transition-colors ${
        dragging ? 'border-[#C8A977] bg-[#1D2128]' : ''
      }`}
      style={{ borderTopWidth: '2px', borderTopColor: cfg.color }}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".mp3,.wav,.flac,.m4a,audio/*"
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-medium" style={{ color: cfg.color }}>
          {lang === 'zh' ? cfg.titleZh : cfg.titleEn}
        </span>
        {track && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="text-[11px] text-[#9CA3AF] hover:text-[#F2F1EE] px-2 py-0.5 rounded hover:bg-white/5 flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              <span>{lang === 'zh' ? '替换' : 'Replace'}</span>
            </button>
            <button
              type="button"
              onClick={onRemove}
              className="text-[#6B7280] hover:text-[#D4894A] p-1 rounded hover:bg-white/5"
              title="Remove track"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {!track ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={isUploading}
          className="w-full py-7 px-4 rounded-lg border border-dashed border-white/12 hover:border-white/25 bg-[#0E1013]/60 flex flex-col items-center justify-center gap-2 text-center transition-colors"
        >
          <Upload className="w-5 h-5" style={{ color: cfg.color }} />
          <div className="text-xs text-[#F2F1EE] font-medium">
            {isUploading
              ? lang === 'zh'
                ? '正在解码与提取波形...'
                : 'Decoding audio & extracting metadata...'
              : lang === 'zh'
                ? '点击选择或拖拽音频文件'
                : 'Drop audio file or click to browse'}
          </div>
          <div className="text-[11px] text-[#6B7280]">MP3 · WAV · FLAC · M4A</div>
        </button>
      ) : (
        <div className="flex gap-3.5 items-start">
          <div className="w-16 h-16 shrink-0 rounded-md overflow-hidden bg-[#0E1013] border border-white/8 flex items-center justify-center">
            {track.hasCover && track.coverUrl ? (
              <img src={track.coverUrl} alt={track.title} className="w-full h-full object-cover" />
            ) : (
              <Disc3 className="w-7 h-7 text-[#6B7280]" />
            )}
          </div>

          <div className="flex-1 min-w-0 space-y-1.5">
            <input
              type="text"
              value={track.title}
              onChange={(e) => onMetaChange({ title: e.target.value })}
              aria-label="Track title"
              className="w-full bg-transparent text-sm font-medium text-[#F2F1EE] border-b border-transparent focus:border-white/20 focus:outline-none truncate"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={track.artist}
                onChange={(e) => onMetaChange({ artist: e.target.value })}
                aria-label="Track artist"
                placeholder="Artist"
                className="flex-1 min-w-0 bg-transparent text-xs text-[#9CA3AF] border-b border-transparent focus:border-white/20 focus:outline-none truncate"
              />
              <input
                type="text"
                value={track.language}
                onChange={(e) => onMetaChange({ language: e.target.value })}
                aria-label="Track language"
                placeholder="Lang"
                className="w-20 bg-[#0E1013] px-2 py-0.5 rounded text-[11px] text-[#9CA3AF] border border-white/8 focus:outline-none"
              />
            </div>
            <div className="text-[11px] text-[#6B7280] font-mono-tabular">
              {track.format} · {track.durationSec.toFixed(1)}s · {(track.sampleRate / 1000).toFixed(1)} kHz
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const UploadDeck: React.FC<Props> = ({
  tracks,
  showTrackC,
  onShowTrackC,
  onUploadFile,
  onUpdateMeta,
  onRemoveTrack,
  onClearAll,
  onAnalyze,
  onOpenCaseStudy,
  uploadingSlot,
  analyzing,
  backendOnline,
}) => {
  const { lang } = useI18n();
  const [includeStems, setIncludeStems] = useState(true);
  const hasTwo = Boolean(tracks.A && tracks.B);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-editorial text-3xl sm:text-4xl text-[#F2F1EE] tracking-tight">
            {lang === 'zh' ? '双歌曲通用音乐分析工作台' : 'Universal Dual-Song Music Analysis'}
          </h1>
          <p className="text-xs sm:text-sm text-[#9CA3AF] mt-1">
            {lang === 'zh'
              ? '上传任意两首真实歌曲，自动完成波形提取、BPM/调性、pYIN 旋律、和弦时间轴、多维相似度与 Demucs 人声分离。'
              : 'Upload any two recordings to extract real BPM, key, pYIN melody, chord progressions, pairwise similarity, and Demucs stems.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenCaseStudy}
            className="px-3 py-1.5 rounded-md bg-[#15181D] border border-white/10 hover:border-[#C8A977]/60 text-xs text-[#F2F1EE] flex items-center gap-1.5 transition-colors"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#C8A977]" />
            <span>{lang === 'zh' ? '查看 1989 课程案例' : 'Open Built-in 1989 Case Study'}</span>
          </button>

          {!showTrackC && (
            <button
              type="button"
              onClick={onShowTrackC}
              className="px-3 py-1.5 rounded-md border border-white/10 hover:border-white/25 text-xs text-[#9CA3AF] hover:text-[#F2F1EE] flex items-center gap-1 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'zh' ? '添加第三首对比' : 'Add Comparison Track'}</span>
            </button>
          )}

          {(tracks.A || tracks.B || tracks.C) && (
            <button
              type="button"
              onClick={onClearAll}
              className="px-3 py-1.5 rounded-md text-xs text-[#9CA3AF] hover:text-[#D4894A] transition-colors"
            >
              {lang === 'zh' ? '清空项目' : 'Clear Project'}
            </button>
          )}
        </div>
      </div>

      {/* Upload Grid */}
      <div className={`grid grid-cols-1 gap-4 ${showTrackC ? 'lg:grid-cols-3' : 'md:grid-cols-2'}`}>
        <TrackDropSlot
          slot="A"
          track={tracks.A}
          isUploading={uploadingSlot === 'A'}
          onFile={(f) => void onUploadFile(f, 'A')}
          onMetaChange={(patch) => tracks.A && void onUpdateMeta(tracks.A.trackId, 'A', patch)}
          onRemove={() => onRemoveTrack('A')}
        />
        <TrackDropSlot
          slot="B"
          track={tracks.B}
          isUploading={uploadingSlot === 'B'}
          onFile={(f) => void onUploadFile(f, 'B')}
          onMetaChange={(patch) => tracks.B && void onUpdateMeta(tracks.B.trackId, 'B', patch)}
          onRemove={() => onRemoveTrack('B')}
        />
        {showTrackC && (
          <TrackDropSlot
            slot="C"
            track={tracks.C}
            isUploading={uploadingSlot === 'C'}
            onFile={(f) => void onUploadFile(f, 'C')}
            onMetaChange={(patch) => tracks.C && void onUpdateMeta(tracks.C.trackId, 'C', patch)}
            onRemove={() => onRemoveTrack('C')}
          />
        )}
      </div>

      {/* Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="text-xs text-[#6B7280] flex items-center gap-2">
          <Music2 className="w-3.5 h-3.5 text-[#9CA3AF]" />
          <span>
            {!backendOnline
              ? lang === 'zh'
                ? 'FastAPI 后端未连接，请先运行 npm start 启动前后端。'
                : 'Backend offline. Run npm start to connect the MIR engine.'
              : hasTwo
                ? lang === 'zh'
                  ? '两首真实录音已就绪；勾选右侧可同时分离人声与伴奏。'
                  : 'Tracks ready. Optionally include Demucs stem separation before analyzing.'
                : lang === 'zh'
                  ? '请至少上传 Track A 与 Track B 两首歌曲。'
                  : 'Upload both Track A and Track B to begin dual-song comparison.'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-[#9CA3AF] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeStems}
              onChange={(e) => setIncludeStems(e.target.checked)}
              className="accent-[#C8A977]"
            />
            <span>{lang === 'zh' ? '同时运行 Demucs 人声/伴奏分离（默认开启）' : 'Include Demucs stem separation (Default ON)'}</span>
          </label>

          <button
            type="button"
            disabled={!hasTwo || analyzing || !backendOnline}
            onClick={() => onAnalyze(false, includeStems)}
            className="px-6 py-2.5 rounded-lg bg-[#C8A977] hover:bg-[#d5b889] disabled:opacity-35 text-[#0E1013] text-xs sm:text-sm font-medium flex items-center gap-2 transition-colors"
          >
            <Sparkles className="w-4 h-4" />
            <span>
              {analyzing
                ? lang === 'zh'
                  ? '正在分析音频...'
                  : 'Analyzing Music...'
                : lang === 'zh'
                  ? 'Analyze Music · 开始分析'
                  : 'Analyze Music'}
            </span>
          </button>
        </div>
      </div>
    </section>
  );
};
