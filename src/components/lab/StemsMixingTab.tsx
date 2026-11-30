import React, { useState } from 'react';
import { Play, Layers, AlertTriangle, Sparkles, ArrowLeftRight, Volume2, Sliders } from 'lucide-react';
import { RemixResponse, TrackSlot, UploadedTrack } from '@/types/lab';
import { api } from '@/api/client';
import { useAudio } from '@/audio/AudioContext';
import { useI18n } from '@/i18n/I18nContext';
import { WaveformCanvas } from '@/components/viz/WaveformCanvas';

interface Props {
  tracks: Partial<Record<TrackSlot, UploadedTrack>>;
  onTrackUpdated: (slot: TrackSlot, track: UploadedTrack) => void;
}

const MATRIX_ROWS = [
  { key: 'working', labelEn: 'Full Recording', labelZh: '完整录音', descEn: 'Original real master mix', descZh: '真实完整人声与伴奏' },
  { key: 'vocals', labelEn: 'Isolated Vocals', labelZh: '纯人声轨', descEn: 'Demucs htdemucs vocals', descZh: 'Demucs 分离真人主唱人声' },
  { key: 'instrumental', labelEn: 'Instrumental', labelZh: '纯伴奏轨', descEn: 'Drums + Bass + Other sum', descZh: '非人声真实伴奏织体' },
  { key: 'drums', labelEn: 'Drums & Percussion', labelZh: '鼓组打击乐', descEn: 'Isolated percussion', descZh: '分离后独立鼓组' },
  { key: 'bass', labelEn: 'Bass', labelZh: '贝斯低音轨', descEn: 'Isolated low end', descZh: '分离后独立贝斯' },
  { key: 'other', labelEn: 'Other Instruments', labelZh: '弦乐 / 吉他 / 合成器', descEn: 'Harmonic instruments', descZh: '其他旋律与和声乐器' },
];

const DAW_LANES = [
  { key: 'vocals', labelEn: 'Vocals (Lead)', labelZh: '主唱人声轨', color: '#F2F1EE' },
  { key: 'drums', labelEn: 'Drums & Percussion', labelZh: '鼓组打击乐', color: '#5D93C4' },
  { key: 'bass', labelEn: 'Bass', labelZh: '贝斯低音轨', color: '#5AA382' },
  { key: 'other', labelEn: 'Other Instruments', labelZh: '弦乐 / 吉他 / 键盘', color: '#D4894A' },
];

