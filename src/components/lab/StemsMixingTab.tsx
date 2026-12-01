import React, { useEffect, useState } from 'react';
import { Play, Layers, AlertTriangle, Sparkles, ArrowLeftRight, Volume2, Sliders } from 'lucide-react';
import { AlignmentResult, RemixResponse, TrackSlot, UploadedTrack } from '@/types/lab';
import { api } from '@/api/client';
import { useAudio } from '@/audio/AudioContext';
import { useI18n } from '@/i18n/I18nContext';
import { WaveformCanvas } from '@/components/viz/WaveformCanvas';

interface Props {
  tracks: Partial<Record<TrackSlot, UploadedTrack>>;
  alignment?: AlignmentResult | null;
  onTrackUpdated: (slot: TrackSlot, track: UploadedTrack) => void;
}

const MATRIX_ROWS = [
  { key: 'working', labelEn: 'Full Recording', labelZh: '完整录音', descEn: 'Original real master mix', descZh: '真实完整人声与伴奏' },
  { key: 'vocals', labelEn: 'Isolated Vocals', labelZh: '纯人声轨', descEn: 'Demucs htdemucs vocals', descZh: 'Demucs 分离真人主唱人声' },
  { key: 'instrumental', labelEn: 'Instrumental', labelZh: '纯伴奏轨', descEn: 'Drums + Bass + Other sum', descZh: '非人声真实伴奏织体' },
  { key: 'drums', labelEn: 'Drums & Percussion', labelZh: '鼓组打击乐', descEn: 'Isolated percussion', descZh: '分离后独立鼓组' },
  { key: 'bass', labelEn: 'Bass', labelZh: '贝斯低音轨', descEn: 'Isolated low end', descZh: '分离后独立贝斯' },
  { key: 'other', labelEn: 'Other Instruments', labelZh: '其余伴奏乐器轨', descEn: 'Non-drum/bass accompaniment', descZh: '分离所得其余器乐声部（非单一乐器标注）' },
];

const DAW_LANES = [
  { key: 'vocals', labelEn: 'Vocals (Lead)', labelZh: '主唱人声轨', color: '#F2F1EE' },
  { key: 'drums', labelEn: 'Drums & Percussion', labelZh: '鼓组打击乐', color: '#5D93C4' },
  { key: 'bass', labelEn: 'Bass', labelZh: '贝斯低音轨', color: '#5AA382' },
  { key: 'other', labelEn: 'Other Instruments', labelZh: '其余器乐轨', color: '#D4894A' },
];

