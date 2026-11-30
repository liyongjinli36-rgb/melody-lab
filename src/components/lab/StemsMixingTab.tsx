import React, { useState } from 'react';
import { Play, Layers, AlertTriangle, Sparkles, ArrowLeftRight } from 'lucide-react';
import { RemixResponse, TrackSlot, UploadedTrack } from '@/types/lab';
import { api } from '@/api/client';
import { useAudio } from '@/audio/AudioContext';
import { useI18n } from '@/i18n/I18nContext';

interface Props {
  tracks: Partial<Record<TrackSlot, UploadedTrack>>;
  onTrackUpdated: (slot: TrackSlot, track: UploadedTrack) => void;
}

const STEM_ORDER = ['vocals', 'drums', 'bass', 'other', 'instrumental'];

export const StemsMixingTab: React.FC<Props> = ({ tracks, onTrackUpdated }) => {
  const { engine, state } = useAudio();
  const { lang } = useI18n();
  const [separatingSlot, setSeparatingSlot] = useState<TrackSlot | null>(null);

  // Remix controls
  const [vocalSlot, setVocalSlot] = useState<'A' | 'B'>('B');
  const [instSlot, setInstSlot] = useState<'A' | 'B'>('A');
  const [startSec, setStartSec] = useState(0);
  const [durationSec, setDurationSec] = useState(15);
  const [rendering, setRendering] = useState(false);
  const [remixRes, setRemixRes] = useState<RemixResponse | null>(null);
  const [abOriginal, setAbOriginal] = useState(false);

  const handleRunStems = async (slot: TrackSlot) => {
    const trk = tracks[slot];
    if (!trk) return;
    setSeparatingSlot(slot);
    try {
      const res = await api.runStems(trk.trackId);
      onTrackUpdated(slot, res.track);
    } finally {
      setSeparatingSlot(null);
    }
  };

  const handlePlayAllStems = (trk: UploadedTrack, slot: TrackSlot) => {
    const stemUrls: Record<string, string> = {};
    for (const st of ['vocals', 'drums', 'bass', 'other']) {
      if (trk.availableStems.includes(st)) {
        stemUrls[st] = `/api/tracks/${trk.trackId}/audio/${st}`;
      }
    }
    void engine.playUrlStems(
      trk.trackId,
      `${slot} Stems: ${trk.title}`,
      slot === 'A' ? '#5D93C4' : '#D4894A',
      stemUrls,
      0
    );
  };

  const handleRenderRemix = async (forceIncompatible = false) => {
    const vTrk = tracks[vocalSlot];
    const iTrk = tracks[instSlot];
    if (!vTrk || !iTrk) return;
    setRendering(true);
    try {
      const res = await api.renderRemix({
        vocalTrackId: vTrk.trackId,
        instrumentalTrackId: iTrk.trackId,
        startSec,
        durationSec,
        forceIncompatible,
      });
      setRemixRes(res);
      if (res.status === 'ready' && res.audioUrl) {
        setAbOriginal(false);
        void engine.playUrl(res.audioUrl, {
          label: `Experimental Mix (${vocalSlot} Vox + ${instSlot} Inst)`,
          color: '#C8A977',
          trackId: 'remix',
        });
      }
    } finally {
      setRendering(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Section 1: Demucs Source Separation & Multi-Stem Player */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {(['A', 'B'] as TrackSlot[]).map((slot) => {
          const trk = tracks[slot];
          if (!trk) return null;
          const color = slot === 'A' ? '#5D93C4' : '#D4894A';
          const hasStems = trk.stemsStatus === 'ready';
          const isStemsPlaying = state.mode === 'url_stems' && state.customTrackId === trk.trackId;

          return (
            <div key={trk.trackId} className="studio-surface p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-medium" style={{ color }}>
                    Track {slot} · Demucs Stems
                  </div>
                  <h3 className="text-base font-medium text-[#F2F1EE]">{trk.title}</h3>
                </div>

                <div className="flex gap-2">
                  {hasStems && (
                    <button
                      type="button"
                      onClick={() => handlePlayAllStems(trk, slot)}
                      className="px-3 py-1.5 rounded-md bg-[#C8A977] text-[#0E1013] text-xs font-medium flex items-center gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{lang === 'zh' ? '多轨同步播放' : 'Play Multi-Stem Mix'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={separatingSlot === slot}
                    onClick={() => void handleRunStems(slot)}
                    className="px-3 py-1.5 rounded-md bg-[#0E1013] border border-white/10 hover:border-white/25 text-xs text-[#F2F1EE] flex items-center gap-1.5"
                  >
                    <Layers className="w-3.5 h-3.5 text-[#C8A977]" />
                    <span>
                      {separatingSlot === slot
                        ? lang === 'zh'
                          ? 'Demucs 分离中...'
                          : 'Separating...'
                        : hasStems
                          ? lang === 'zh'
                            ? '重新分离'
                            : 'Re-run Demucs'
                          : lang === 'zh'
                            ? '运行 Demucs 音源分离'
                            : 'Run Demucs Separation'}
                    </span>
                  </button>
                </div>
              </div>

              {trk.stemsMessage && (
                <div
                  className={`p-3 rounded-md text-xs ${
                    trk.stemsStatus === 'ready'
                      ? 'bg-[#5AA382]/12 text-[#8FC5AF]'
                      : 'bg-[#D4894A]/12 text-[#D4894A]'
                  }`}
                >
                  {trk.stemsMessage}
                </div>
              )}

              {hasStems ? (
                <div className="space-y-2">
                  {STEM_ORDER.map((stemName) => {
                    const stemCfg = isStemsPlaying ? state.customStems[stemName] : undefined;
                    return (
                      <div key={stemName} className="studio-inset px-3 py-2 flex items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              void engine.playUrl(`/api/tracks/${trk.trackId}/audio/${stemName}`, {
                                label: `${slot} · ${stemName.toUpperCase()} (${trk.title})`,
                                color,
                                trackId: `${trk.trackId}_${stemName}`,
                              })
                            }
                            className="p-1.5 rounded-full bg-white/8 hover:bg-white/15 text-[#F2F1EE]"
                            title={`Audition ${stemName}`}
                          >
                            <Play className="w-3 h-3" />
                          </button>
                          <span className="capitalize font-medium text-[#F2F1EE] w-24">{stemName}</span>
                        </div>

                        {stemCfg && stemName !== 'instrumental' && (
                          <div className="flex items-center gap-2 flex-1 justify-end">
                            <button
                              type="button"
                              onClick={() => engine.updateUrlStem(stemName, { muted: !stemCfg.muted })}
                              className={`px-2 py-0.5 rounded text-[10px] border ${
                                stemCfg.muted ? 'border-[#D4894A] text-[#D4894A]' : 'border-white/10 text-[#9CA3AF]'
                              }`}
                            >
                              M
                            </button>
                            <button
                              type="button"
                              onClick={() => engine.updateUrlStem(stemName, { solo: !stemCfg.solo })}
                              className={`px-2 py-0.5 rounded text-[10px] border ${
                                stemCfg.solo ? 'border-[#C8A977] text-[#C8A977]' : 'border-white/10 text-[#9CA3AF]'
                              }`}
                            >
                              S
                            </button>
                            <input
                              type="range"
                              min={0}
                              max={1}
                              step={0.01}
                              value={stemCfg.gain}
                              onChange={(e) =>
                                engine.updateUrlStem(stemName, { gain: parseFloat(e.target.value) })
                              }
                              className="studio-fader w-24"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-[#6B7280]">
                  {lang === 'zh'
                    ? '按需启动真实 Demucs (htdemucs) 模型分离人声、鼓、贝斯与伴奏。系统绝不使用普通均衡器伪装音源分离。'
                    : 'Trigger Demucs (htdemucs) on demand to isolate Vocals, Drums, Bass, Other, and Instrumental stems.'}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Section 2: Experimental Phrase Remix Console */}
      {tracks.A && tracks.B && (
        <div className="studio-surface p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs text-[#C8A977]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{lang === 'zh' ? '实验性跨版本乐句混音 (10–20s)' : 'Experimental Cross-Version Phrase Remix (10–20s)'}</span>
              </div>
              <h3 className="text-base font-medium text-[#F2F1EE] mt-0.5">
                {lang === 'zh'
                  ? '人声 × 伴奏调性与节拍适配混音台'
                  : 'Vocal × Instrumental Key & Tempo Alignment Mixer'}
              </h3>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <label className="studio-inset p-3 space-y-1">
              <span className="text-[#9CA3AF]">{lang === 'zh' ? '人声来源' : 'Vocal Source'}</span>
              <select
                value={vocalSlot}
                onChange={(e) => setVocalSlot(e.target.value as 'A' | 'B')}
                className="w-full bg-[#15181D] border border-white/10 rounded px-2 py-1.5 text-[#F2F1EE]"
              >
                <option value="A">Track A · {tracks.A.title}</option>
                <option value="B">Track B · {tracks.B.title}</option>
              </select>
            </label>

            <label className="studio-inset p-3 space-y-1">
              <span className="text-[#9CA3AF]">{lang === 'zh' ? '伴奏来源' : 'Instrumental Source'}</span>
              <select
                value={instSlot}
                onChange={(e) => setInstSlot(e.target.value as 'A' | 'B')}
                className="w-full bg-[#15181D] border border-white/10 rounded px-2 py-1.5 text-[#F2F1EE]"
              >
                <option value="A">Track A · {tracks.A.title}</option>
                <option value="B">Track B · {tracks.B.title}</option>
              </select>
            </label>

            <label className="studio-inset p-3 space-y-1">
              <span className="text-[#9CA3AF]">{lang === 'zh' ? '乐句起始时间 (秒)' : 'Phrase Start (sec)'}</span>
              <input
                type="number"
                min={0}
                step={1}
                value={startSec}
                onChange={(e) => setStartSec(Math.max(0, Number(e.target.value)))}
                className="w-full bg-[#15181D] border border-white/10 rounded px-2 py-1.5 text-[#F2F1EE] font-mono-tabular"
              />
            </label>

            <label className="studio-inset p-3 space-y-1">
              <span className="text-[#9CA3AF]">{lang === 'zh' ? '切片时长 (10–20秒)' : 'Duration (10–20s)'}</span>
              <input
                type="number"
                min={8}
                max={20}
                value={durationSec}
                onChange={(e) => setDurationSec(Math.max(8, Math.min(20, Number(e.target.value))))}
                className="w-full bg-[#15181D] border border-white/10 rounded px-2 py-1.5 text-[#F2F1EE] font-mono-tabular"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={rendering}
              onClick={() => void handleRenderRemix(false)}
              className="px-4 py-2 rounded-md bg-[#C8A977] text-[#0E1013] text-xs font-medium hover:bg-[#d6b98b] disabled:opacity-40"
            >
              {rendering
                ? lang === 'zh'
                  ? '正在适配调性与节拍...'
                  : 'Aligning & Rendering...'
                : lang === 'zh'
                  ? '检查兼容性并生成实验混音'
                  : 'Check Compatibility & Render Mix'}
            </button>

            {remixRes?.status === 'ready' && remixRes.audioUrl && (
              <button
                type="button"
                onClick={() => {
                  const nextAb = !abOriginal;
                  setAbOriginal(nextAb);
                  const origTrack = tracks[vocalSlot]!;
                  if (nextAb) {
                    void engine.playUrl(`/api/tracks/${origTrack.trackId}/audio/working`, {
                      label: `B (Original): ${origTrack.title}`,
                      color: vocalSlot === 'A' ? '#5D93C4' : '#D4894A',
                      trackId: origTrack.trackId,
                      startSec,
                    });
                  } else {
                    void engine.playUrl(remixRes.audioUrl!, {
                      label: `A (Experimental Mix): ${vocalSlot} Vox + ${instSlot} Inst`,
                      color: '#C8A977',
                      trackId: 'remix',
                    });
                  }
                }}
                className="px-3.5 py-2 rounded-md bg-[#1D2128] border border-white/10 text-xs text-[#F2F1EE] flex items-center gap-1.5"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-[#C8A977]" />
                <span>{abOriginal ? 'Playing B (Original)' : 'Playing A (Experimental Mix) · Toggle A/B'}</span>
              </button>
            )}
          </div>

          {remixRes && (
            <div className="studio-inset p-3.5 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={remixRes.compatible ? 'text-[#5AA382]' : 'text-[#D4894A]'}>
                  {remixRes.message}
                </span>
                <span className="font-mono-tabular text-[#9CA3AF]">
                  Shift: {remixRes.semitoneShift >= 0 ? `+${remixRes.semitoneShift}` : remixRes.semitoneShift} st · Tempo: {remixRes.tempoRatio}x · Engine: {remixRes.engine}
                </span>
              </div>
              {remixRes.warnings.length > 0 && (
                <div className="flex items-start gap-2 text-[#D4894A]">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    {remixRes.warnings.map((w, i) => (
                      <div key={i}>{w}</div>
                    ))}
                    {remixRes.status === 'incompatible' && (
                      <button
                        type="button"
                        onClick={() => void handleRenderRemix(true)}
                        className="mt-2 px-3 py-1 rounded bg-[#D4894A]/20 border border-[#D4894A]/50 text-[#F2F1EE]"
                      >
                        {lang === 'zh' ? '仍强制渲染实验样本' : 'Force Experimental Render Anyway'}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
