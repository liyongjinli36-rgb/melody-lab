import React, { useState } from 'react';
import { Upload, Mic, Check, AlertCircle } from 'lucide-react';
import { LyricsPayload, PairComparisonResult, TrackSlot, UploadedTrack } from '@/types/lab';
import { api } from '@/api/client';
import { useI18n } from '@/i18n/I18nContext';

interface Props {
  tracks: Partial<Record<TrackSlot, UploadedTrack>>;
  lyricsByTrack: Record<string, LyricsPayload>;
  onUpdateLyrics: (trackId: string, payload: LyricsPayload) => void;
  onSimilarityUpdated: (comp: PairComparisonResult) => void;
}

export const LyricsLanguageTab: React.FC<Props> = ({
  tracks,
  lyricsByTrack,
  onUpdateLyrics,
  onSimilarityUpdated,
}) => {
  const { lang } = useI18n();
  const [draftText, setDraftText] = useState<Record<string, string>>({});
  const [busyTrack, setBusyTrack] = useState<string | null>(null);
  const [consentOpenFor, setConsentOpenFor] = useState<string | null>(null);

  const activeTracks = (['A', 'B'] as TrackSlot[])
    .map((s) => tracks[s])
    .filter((t): t is UploadedTrack => Boolean(t));

  if (activeTracks.length === 0) return null;

  const refreshSimilarityIfBoth = async () => {
    if (tracks.A && tracks.B) {
      try {
        const comp = await api.recomputeLyricSimilarity([tracks.A.trackId, tracks.B.trackId]);
        onSimilarityUpdated(comp);
      } catch {
        // ignore if audio analysis not completed yet
      }
    }
  };

  const handleSaveManual = async (trackId: string, mode: 'manual' | 'txt' | 'lrc', content: string) => {
    setBusyTrack(trackId);
    try {
      const res = await api.saveOrTranscribeLyrics(trackId, { mode, content });
      onUpdateLyrics(trackId, res);
      await refreshSimilarityIfBoth();
    } finally {
      setBusyTrack(null);
    }
  };

  const handleFileImport = async (trackId: string, file: File) => {
    const raw = await file.text();
    const isLrc = file.name.toLowerCase().endsWith('.lrc');
    setDraftText((prev) => ({ ...prev, [trackId]: raw }));
    await handleSaveManual(trackId, isLrc ? 'lrc' : 'txt', raw);
  };

  const handleAutoTranscribe = async (
    track: UploadedTrack,
    mode: 'auto_local_whisper' | 'auto_external_asr',
    consent = false
  ) => {
    setBusyTrack(track.trackId);
    setConsentOpenFor(null);
    try {
      const res = await api.saveOrTranscribeLyrics(track.trackId, {
        mode,
        languageHint: track.language !== 'Unknown' ? track.language : undefined,
        consentExternalAsr: consent,
      });
      onUpdateLyrics(track.trackId, res);
      if (res.text) {
        setDraftText((prev) => ({ ...prev, [track.trackId]: res.text }));
      }
      await refreshSimilarityIfBoth();
    } finally {
      setBusyTrack(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {activeTracks.map((trk) => {
          const saved = lyricsByTrack[trk.trackId];
          const textValue = draftText[trk.trackId] ?? saved?.text ?? '';
          const color = trk.slot === 'A' ? '#5D93C4' : '#D4894A';

          return (
            <div key={trk.trackId} className="studio-surface p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-medium" style={{ color }}>
                    Track {trk.slot} · {trk.language}
                  </div>
                  <h3 className="text-base font-medium text-[#F2F1EE]">{trk.title}</h3>
                </div>

                {saved?.needsReview && (
                  <span className="px-2 py-0.5 rounded-full bg-[#D4894A]/15 text-[#D4894A] text-[10px]">
                    {lang === 'zh' ? '自动转录 · 待人工校对' : 'Auto Transcript · Needs Proofreading'}
                  </span>
                )}
              </div>

              {/* Action Row: TXT/LRC Upload + Local Whisper + External ASR */}
              <div className="flex flex-wrap gap-2">
                <label className="px-2.5 py-1.5 rounded-md bg-[#0E1013] border border-white/10 hover:border-white/25 text-xs text-[#F2F1EE] flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-[#C8A977]" />
                  <span>{lang === 'zh' ? '导入 TXT / LRC' : 'Import TXT / LRC'}</span>
                  <input
                    type="file"
                    accept=".txt,.lrc"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files?.[0]) void handleFileImport(trk.trackId, e.target.files[0]);
                      e.target.value = '';
                    }}
                  />
                </label>

                <button
                  type="button"
                  disabled={busyTrack === trk.trackId}
                  onClick={() => void handleAutoTranscribe(trk, 'auto_local_whisper')}
                  className="px-2.5 py-1.5 rounded-md bg-[#0E1013] border border-white/10 hover:border-white/25 text-xs text-[#9CA3AF] hover:text-[#F2F1EE] flex items-center gap-1.5"
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>{lang === 'zh' ? '本地 Whisper 转录' : 'Local Whisper'}</span>
                </button>

                <button
                  type="button"
                  disabled={busyTrack === trk.trackId}
                  onClick={() => setConsentOpenFor(trk.trackId)}
                  className="px-2.5 py-1.5 rounded-md bg-[#0E1013] border border-white/10 hover:border-white/25 text-xs text-[#9CA3AF] hover:text-[#F2F1EE]"
                >
                  {lang === 'zh' ? '外部 ASR (需授权)' : 'External ASR'}
                </button>
              </div>

              {/* Explicit Consent Prompt before External Audio Transmission */}
              {consentOpenFor === trk.trackId && (
                <div className="p-3 rounded-md bg-[#D4894A]/12 border border-[#D4894A]/40 space-y-2 text-xs">
                  <div className="flex items-start gap-2 text-[#F2F1EE]">
                    <AlertCircle className="w-4 h-4 text-[#D4894A] shrink-0 mt-0.5" />
                    <span>
                      {lang === 'zh'
                        ? '外部 ASR 会将您的音频文件发送至第三方 API 服务（需要在后端配置 EXTERNAL_ASR_URL）。确认授权发送吗？'
                        : 'External ASR transmits your audio file to a third-party speech API (requires EXTERNAL_ASR_URL on backend). Confirm consent?'}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handleAutoTranscribe(trk, 'auto_external_asr', true)}
                      className="px-3 py-1 rounded bg-[#D4894A] text-[#0E1013] font-medium"
                    >
                      {lang === 'zh' ? '同意并转录' : 'Consent & Transcribe'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConsentOpenFor(null)}
                      className="px-3 py-1 rounded bg-[#0E1013] text-[#9CA3AF]"
                    >
                      {lang === 'zh' ? '取消' : 'Cancel'}
                    </button>
                  </div>
                </div>
              )}

              {/* Paste & Proofread Box */}
              <textarea
                rows={7}
                value={textValue}
                onChange={(e) =>
                  setDraftText((prev) => ({ ...prev, [trk.trackId]: e.target.value }))
                }
                placeholder={
                  lang === 'zh'
                    ? '在此粘贴歌词、或对自动转录结果进行人工校对...'
                    : 'Paste lyrics here or proofread automatic transcription...'
                }
                className="w-full p-3 rounded-lg bg-[#0E1013] border border-white/10 text-xs text-[#F2F1EE] leading-relaxed focus:outline-none focus:border-[#C8A977]"
              />

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#9CA3AF]">
                  {saved?.note ?? (lang === 'zh' ? '支持手动编辑与 LRC 时间戳解析' : 'Supports manual editing & LRC timestamps')}
                </span>
                <button
                  type="button"
                  disabled={busyTrack === trk.trackId}
                  onClick={() => void handleSaveManual(trk.trackId, 'manual', textValue)}
                  className="px-3.5 py-1.5 rounded-md bg-[#C8A977] text-[#0E1013] text-xs font-medium flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{lang === 'zh' ? '保存并更新歌词相似度' : 'Save & Update Overlap'}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