export const StemsMixingTab: React.FC<Props> = ({ tracks, alignment, onTrackUpdated }) => {
  const { engine, state } = useAudio();
  const { lang } = useI18n();
  const [separatingSlot, setSeparatingSlot] = useState<TrackSlot | null>(null);
  const [dawSlot, setDawSlot] = useState<TrackSlot>('A');

  const phrases = alignment?.phraseWindows ?? [];
  const [selectedPhraseIdx, setSelectedPhraseIdx] = useState<number>(0);

  // Default to Track B Vocals + Track A Instrumental (e.g. Priscilla Chan Cantonese Vocal + Kondo JP Instrumental!)
  const [vocalSlot, setVocalSlot] = useState<'A' | 'B'>('B');
  const [instSlot, setInstSlot] = useState<'A' | 'B'>('A');
  const [vocalStartSec, setVocalStartSec] = useState(60);
  const [vocalEndSec, setVocalEndSec] = useState(76);
  const [instStartSec, setInstStartSec] = useState(60);
  const [instEndSec, setInstEndSec] = useState(76);
  const [rendering, setRendering] = useState(false);
  const [remixRes, setRemixRes] = useState<RemixResponse | null>(null);
  const [abOriginal, setAbOriginal] = useState(false);

  // Auto-populate aligned phrase timestamps when alignment completes
  useEffect(() => {
    if (phrases.length === 0) return;
    // Pick a rich middle phrase (like chorus ~60-90s) if available, else first phrase
    const preferredIdx = phrases.findIndex((p) => p.startA >= 55 && p.startA <= 110);
    const idx = preferredIdx >= 0 ? preferredIdx : 0;
    setSelectedPhraseIdx(idx);
    const p = phrases[idx];
    if (vocalSlot === 'B' && instSlot === 'A') {
      setVocalStartSec(p.startB);
      setVocalEndSec(p.endB);
      setInstStartSec(p.startA);
      setInstEndSec(p.endA);
    } else {
      setVocalStartSec(p.startA);
      setVocalEndSec(p.endA);
      setInstStartSec(p.startB);
      setInstEndSec(p.endB);
    }
  }, [alignment]);

  const activeSlots = (['A', 'B', 'C'] as TrackSlot[]).filter((s) => Boolean(tracks[s]));
  if (activeSlots.length === 0) return null;

  const slotColor = (s: TrackSlot) => (s === 'A' ? '#5D93C4' : s === 'B' ? '#D4894A' : '#5AA382');
  const bothStemsReady = Boolean(tracks.A?.stemsStatus === 'ready' && tracks.B?.stemsStatus === 'ready');

  const applyPhraseToRemix = (idx: number, vSlot = vocalSlot, iSlot = instSlot) => {
    setSelectedPhraseIdx(idx);
    const p = phrases[idx];
    if (!p) return;
    if (vSlot === 'B' && iSlot === 'A') {
      setVocalStartSec(p.startB);
      setVocalEndSec(p.endB);
      setInstStartSec(p.startA);
      setInstEndSec(p.endA);
    } else if (vSlot === 'A' && iSlot === 'B') {
      setVocalStartSec(p.startA);
      setVocalEndSec(p.endA);
      setInstStartSec(p.startB);
      setInstEndSec(p.endB);
    } else {
      setVocalStartSec(p.startA);
      setVocalEndSec(p.endA);
      setInstStartSec(p.startA);
      setInstEndSec(p.endA);
    }
  };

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
        vocalStartSec,
        vocalEndSec,
        instStartSec,
        instEndSec,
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
      {/* 1. 2D Music Comparison Matrix */}
      <div className="studio-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-medium text-[#F2F1EE]">
              {lang === 'zh'
                ? '分层聆听矩阵 (真实完整录音 × Demucs 独立人声/伴奏)'
                : '2D Stem Comparison Matrix (Real Masters × Demucs Stems)'}
            </h3>
            <p className="text-[11px] text-[#9CA3AF] mt-0.5">
              {lang === 'zh'
                ? 'Other 轨代表分离得到的其余伴奏声部集合，系统不将其直接等同于单一乐器。'
                : 'The "Other" stem contains non-drum/non-bass accompaniment collectively without guessing specific instruments.'}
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
                  className="px-3 py-1.5 rounded-md bg-[#0E1013] border border-white/10 hover:border-[#C8A977] text-xs text-[#F2F1EE] flex items-center gap-1.5"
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
                          ? `分离 Track ${slot}`
                          : `Separate Track ${slot}`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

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
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {MATRIX_ROWS.map((row) => (
                <tr key={row.key} className="hairline-b last:border-b-0">
                  <td className="p-3.5">
                    <div className="text-xs font-medium text-[#F2F1EE]">{lang === 'zh' ? row.labelZh : row.labelEn}</div>
                    <div className="text-[11px] text-[#6B7280]">{lang === 'zh' ? row.descZh : row.descEn}</div>
                  </td>
                  {activeSlots.map((slot) => {
                    const trk = tracks[slot]!;
                    const available = trk.availableStems.includes(row.key);
                    const cellId = `${trk.trackId}_${row.key}`;
                    const isPlayingCell =
                      state.isPlaying &&
                      state.mode === 'url' &&
                      (row.key === 'working' ? state.customTrackId === trk.trackId : state.customTrackId === cellId);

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
                            className={`w-full py-2 px-3 rounded-md border flex items-center justify-between text-xs ${
                              isPlayingCell
                                ? 'bg-[#232830] border-[#C8A977] text-[#F2F1EE]'
                                : 'bg-[#15181D] border-white/8 text-[#9CA3AF] hover:text-[#F2F1EE]'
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
                            className="w-full py-2 px-3 rounded-md border border-dashed border-white/10 text-[11px] text-[#6B7280] hover:text-[#C8A977]"
                          >
                            {separatingSlot === slot
                              ? 'Separating...'
                              : lang === 'zh'
                                ? '需先运行 Demucs 分离'
                                : 'Run Demucs first'}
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

      {/* 2. Multi-Track DAW */}
      <div className="studio-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 hairline-b">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-[#C8A977]" />
            <h3 className="text-sm font-medium text-[#F2F1EE]">
              {lang === 'zh' ? '多轨音频工作站 (独立 Mute / Solo / 电平推子)' : 'Multi-Stem DAW (Mute / Solo / Faders)'}
            </h3>
          </div>
          <div className="flex flex-wrap gap-2">
            {activeSlots.map((slot) => {
              const trk = tracks[slot]!;
              return (
                <button
                  key={slot}
                  type="button"
                  disabled={trk.stemsStatus !== 'ready'}
                  onClick={() => handlePlayAllStems(slot)}
                  className={`px-3 py-1.5 rounded-md border text-xs flex items-center gap-1.5 disabled:opacity-40 ${
                    dawSlot === slot && isDawPlayingThis
                      ? 'bg-[#232830] border-[#C8A977] text-[#F2F1EE]'
                      : 'bg-[#0E1013] border-white/10 text-[#9CA3AF]'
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
          <WaveformCanvas
            peaks={dawTrack.waveformPeaks}
            progress={dawProgress}
            color={slotColor(dawSlot)}
            height={52}
            onSeekRatio={(r) => {
              if (isDawPlayingThis) engine.seek(r * dawTrack.durationSec);
            }}
          />
        </div>

        <div className="space-y-2">
          {DAW_LANES.map((lane) => {
            const stemCfg = isDawPlayingThis ? state.customStems[lane.key] : undefined;
            return (
              <div key={lane.key} className="studio-inset px-4 py-2 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                <div className="md:col-span-4 flex items-center gap-2.5">
                  <span className="w-1.5 h-5 rounded-xs" style={{ backgroundColor: lane.color }} />
                  <div className="text-xs font-medium text-[#F2F1EE]">{lang === 'zh' ? lane.labelZh : lane.labelEn}</div>
                </div>
                <div className="md:col-span-3 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!stemCfg}
                    onClick={() => stemCfg && engine.updateUrlStem(lane.key, { muted: !stemCfg.muted })}
                    className={`w-8 h-7 rounded font-mono-tabular text-xs border disabled:opacity-35 ${
                      stemCfg?.muted ? 'border-[#D4894A] text-[#D4894A]' : 'border-white/10 text-[#9CA3AF]'
                    }`}
                  >
                    M
                  </button>
                  <button
                    type="button"
                    disabled={!stemCfg}
                    onClick={() => stemCfg && engine.updateUrlStem(lane.key, { solo: !stemCfg.solo })}
                    className={`w-8 h-7 rounded font-mono-tabular text-xs border disabled:opacity-35 ${
                      stemCfg?.solo ? 'border-[#C8A977] text-[#C8A977]' : 'border-white/10 text-[#9CA3AF]'
                    }`}
                  >
                    S
                  </button>
                </div>
                <div className="md:col-span-5 flex items-center gap-3">
                  <Volume2 className="w-3.5 h-3.5 text-[#6B7280]" />
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    disabled={!stemCfg}
                    value={stemCfg?.gain ?? 0.9}
                    onChange={(e) => engine.updateUrlStem(lane.key, { gain: parseFloat(e.target.value) })}
                    className="studio-fader w-full"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Alignment-Driven Cross-Version Phrase Remix */}
      {tracks.A && tracks.B && (
        <div className="studio-surface p-5 space-y-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#C8A977]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{lang === 'zh' ? '对齐驱动的跨版本实验混音 (严格要求真实分离音轨)' : 'Alignment-Driven Phrase Remix (Requires Real Demucs Stems)'}</span>
            </div>
            <h3 className="text-base font-medium text-[#F2F1EE] mt-0.5">
              {lang === 'zh'
                ? '人声 × 伴奏对应乐句跨文化重构实验'
                : 'Cross-Cultural Vocal × Instrumental Phrase Reconstruction'}
            </h3>
            {!bothStemsReady && (
              <p className="text-xs text-[#D4894A] mt-1">
                {lang === 'zh'
                  ? '尚未完成两首歌的 Demucs 人声与伴奏分离，已禁用实验混音（绝不用未分离全曲冒充混音）。'
                  : 'Demucs stems are required on both Track A and Track B before experimental remixing is enabled.'}
              </p>
            )}
          </div>

          {phrases.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs text-[#9CA3AF]">
                {lang === 'zh' ? '选择自动对齐的对应乐句窗口（自动填充 A/B 起止时间）：' : 'Select Aligned Corresponding Phrase:'}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {phrases.slice(0, 8).map((p, idx) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPhraseToRemix(idx)}
                    className={`px-2.5 py-1 rounded text-[11px] font-mono-tabular ${
                      selectedPhraseIdx === idx
                        ? 'bg-[#C8A977]/20 text-[#C8A977] border border-[#C8A977]/50'
                        : 'bg-[#0E1013] text-[#9CA3AF]'
                    }`}
                  >
                    {p.label}: A {p.startA.toFixed(0)}–{p.endA.toFixed(0)}s ↔ B {p.startB.toFixed(0)}–{p.endB.toFixed(0)}s
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <label className="studio-inset p-3 space-y-1">
              <span className="text-[#9CA3AF]">{lang === 'zh' ? '人声来源' : 'Vocal Source'}</span>
              <select
                value={vocalSlot}
                onChange={(e) => {
                  const nv = e.target.value as 'A' | 'B';
                  setVocalSlot(nv);
                  applyPhraseToRemix(selectedPhraseIdx, nv, instSlot);
                }}
                className="w-full bg-[#15181D] border border-white/10 rounded px-2 py-1.5 text-[#F2F1EE]"
              >
                <option value="B">Track B · {tracks.B.title}</option>
                <option value="A">Track A · {tracks.A.title}</option>
              </select>
            </label>

            <label className="studio-inset p-3 space-y-1">
              <span className="text-[#9CA3AF]">{lang === 'zh' ? '伴奏来源' : 'Instrumental Source'}</span>
              <select
                value={instSlot}
                onChange={(e) => {
                  const ni = e.target.value as 'A' | 'B';
                  setInstSlot(ni);
                  applyPhraseToRemix(selectedPhraseIdx, vocalSlot, ni);
                }}
                className="w-full bg-[#15181D] border border-white/10 rounded px-2 py-1.5 text-[#F2F1EE]"
              >
                <option value="A">Track A · {tracks.A.title}</option>
                <option value="B">Track B · {tracks.B.title}</option>
              </select>
            </label>

            <div className="studio-inset p-3 space-y-1">
              <span className="text-[#9CA3AF]">{lang === 'zh' ? '人声起止 (秒)' : 'Vocal Window (s)'}</span>
              <div className="flex gap-1.5">
                <input type="number" step="0.5" value={vocalStartSec} onChange={(e) => setVocalStartSec(Number(e.target.value))} className="w-1/2 bg-[#15181D] border border-white/10 rounded px-2 py-1 text-[#F2F1EE] font-mono-tabular" />
                <input type="number" step="0.5" value={vocalEndSec} onChange={(e) => setVocalEndSec(Number(e.target.value))} className="w-1/2 bg-[#15181D] border border-white/10 rounded px-2 py-1 text-[#F2F1EE] font-mono-tabular" />
              </div>
            </div>

            <div className="studio-inset p-3 space-y-1">
              <span className="text-[#9CA3AF]">{lang === 'zh' ? '伴奏起止 (秒)' : 'Inst Window (s)'}</span>
              <div className="flex gap-1.5">
                <input type="number" step="0.5" value={instStartSec} onChange={(e) => setInstStartSec(Number(e.target.value))} className="w-1/2 bg-[#15181D] border border-white/10 rounded px-2 py-1 text-[#F2F1EE] font-mono-tabular" />
                <input type="number" step="0.5" value={instEndSec} onChange={(e) => setInstEndSec(Number(e.target.value))} className="w-1/2 bg-[#15181D] border border-white/10 rounded px-2 py-1 text-[#F2F1EE] font-mono-tabular" />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={rendering || !bothStemsReady}
              onClick={() => void handleRenderRemix(false)}
              className="px-4 py-2 rounded-md bg-[#C8A977] text-[#0E1013] text-xs font-medium hover:bg-[#d6b98b] disabled:opacity-35"
            >
              {rendering
                ? lang === 'zh'
                  ? '正在对齐渲染...'
                  : 'Aligning & Rendering...'
                : lang === 'zh'
                  ? '检查局部和声兼容性并渲染混音'
                  : 'Check Local Harmony & Render Mix'}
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
                      startSec: vocalStartSec,
                      loopRange: [vocalStartSec, vocalEndSec],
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
                  Shift: {remixRes.semitoneShift >= 0 ? `+${remixRes.semitoneShift}` : remixRes.semitoneShift} st · Tempo: {remixRes.tempoRatio}x
                  {remixRes.localChordMatch !== null && remixRes.localChordMatch !== undefined
                    ? ` · Local Chord Fit: ${Math.round(remixRes.localChordMatch * 100)}%`
                    : ''}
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
                        {lang === 'zh' ? '仍强制渲染实验试听' : 'Force Experimental Render'}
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