export const StemsMixingTab: React.FC<Props> = ({ tracks, onTrackUpdated }) => {
  const { engine, state } = useAudio();
  const { lang } = useI18n();
  const [separatingSlot, setSeparatingSlot] = useState<TrackSlot | null>(null);
  const [dawSlot, setDawSlot] = useState<TrackSlot>('A');

  const [vocalSlot, setVocalSlot] = useState<'A' | 'B'>('B');
  const [instSlot, setInstSlot] = useState<'A' | 'B'>('A');
  const [startSec, setStartSec] = useState(0);
  const [durationSec, setDurationSec] = useState(16);
  const [rendering, setRendering] = useState(false);
  const [remixRes, setRemixRes] = useState<RemixResponse | null>(null);
  const [abOriginal, setAbOriginal] = useState(false);

  const activeSlots = (['A', 'B', 'C'] as TrackSlot[]).filter((s) => Boolean(tracks[s]));
  if (activeSlots.length === 0) return null;

  const slotColor = (s: TrackSlot) => (s === 'A' ? '#5D93C4' : s === 'B' ? '#D4894A' : '#5AA382');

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

  const handlePlayAllStems = (slot: TrackSlot) => {
    const trk = tracks[slot];
    if (!trk || trk.stemsStatus !== 'ready') return;
    setDawSlot(slot);
    const stemUrls: Record<string, string> = {};
    for (const st of ['vocals', 'drums', 'bass', 'other']) {
      if (trk.availableStems.includes(st)) {
        stemUrls[st] = `/api/tracks/${trk.trackId}/audio/${st}`;
      }
    }
    void engine.playUrlStems(
      trk.trackId,
      `${slot} Stems: ${trk.title}`,
      slotColor(slot),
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

  const dawTrack = tracks[dawSlot] ?? tracks.A!;
  const isDawPlayingThis = state.mode === 'url_stems' && state.customTrackId === dawTrack.trackId;
  const dawProgress =
    dawTrack.durationSec > 0 && state.customTrackId === dawTrack.trackId
      ? state.currentTime / dawTrack.durationSec
      : 0;

  return (
    <div className="space-y-8">
      {/* 1. 2D Music Comparison Matrix (matching Case Study 3.2) */}
      <div className="studio-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-medium text-[#F2F1EE]">
              {lang === 'zh'
                ? '音乐分层对照矩阵 (上传歌曲 × 真实分轨层次)'
                : '2D Music Comparison Matrix (Uploaded Tracks × Real Stems)'}
            </h3>
            <p className="text-[11px] text-[#9CA3AF] mt-0.5">
              {lang === 'zh'
                ? '使用真实 Demucs (htdemucs) 模型分离真人声、鼓、贝斯与伴奏。点击任意就绪单元格即播放真实录音分轨。'
                : 'Powered by real Demucs (htdemucs) source separation—click any ready cell to audition the true isolated recording.'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {activeSlots.map((slot) => {
              const trk = tracks[slot]!;
              return (
                <button
                  key={slot}
                  type="button"
                  disabled={separatingSlot === slot}
                  onClick={() => void handleRunStems(slot)}
                  className="px-3 py-1.5 rounded-md bg-[#0E1013] border border-white/10 hover:border-[#C8A977] text-xs text-[#F2F1EE] flex items-center gap-1.5 transition-colors"
                >
                  <Layers className="w-3.5 h-3.5" style={{ color: slotColor(slot) }} />
                  <span>
                    {separatingSlot === slot
                      ? lang === 'zh'
                        ? `Track ${slot} 分离中...`
                        : `Separating ${slot}...`
                      : trk.stemsStatus === 'ready'
                        ? lang === 'zh'
                          ? `重新分离 ${slot}`
                          : `Re-run Demucs ${slot}`
                        : lang === 'zh'
                          ? `分离 Track ${slot} 人声/伴奏`
                          : `Separate Track ${slot}`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Status messages per track */}
        {activeSlots.some((s) => tracks[s]?.stemsMessage) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
            {activeSlots.map((s) => {
              const trk = tracks[s]!;
              if (!trk.stemsMessage) return null;
              return (
                <div
                  key={s}
                  className={`p-2.5 rounded-md ${
                    trk.stemsStatus === 'ready'
                      ? 'bg-[#5AA382]/12 text-[#8FC5AF]'
                      : 'bg-[#D4894A]/12 text-[#D4894A]'
                  }`}
                >
                  Track {s}: {trk.stemsMessage}
                </div>
              );
            })}
          </div>
        )}

        <div className="overflow-x-auto studio-inset">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="hairline-b text-xs text-[#9CA3AF]">
                <th className="p-3.5 w-56">{lang === 'zh' ? '音频组成层次' : 'Audio Layer'}</th>
                {activeSlots.map((slot) => {
                  const trk = tracks[slot]!;
                  return (
                    <th key={slot} className="p-3.5 border-l border-white/8">
                      <div className="flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: slotColor(slot) }} />
                        <span className="text-[#F2F1EE] font-medium">{slot} · {trk.title}</span>
                      </div>
                      <div className="text-[11px] text-[#6B7280] font-normal mt-0.5">{trk.artist}</div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {MATRIX_ROWS.map((row) => (
                <tr key={row.key} className="hairline-b last:border-b-0">
                  <td className="p-3.5">
                    <div className="text-xs font-medium text-[#F2F1EE]">
                      {lang === 'zh' ? row.labelZh : row.labelEn}
                    </div>
                    <div className="text-[11px] text-[#6B7280]">
                      {lang === 'zh' ? row.descZh : row.descEn}
                    </div>
                  </td>
                  {activeSlots.map((slot) => {
                    const trk = tracks[slot]!;
                    const available = trk.availableStems.includes(row.key);
                    const cellId = `${trk.trackId}_${row.key}`;
                    const isPlayingCell =
                      state.isPlaying &&
                      state.mode === 'url' &&
                      (row.key === 'working'
                        ? state.customTrackId === trk.trackId
                        : state.customTrackId === cellId);

                    return (
                      <td key={slot} className="p-2.5 border-l border-white/8">
                        {available ? (
                          <button
                            type="button"
                            onClick={() =>
                              void engine.playUrl(`/api/tracks/${trk.trackId}/audio/${row.key}`, {
                                label: `${slot} · ${lang === 'zh' ? row.labelZh : row.labelEn} (${trk.title})`,
                                color: slotColor(slot),
                                trackId: row.key === 'working' ? trk.trackId : cellId,
                              })
                            }
                            className={`w-full py-2 px-3 rounded-md border flex items-center justify-between text-xs transition-colors ${
                              isPlayingCell
                                ? 'bg-[#232830] border-[#C8A977] text-[#F2F1EE]'
                                : 'bg-[#15181D] border-white/8 text-[#9CA3AF] hover:text-[#F2F1EE] hover:border-white/20'
                            }`}
                          >
                            <span>{lang === 'zh' ? row.labelZh : row.labelEn}</span>
                            <Play className="w-3.5 h-3.5" style={{ color: slotColor(slot) }} />
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={separatingSlot === slot}
                            onClick={() => void handleRunStems(slot)}
                            className="w-full py-2 px-3 rounded-md border border-dashed border-white/10 text-[11px] text-[#6B7280] hover:text-[#C8A977] hover:border-[#C8A977]/50 transition-colors"
                          >
                            {separatingSlot === slot
                              ? lang === 'zh'
                                ? 'Demucs 分离中...'
                                : 'Running Demucs...'
                              : lang === 'zh'
                                ? '点击运行 Demucs 分离'
                                : 'Click to separate via Demucs'}
                          </button>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2. Multi-Track Audio Workstation (DAW) matching Case Study 3.3 */}
      <div className="studio-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 hairline-b">
          <div>
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#C8A977]" />
              <h3 className="text-sm font-medium text-[#F2F1EE]">
                {lang === 'zh' ? '真实音频多轨工作站 (DAW)' : 'Multi-Stem Audio Workstation (DAW)'}
              </h3>
            </div>
            <p className="text-[11px] text-[#9CA3AF] mt-0.5">
              {lang === 'zh'
                ? '同步播放四条 Demucs 真实分轨，支持独立静音 (M)、独奏 (S) 与电平推子。'
                : 'Play all 4 real Demucs stems in sample sync with independent Mute (M), Solo (S), and Gain faders.'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {activeSlots.map((slot) => {
              const trk = tracks[slot]!;
              const ready = trk.stemsStatus === 'ready';
              return (
                <button
                  key={slot}
                  type="button"
                  disabled={!ready}
                  onClick={() => handlePlayAllStems(slot)}
                  className={`px-3 py-1.5 rounded-md border text-xs flex items-center gap-1.5 disabled:opacity-40 ${
                    dawSlot === slot && isDawPlayingThis
                      ? 'bg-[#232830] border-[#C8A977] text-[#F2F1EE]'
                      : 'bg-[#0E1013] border-white/10 text-[#9CA3AF] hover:text-[#F2F1EE]'
                  }`}
                >
                  <Play className="w-3 h-3" style={{ color: slotColor(slot) }} />
                  <span>{slot} · {trk.title}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="studio-inset p-3">
          <div className="flex justify-between font-mono-tabular text-[10px] text-[#6B7280] mb-1">
            <span>STEM BUS · {dawTrack.title}</span>
            <span>{dawTrack.stemsStatus === 'ready' ? 'DEMUCS REAL STEMS' : 'SEPARATION NOT RUN YET'}</span>
          </div>
          <WaveformCanvas
            peaks={dawTrack.waveformPeaks}
            progress={dawProgress}
            color={slotColor(dawSlot)}
            height={56}
            onSeekRatio={(r) => {
              if (isDawPlayingThis) engine.seek(r * dawTrack.durationSec);
            }}
          />
        </div>

        <div className="space-y-2">
          {DAW_LANES.map((lane) => {
            const stemCfg = isDawPlayingThis ? state.customStems[lane.key] : undefined;
            return (
              <div
                key={lane.key}
                className="studio-inset px-4 py-2.5 grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
              >
                <div className="md:col-span-4 flex items-center gap-2.5">
                  <span className="w-1.5 h-5 rounded-xs" style={{ backgroundColor: lane.color }} />
                  <div>
                    <div className="text-xs font-medium text-[#F2F1EE]">
                      {lang === 'zh' ? lane.labelZh : lane.labelEn}
                    </div>
                    <div className="font-mono-tabular text-[10px] text-[#6B7280]">
                      {stemCfg ? `GAIN ${Math.round(stemCfg.gain * 100)}%` : 'READY AFTER SEPARATION'}
                    </div>
                  </div>
                </div>

                <div className="md:col-span-3 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!stemCfg}
                    onClick={() => stemCfg && engine.updateUrlStem(lane.key, { muted: !stemCfg.muted })}
                    className={`w-8 h-7 rounded font-mono-tabular text-xs border disabled:opacity-35 ${
                      stemCfg?.muted
                        ? 'border-[#D4894A] bg-[#D4894A]/20 text-[#D4894A]'
                        : 'border-white/10 text-[#9CA3AF]'
                    }`}
                  >
                    M
                  </button>
                  <button
                    type="button"
                    disabled={!stemCfg}
                    onClick={() => stemCfg && engine.updateUrlStem(lane.key, { solo: !stemCfg.solo })}
                    className={`w-8 h-7 rounded font-mono-tabular text-xs border disabled:opacity-35 ${
                      stemCfg?.solo
                        ? 'border-[#C8A977] bg-[#C8A977]/20 text-[#C8A977]'
                        : 'border-white/10 text-[#9CA3AF]'
                    }`}
                  >
                    S
                  </button>
                </div>

                <div className="md:col-span-5 flex items-center gap-3">
                  <Volume2 className="w-3.5 h-3.5 text-[#6B7280] shrink-0" />
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    disabled={!stemCfg}
                    value={stemCfg?.gain ?? 0.9}
                    onChange={(e) =>
                      engine.updateUrlStem(lane.key, { gain: parseFloat(e.target.value) })
                    }
                    className="studio-fader w-full"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Experimental Phrase Remix Console */}
      {tracks.A && tracks.B && (
        <div className="studio-surface p-5 space-y-4">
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
            {(tracks[vocalSlot]?.stemsStatus !== 'ready' || tracks[instSlot]?.stemsStatus !== 'ready') && (
              <p className="text-[11px] text-[#D4894A] mt-1">
                {lang === 'zh'
                  ? '建议先对两首歌曲运行上方 Demucs 分离，混音才能精准嫁接纯人声与纯伴奏。'
                  : 'Tip: Run Demucs stem separation above first so the mixer combines true isolated vocals and instrumentals.'}
              </p>
            )}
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
              <span className="text-[#9CA3AF]">{lang === 'zh' ? '切片时长 (8–20秒)' : 'Duration (8–20s)'}</span>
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
                      color: slotColor(vocalSlot),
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
