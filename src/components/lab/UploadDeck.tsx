import React, { useRef, useState } from 'react';
import { Upload, Plus, X, Sparkles, RefreshCw, Disc3 } from 'lucide-react';
import { SONG_LANGUAGES, TrackSlot, UploadedTrack } from '@/types/lab';
import { useI18n } from '@/i18n/I18nContext';

interface Props {
  tracks: Partial<Record<TrackSlot, UploadedTrack>>;
  showTrackC: boolean;
  onShowTrackC: () => void;
  onUploadFile: (file: File, slot: TrackSlot) => Promise<void>;
  onUpdateMeta: (
    trackId: string,
    slot: TrackSlot,
    patch: { title?: string; artist?: string; language?: string; album?: string; year?: string }
  ) => Promise<void>;
  onRemoveTrack: (slot: TrackSlot) => void;
  onClearAll: () => void;
  onAnalyze: (forceRecompute?: boolean, runStems?: boolean) => void;
  uploadingSlot: TrackSlot | null;
  analyzing: boolean;
  backendOnline: boolean;
}

const SLOT_CONFIG: Record<TrackSlot, { titleEn: string; titleZh: string; color: string }> = {
  A: { titleEn: 'Track A — Reference Music', titleZh: 'Track A — 参考基准曲目', color: '#5D93C4' },
  B: { titleEn: 'Track B — Comparison Music', titleZh: 'Track B — 对比分析曲目', color: '#D4894A' },
  C: { titleEn: 'Track C — Optional Third Version', titleZh: 'Track C — 可选第三版本', color: '#5AA382' },
};

const TrackDropSlot: React.FC<{
  slot: TrackSlot;
  track?: UploadedTrack;
  isUploading: boolean;
  onFile: (f: File) => void;
  onMetaChange: (patch: { title?: string; artist?: string; language?: string; album?: string; year?: string }) => void;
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
      className={`studio-surface p-4 transition-colors ${dragging ? 'border-[#C8A977] bg-[#1D2128]' : ''}`}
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

      <div className="flex items-center justify-between mb-2.5">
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
              className="text-[#6B7280] hover:text-[#D4894A] p-1 rounded"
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
          className="w-full py-6 px-4 rounded-lg border border-dashed border-white/12 hover:border-white/25 bg-[#0E1013]/60 flex flex-col items-center justify-center gap-1.5 text-center"
        >
          <Upload className="w-5 h-5" style={{ color: cfg.color }} />
          <div className="text-xs text-[#F2F1EE] font-medium">
            {isUploading
              ? lang === 'zh'
                ? '正在解码与读取封面...'
                : 'Decoding audio & metadata...'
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

          <div className="flex-1 min-w-0 space-y-1">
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
                value={track.year ?? ''}
                onChange={(e) => onMetaChange({ year: e.target.value })}
                aria-label="Year"
                placeholder="Year"
                className="w-14 bg-[#0E1013] px-1.5 py-0.5 rounded text-[11px] text-[#9CA3AF] border border-white/8"
              />
              <select
                value={SONG_LANGUAGES.some((l) => l.code === track.language) ? track.language : 'unknown'}
                onChange={(e) => onMetaChange({ language: e.target.value })}
                aria-label="Vocal Language"
                className="bg-[#0E1013] px-1.5 py-0.5 rounded text-[11px] text-[#9CA3AF] border border-white/8 focus:border-[#C8A977] focus:outline-none max-w-[130px]"
              >
                {SONG_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {lang === 'zh' ? l.zh : l.en}
                  </option>
                ))}
              </select>
            </div>
            <div className="text-[11px] text-[#6B7280] font-mono-tabular truncate">
              {track.format} · {track.durationSec.toFixed(1)}s{track.album ? ` · ${track.album}` : ''}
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
  uploadingSlot,
  analyzing,
  backendOnline,
}) => {
  const { lang } = useI18n();
  const [includeStems, setIncludeStems] = useState(true);
  const hasTwo = Boolean(tracks.A && tracks.B);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-editorial text-3xl sm:text-4xl text-[#F2F1EE] tracking-tight">
            {lang === 'zh' ? '旋律有国籍吗？— 双歌曲音乐研究工作台' : 'Does a Melody Have a Nationality? — Music Lab'}
          </h1>
          <p className="text-xs sm:text-sm text-[#9CA3AF] mt-0.5">
            {lang === 'zh'
              ? '探索两首歌曲：保留了什么？改变了什么？以及它们之间的音乐与历史文化联系。'
              : 'Upload any two recordings (or load the 1989 Case Study) to discover what is preserved, what changed, and what connects them.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!showTrackC && (
            <button
              type="button"
              onClick={onShowTrackC}
              className="px-3 py-1.5 rounded-md border border-white/10 hover:border-white/25 text-xs text-[#9CA3AF] hover:text-[#F2F1EE] flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'zh' ? '添加第三首对比' : 'Add Third Track'}</span>
            </button>
          )}
          {(tracks.A || tracks.B || tracks.C) && (
            <button
              type="button"
              onClick={onClearAll}
              className="px-3 py-1.5 rounded-md text-xs text-[#9CA3AF] hover:text-[#D4894A]"
            >
              {lang === 'zh' ? '清空项目' : 'Clear'}
            </button>
          )}
        </div>
      </div>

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

      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-xs text-[#9CA3AF] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={includeStems}
            onChange={(e) => setIncludeStems(e.target.checked)}
            className="accent-[#C8A977]"
          />
          <span>
            {lang === 'zh'
              ? '优先运行 Demucs 人声/伴奏分离（推荐，显著提高主唱旋律与和弦准确度）'
              : 'Run Demucs vocal & instrumental separation first (Recommended for clean melody & chords)'}
          </span>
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
                ? '正在分析与检索...'
                : 'Analyzing & Discovering...'
              : lang === 'zh'
                ? 'Analyze & Discover · 分析与溯源'
                : 'Analyze & Discover'}
          </span>
        </button>
      </div>
    </section>
  );
};
