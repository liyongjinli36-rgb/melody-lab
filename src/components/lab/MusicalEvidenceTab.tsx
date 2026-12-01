import React, { useEffect, useState } from 'react';
import {
  Download,
  Play,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Music2,
  Layers,
  Activity,
  Languages,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import lyricsCaseData from '@data/analysis/lyrics.json';
import {
  AlignmentResult,
  AnalysisJob,
  ExtractedChord,
  ExtractedNote,
  LyricsPayload,
  LyricsSemanticResult,
  ResearchMode,
  SelectedWindow,
  SimilarityMatrix,
  SONG_LANGUAGES,
  TrackSlot,
  UploadedTrack,
} from '@/types/lab';
import { api } from '@/api/client';
import { useAudio } from '@/audio/AudioContext';
import { useI18n } from '@/i18n/I18nContext';
import { LyricsLanguageTab } from './LyricsLanguageTab';
import { ToneMelodyChart } from '@/components/viz/ToneMelodyChart';

export type EvidenceSubTab = 'melody' | 'harmony' | 'rhythm' | 'lyrics';

interface Props {
  tracks: Partial<Record<TrackSlot, UploadedTrack>>;
  job: AnalysisJob;
  alignment?: AlignmentResult | null;
  lyricsByTrack: Record<string, LyricsPayload>;
  onUpdateLyrics: (trackId: string, payload: LyricsPayload) => void;
  onUpdateJobTrack: (trackId: string, patch: Partial<AnalysisJob['results']['tracks'][string]>) => void;
  researchMode: ResearchMode;
  exampleLoaded: boolean;
  selectedWindow?: SelectedWindow | null;
  onSelectWindow?: (win: SelectedWindow | null) => void;
  activeTab?: EvidenceSubTab;
  onChangeTab?: (tab: EvidenceSubTab) => void;
}

function interpolateB(tA: number, timeMap: { tA: number; tB: number }[]): number {
  if (!timeMap || timeMap.length === 0) return tA;
  if (tA <= timeMap[0].tA) return timeMap[0].tB;
  if (tA >= timeMap[timeMap.length - 1].tA) return timeMap[timeMap.length - 1].tB;
  for (let i = 0; i < timeMap.length - 1; i++) {
    const p0 = timeMap[i];
    const p1 = timeMap[i + 1];
    if (tA >= p0.tA && tA <= p1.tA) {
      const span = Math.max(0.001, p1.tA - p0.tA);
      return p0.tB + ((tA - p0.tA) / span) * (p1.tB - p0.tB);
    }
  }
  return tA;
}

function interpolateA(tB: number, timeMap: { tA: number; tB: number }[]): number {
  if (!timeMap || timeMap.length === 0) return tB;
  if (tB <= timeMap[0].tB) return timeMap[0].tA;
  if (tB >= timeMap[timeMap.length - 1].tB) return timeMap[timeMap.length - 1].tA;
  for (let i = 0; i < timeMap.length - 1; i++) {
    const p0 = timeMap[i];
    const p1 = timeMap[i + 1];
    if (tB >= p0.tB && tB <= p1.tB) {
      const span = Math.max(0.001, p1.tB - p0.tB);
      return p0.tA + ((tB - p0.tB) / span) * (p1.tA - p0.tA);
    }
  }
  return tB;
}

function langDisplayName(code: string, uiLang: 'zh' | 'en'): string {
  const found = SONG_LANGUAGES.find((l) => l.code === code);
  if (!found) return code || 'Unknown';
  return uiLang === 'zh' ? found.zh : found.en;
}

export const MusicalEvidenceTab: React.FC<Props> = ({
  tracks,
  job,
  alignment,
  lyricsByTrack,
  onUpdateLyrics,
  onUpdateJobTrack,
  researchMode,
  exampleLoaded,
  selectedWindow,
  onSelectWindow,
  activeTab: controlledTab,
  onChangeTab,
}) => {
  const { engine, state } = useAudio();
  const { lang } = useI18n();

  const [internalTab, setInternalTab] = useState<EvidenceSubTab>('melody');
  const activeTab = controlledTab ?? internalTab;
  const setActiveTab = (t: EvidenceSubTab) => {
    setInternalTab(t);
    onChangeTab?.(t);
  };

  // Melody view controls
  const [melodyViewMode, setMelodyViewMode] = useState<'contour' | 'pianoroll'>(
    researchMode === 'advanced' ? 'pianoroll' : 'contour'
  );
  const [normalized, setNormalized] = useState(true);
  const [expandedChart, setExpandedChart] = useState<string | null>(null);
  const [selectedPhraseIdx, setSelectedPhraseIdx] = useState(0);

  // Local similarity curve layer toggles
  const [showLayerPitch, setShowLayerPitch] = useState(true);
  const [showLayerChord, setShowLayerChord] = useState(true);
  const [showLayerChroma, setShowLayerChroma] = useState(true);

  // Matrix selector
  const [matrixMode, setMatrixMode] = useState<'cross' | 'ssmA' | 'ssmB'>('cross');
  const [hoveredCell, setHoveredCell] = useState<{ tRow: number; tCol: number; val: number } | null>(null);

  // Harmony controls
  const [chordDisplay, setChordDisplay] = useState<'name' | 'roman'>('name');
  const [chordTransposed, setChordTransposed] = useState(true);
  const [chordGuideOpen, setChordGuideOpen] = useState(false);

  // Lyrics semantic state
  const [semanticRes, setSemanticRes] = useState<LyricsSemanticResult | null>(null);
  const [semanticLoading, setSemanticLoading] = useState(false);

  // Advanced manual editing drawer
  const [advOpen, setAdvOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState<'A' | 'B'>('A');

  const trkA = tracks.A;
  const trkB = tracks.B;
  if (!trkA || !trkB) return null;

  const anA = job.results.tracks[trkA.trackId];
  const anB = job.results.tracks[trkB.trackId];
  const melA = anA?.melody;
  const melB = anB?.melody;
  const harmA = anA?.harmony;
  const harmB = anB?.harmony;
  const featA = anA?.features;
  const featB = anB?.features;

  const pairKey = Object.keys(job.results.comparisons)[0] ?? '';
  const comparison = job.results.comparisons[pairKey];
  const alignedChordsAll = comparison?.alignedChords ?? [];
  const localCurve = comparison?.localSimilarityCurve ?? alignment?.localSimilarityCurve ?? [];
  const shift = alignment?.bestShiftSemitones ?? 0;
  const timeMap = alignment?.timeMap ?? [];
  const phrases = alignment?.phraseWindows ?? [];

  useEffect(() => {
    setSemanticRes(null);
  }, [trkA.trackId, trkB.trackId]);

  const activeWindow = selectedWindow ?? phrases[selectedPhraseIdx] ?? null;
  const winStartA = activeWindow ? activeWindow.startA : 0;
  const winEndA = activeWindow ? activeWindow.endA : Math.min(48, trkA.durationSec);
  const winDurA = Math.max(4, winEndA - winStartA);

  const alignedChords = selectedWindow
    ? alignedChordsAll.filter((c) => c.endA >= selectedWindow.startA && c.startA <= selectedWindow.endA)
    : alignedChordsAll;

  const melDim = comparison?.dimensions.find((d) => d.id === 'melody_correspondence');
  const octaveFold = melDim?.details?.octaveFoldSemitones ?? 0;

  // Melody SVG Geometry
  const width = 940;
  const height = expandedChart === 'melody' ? 320 : 220;
  const padL = 46;
  const padR = 18;
  const padT = 18;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const minMidi = 48;
  const maxMidi = 82;
  const toX = (tA: number) => padL + ((tA - winStartA) / winDurA) * plotW;
  const toY = (m: number) => padT + ((maxMidi - m) / (maxMidi - minMidi)) * plotH;

  const buildPolylineA = () => {
    if (!melA) return [];
    const segs: string[] = [];
    let cur: string[] = [];
    for (const pt of melA.f0Series) {
      if (pt.t < winStartA || pt.t > winEndA) continue;
      if (pt.midi === null) {
        if (cur.length > 1) segs.push(cur.join(' '));
        cur = [];
      } else {
        cur.push(`${toX(pt.t).toFixed(1)},${toY(pt.midi).toFixed(1)}`);
      }
    }
    if (cur.length > 1) segs.push(cur.join(' '));
    return segs;
  };

  const buildPolylineBAligned = () => {
    if (!melB) return [];
    const segs: string[] = [];
    let cur: string[] = [];
    for (let tA = winStartA; tA <= winEndA; tA += 0.25) {
      const tB = timeMap.length > 0 ? interpolateB(tA, timeMap) : tA;
      const pt = melB.f0Series.find((p) => Math.abs(p.t - tB) <= 0.30 && p.midi !== null);
      if (!pt || pt.midi === null) {
        if (cur.length > 1) segs.push(cur.join(' '));
        cur = [];
      } else {
        const yMidi = normalized ? pt.midi + shift + octaveFold : pt.midi;
        cur.push(`${toX(tA).toFixed(1)},${toY(yMidi).toFixed(1)}`);
      }
    }
    if (cur.length > 1) segs.push(cur.join(' '));
    return segs;
  };

  // Piano Roll note blocks inside active window (no synthetic fabrication)
  const notesAWindow = (melA?.notes ?? []).filter(
    (n) => n.startSec + n.durationSec >= winStartA && n.startSec <= winEndA
  );
  const winStartB = timeMap.length > 0 ? interpolateB(winStartA, timeMap) : winStartA;
  const winEndB = timeMap.length > 0 ? interpolateB(winEndA, timeMap) : winEndA;
  const notesBWindow = (melB?.notes ?? []).filter(
    (n) => n.startSec + n.durationSec >= winStartB && n.startSec <= winEndB
  );

  const isNoteMatched = (note: ExtractedNote, slot: 'A' | 'B'): boolean => {
    if (slot === 'A') {
      const tBExp = interpolateB(note.startSec + note.durationSec * 0.5, timeMap);
      return (melB?.notes ?? []).some(
        (nb) =>
          nb.startSec - 0.35 <= tBExp &&
          nb.startSec + nb.durationSec + 0.35 >= tBExp &&
          Math.abs(note.midi - (nb.midi + shift + octaveFold)) <= 1.0
      );
    }
    const tAExp = interpolateA(note.startSec + note.durationSec * 0.5, timeMap);
    return (melA?.notes ?? []).some(
      (na) =>
        na.startSec - 0.35 <= tAExp &&
        na.startSec + na.durationSec + 0.35 >= tAExp &&
        Math.abs(na.midi - (note.midi + shift + octaveFold)) <= 1.0
    );
  };

  const activeEditTrack = editingSlot === 'A' ? trkA : trkB;
  const activeEditMel = editingSlot === 'A' ? melA : melB;
  const activeEditHarm = editingSlot === 'A' ? harmA : harmB;

  const adjustNoteSemitone = async (noteId: string, delta: number) => {
    if (!activeEditMel) return;
    const nextNotes: ExtractedNote[] = activeEditMel.notes.map((n) =>
      n.id === noteId ? { ...n, midi: n.midi + delta } : n
    );
    const updated = await api.updateMelodyNotes(activeEditTrack.trackId, nextNotes);
    onUpdateJobTrack(activeEditTrack.trackId, { melody: updated });
  };

  const updateChordLabel = async (chordId: string, newChord: string) => {
    if (!activeEditHarm) return;
    const nextChords: ExtractedChord[] = activeEditHarm.chords.map((c) =>
      c.id === chordId ? { ...c, chord: newChord } : c
    );
    const updated = await api.updateHarmonyChords(activeEditTrack.trackId, nextChords);
    onUpdateJobTrack(activeEditTrack.trackId, { harmony: updated });
  };

  const handleRunSemanticCompare = async () => {
    setSemanticLoading(true);
    try {
      const res = await api.compareLyrics(trkA.trackId, trkB.trackId);
      setSemanticRes(res);
    } finally {
      setSemanticLoading(false);
    }
  };

  const activeMatrix: SimilarityMatrix | undefined =
    matrixMode === 'cross'
      ? alignment?.crossSimilarityMatrix
      : matrixMode === 'ssmA'
        ? alignment?.selfSimilarityA
        : alignment?.selfSimilarityB;

  const subTabs: { id: EvidenceSubTab; labelEn: string; labelZh: string; icon: React.ReactNode }[] = [
    { id: 'melody', labelEn: 'Melody & Structure', labelZh: '旋律与局部相似度', icon: <Music2 className="w-3.5 h-3.5" /> },
    { id: 'harmony', labelEn: 'Harmony & Chords', labelZh: '和声与和弦时间轴', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'rhythm', labelEn: 'Rhythm & Stems', labelZh: '节奏与编曲能量', icon: <Activity className="w-3.5 h-3.5" /> },
    { id: 'lyrics', labelEn: 'Lyrics & Language', labelZh: '歌词语义与语种', icon: <Languages className="w-3.5 h-3.5" /> },
  ];

  // Export structured evidence JSON
  const handleExportEvidenceJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      tracks: { A: trkA.title, B: trkB.title },
      selectedWindow,
      alignmentSummary: {
        bestShiftSemitones: shift,
        coverageA: alignment?.coverageA,
        coverageB: alignment?.coverageB,
      },
      localSimilarityCurve: localCurve,
      alignedChords,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const aEl = document.createElement('a');
    aEl.href = url;
    aEl.download = `melody-lab-evidence-${trkA.trackId}.json`;
    aEl.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Sub-tabs bar + active window badge */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2 hairline-b">
        <div className="flex flex-wrap gap-1.5">
          {subTabs.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-3.5 py-2 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-[#232830] text-[#F2F1EE] border border-[#C8A977]/45'
                    : 'bg-[#13161A] text-[#9CA3AF] hover:text-[#F2F1EE] border border-white/8'
                }`}
              >
                {t.icon}
                <span>{lang === 'zh' ? t.labelZh : t.labelEn}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-xs">
          {selectedWindow && (
            <button
              type="button"
              onClick={() => onSelectWindow?.(null)}
              className="px-2.5 py-1 rounded bg-[#C8A977]/15 text-[#C8A977] text-[11px] hover:bg-[#C8A977]/25"
            >
              {lang === 'zh' ? `已聚焦：${selectedWindow.label} · 切回全曲` : `Focused: ${selectedWindow.label} · Full Song`}
            </button>
          )}
          <button
            type="button"
            onClick={handleExportEvidenceJson}
            className="px-2.5 py-1 rounded bg-[#0E1013] border border-white/10 text-[11px] text-[#9CA3AF] hover:text-[#F2F1EE] flex items-center gap-1"
          >
            <Download className="w-3 h-3" /> JSON
          </button>
        </div>
      </div>

      {/* ==================== TAB 1: MELODY & LOCAL SIMILARITY & MATRICES ==================== */}
      {activeTab === 'melody' && (
        <div className="space-y-6">
          {/* 1A. Dual Melody Contour / Piano Roll */}
          <div className="studio-surface p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-medium text-[#F2F1EE]">
                  {lang === 'zh'
                    ? '主唱旋律叠加对照（直观折线模式 / 专业 Piano Roll 音符模式）'
                    : 'Vocal Melody Overlay (Plain Contour Mode / Pro Piano Roll Mode)'}
                </h3>
                <p className="text-xs text-[#9CA3AF] mt-0.5">
                  {lang === 'zh'
                    ? `蓝色：${trkA.title} · 橙色：${trkB.title}（${normalized ? `移调 ${shift >= 0 ? '+' : ''}${shift} 半音${octaveFold !== 0 ? `、八度折合 ${octaveFold > 0 ? `+${octaveFold}` : octaveFold} 半音` : ''}` : '各自原始音高'}）。绿色块表示对齐音符在 ±1.0 半音内一致，点击任意位置即可试听。`
                    : `Blue: ${trkA.title} · Amber: ${trkB.title} (${normalized ? `Shifted ${shift >= 0 ? '+' : ''}${shift} st` : 'Native pitch'}). Emerald blocks match within ±1.0 st; click to audition.`}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMelodyViewMode('contour')}
                  className={`px-2.5 py-1 rounded text-xs ${
                    melodyViewMode === 'contour' ? 'bg-[#5AA382]/20 text-[#8FC5AF] border border-[#5AA382]/40' : 'bg-[#0E1013] text-[#9CA3AF]'
                  }`}
                >
                  {lang === 'zh' ? '大众走向折线' : 'Plain Contour'}
                </button>
                <button
                  type="button"
                  onClick={() => setMelodyViewMode('pianoroll')}
                  className={`px-2.5 py-1 rounded text-xs ${
                    melodyViewMode === 'pianoroll' ? 'bg-[#5AA382]/20 text-[#8FC5AF] border border-[#5AA382]/40' : 'bg-[#0E1013] text-[#9CA3AF]'
                  }`}
                >
                  {lang === 'zh' ? '音符 Piano Roll' : 'Piano Roll'}
                </button>
                <button
                  type="button"
                  onClick={() => setNormalized((v) => !v)}
                  className={`px-2.5 py-1 rounded text-xs ${
                    normalized ? 'bg-[#C8A977]/20 text-[#C8A977]' : 'bg-[#0E1013] text-[#9CA3AF]'
                  }`}
                >
                  {normalized ? (lang === 'zh' ? '移调归一化 ✓' : 'Normalized ✓') : (lang === 'zh' ? '原始音高' : 'Native Pitch')}
                </button>
                <button
                  type="button"
                  onClick={() => setExpandedChart((c) => (c === 'melody' ? null : 'melody'))}
                  className="p-1.5 rounded bg-[#0E1013] border border-white/10 text-[#9CA3AF] hover:text-[#F2F1EE]"
                  title="Toggle height"
                >
                  {expandedChart === 'melody' ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                </button>
                <a href={`/api/tracks/${trkA.trackId}/midi`} className="px-2 py-1 rounded bg-[#0E1013] border border-white/10 text-xs text-[#5D93C4] flex items-center gap-1">
                  <Download className="w-3 h-3" /> A.mid
                </a>
                <a href={`/api/tracks/${trkB.trackId}/midi`} className="px-2 py-1 rounded bg-[#0E1013] border border-white/10 text-xs text-[#D4894A] flex items-center gap-1">
                  <Download className="w-3 h-3" /> B.mid
                </a>
              </div>
            </div>

            {!selectedWindow && phrases.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-[#9CA3AF] mr-1">
                  {lang === 'zh' ? '选择对照乐段：' : 'Window:'}
                </span>
                {phrases.slice(0, 10).map((ph, idx) => (
                  <button
                    key={ph.id}
                    type="button"
                    onClick={() => setSelectedPhraseIdx(idx)}
                    className={`px-2.5 py-1 rounded text-[11px] font-mono-tabular ${
                      selectedPhraseIdx === idx ? 'bg-[#232830] text-[#C8A977] border border-[#C8A977]/50' : 'bg-[#0E1013] text-[#9CA3AF]'
                    }`}
                  >
                    {ph.label} ({ph.startA.toFixed(0)}–{ph.endA.toFixed(0)}s)
                  </button>
                ))}
                {activeWindow && (
                  <button
                    type="button"
                    onClick={() =>
                      void engine.playUrl(`/api/tracks/${trkA.trackId}/audio/working`, {
                        label: `A · ${activeWindow.label}`,
                        color: '#5D93C4',
                        trackId: trkA.trackId,
                        startSec: activeWindow.startA,
                        loopRange: [activeWindow.startA, activeWindow.endA],
                      })
                    }
                    className="ml-auto px-2.5 py-1 rounded bg-[#C8A977] text-[#0E1013] text-[11px] font-medium flex items-center gap-1"
                  >
                    <Play className="w-3 h-3" /> {lang === 'zh' ? '试听此段' : 'Play Window'}
                  </button>
                )}
              </div>
            )}

            {(melA?.quality === 'insufficient_vocal_signal' || melB?.quality === 'insufficient_vocal_signal') && (
              <div className="p-3 rounded bg-[#D4894A]/12 text-xs text-[#D4894A] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{melA?.quality === 'insufficient_vocal_signal' ? melA.qualityNote : melB?.qualityNote}</span>
              </div>
            )}

            <div className="studio-inset p-3 overflow-x-auto">
              <svg
                viewBox={`0 0 ${width} ${height}`}
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const x = ((e.clientX - rect.left) / rect.width) * width;
                  const sec = Math.max(winStartA, Math.min(winEndA, winStartA + ((x - padL) / plotW) * winDurA));
                  void engine.playUrl(`/api/tracks/${trkA.trackId}/audio/working`, {
                    label: `A: ${trkA.title}`,
                    color: '#5D93C4',
                    trackId: trkA.trackId,
                    startSec: sec,
                  });
                }}
                className="w-full cursor-pointer"
              >
                {[48, 55, 60, 67, 72, 79].map((m, idx) => {
                  const y = toY(m);
                  const plainLabels = ['Low', 'Low-Mid', 'Mid', 'Mid-High', 'High', 'Peak'];
                  const proLabels = ['C3', 'G3', 'C4', 'G4', 'C5', 'G5'];
                  return (
                    <g key={m}>
                      <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="rgba(255,255,255,0.06)" />
                      <text x={padL - 6} y={y + 3} textAnchor="end" fill="#6B7280" fontSize="9" fontFamily="var(--font-mono)">
                        {melodyViewMode === 'pianoroll' ? proLabels[idx] : plainLabels[idx]}
                      </text>
                    </g>
                  );
                })}

                {melodyViewMode === 'pianoroll' && (
                  <>
                    {notesBWindow.map((nb) => {
                      const tA0 = interpolateA(nb.startSec, timeMap);
                      const tA1 = interpolateA(nb.startSec + nb.durationSec, timeMap);
                      const yMidi = normalized ? nb.midi + shift + octaveFold : nb.midi;
                      if (tA1 < winStartA || tA0 > winEndA || yMidi < minMidi || yMidi > maxMidi) return null;
                      const x = Math.max(padL, toX(tA0));
                      const w = Math.max(3, toX(tA1) - x);
                      const matched = isNoteMatched(nb, 'B');
                      return (
                        <rect
                          key={`nb-${nb.id}`}
                          x={x}
                          y={toY(yMidi) - 3}
                          width={w}
                          height={6}
                          rx={2}
                          fill={matched ? '#5AA382' : '#D4894A'}
                          fillOpacity={matched ? 0.65 : 0.72}
                        >
                          <title>{`B: ${nb.noteName} (${nb.startSec.toFixed(1)}s, ${nb.durationSec.toFixed(2)}s)`}</title>
                        </rect>
                      );
                    })}
                    {notesAWindow.map((na) => {
                      if (na.midi < minMidi || na.midi > maxMidi) return null;
                      const x = Math.max(padL, toX(na.startSec));
                      const w = Math.max(3, toX(na.startSec + na.durationSec) - x);
                      const matched = isNoteMatched(na, 'A');
                      return (
                        <rect
                          key={`na-${na.id}`}
                          x={x}
                          y={toY(na.midi) - 3}
                          width={w}
                          height={6}
                          rx={2}
                          fill={matched ? '#5AA382' : '#5D93C4'}
                          fillOpacity={0.9}
                          stroke={matched ? '#A7E3C6' : 'none'}
                          strokeWidth={0.8}
                        >
                          <title>{`A: ${na.noteName} (${na.startSec.toFixed(1)}s, ${na.durationSec.toFixed(2)}s)`}</title>
                        </rect>
                      );
                    })}
                  </>
                )}

                {buildPolylineA().map((pts, idx) => (
                  <polyline
                    key={`a-${idx}`}
                    fill="none"
                    stroke="#5D93C4"
                    strokeWidth={melodyViewMode === 'contour' ? 2.8 : 1.5}
                    strokeOpacity={melodyViewMode === 'contour' ? 0.95 : 0.45}
                    points={pts}
                  />
                ))}
                {buildPolylineBAligned().map((pts, idx) => (
                  <polyline
                    key={`b-${idx}`}
                    fill="none"
                    stroke="#D4894A"
                    strokeWidth={melodyViewMode === 'contour' ? 2.6 : 1.4}
                    strokeOpacity={melodyViewMode === 'contour' ? 0.88 : 0.45}
                    points={pts}
                  />
                ))}

                {state.mode === 'url' &&
                  state.customTrackId === trkA.trackId &&
                  state.currentTime >= winStartA &&
                  state.currentTime <= winEndA && (
                    <line
                      x1={toX(state.currentTime)}
                      y1={padT}
                      x2={toX(state.currentTime)}
                      y2={height - padB}
                      stroke="#F2F1EE"
                      strokeWidth={1.6}
                    />
                  )}
              </svg>
            </div>
          </div>

          {/* 1B. Local Similarity Curve Over Time (Where Songs Agree vs Diverge) */}
          {localCurve.length > 0 && (
            <div className="studio-surface p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-medium text-[#F2F1EE]">
                    {lang === 'zh' ? '全曲局部相似度变化曲线（看清哪一段相似、哪一段不同）' : 'Local Similarity Along Song Timeline (Spot Matched vs Divergent Sections)'}
                  </h3>
                  <p className="text-[11px] text-[#9CA3AF] mt-0.5">
                    {lang === 'zh'
                      ? '每约 4 秒统计一次人声匹配、和弦一致与和声轮廓；灰色斜纹背景表示人声微弱区域，点击任意时间点可跳转播放。'
                      : 'Evaluated every ~3.6s along aligned Track A. Shaded columns indicate low vocal activity; click any point to play.'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setShowLayerPitch((v) => !v)}
                    className={`px-2.5 py-1 rounded border ${showLayerPitch ? 'border-[#5AA382]/50 bg-[#5AA382]/15 text-[#8FC5AF]' : 'border-white/10 text-[#6B7280]'}`}
                  >
                    {lang === 'zh' ? '人声音高' : 'Vocal Pitch'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowLayerChord((v) => !v)}
                    className={`px-2.5 py-1 rounded border ${showLayerChord ? 'border-[#C8A977]/50 bg-[#C8A977]/15 text-[#C8A977]' : 'border-white/10 text-[#6B7280]'}`}
                  >
                    {lang === 'zh' ? '和弦根音' : 'Chord Root'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowLayerChroma((v) => !v)}
                    className={`px-2.5 py-1 rounded border ${showLayerChroma ? 'border-[#5D93C4]/50 bg-[#5D93C4]/15 text-[#91B5D1]' : 'border-white/10 text-[#6B7280]'}`}
                  >
                    {lang === 'zh' ? '和声色彩 Chroma' : 'Chroma'}
                  </button>
                </div>
              </div>

              <div className="studio-inset p-3">
                <svg
                  viewBox="0 0 920 150"
                  className="w-full cursor-pointer"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const ratio = Math.max(0, Math.min(1, ((e.clientX - rect.left) / rect.width * 920 - 40) / 865));
                    const sec = ratio * trkA.durationSec;
                    void engine.playUrl(`/api/tracks/${trkA.trackId}/audio/working`, {
                      label: `A: ${trkA.title}`,
                      color: '#5D93C4',
                      trackId: trkA.trackId,
                      startSec: sec,
                    });
                  }}
                >
                  {[0, 0.5, 1.0].map((v) => {
                    const y = 128 - v * 110;
                    return (
                      <g key={v}>
                        <line x1="40" y1={y} x2="905" y2={y} stroke="rgba(255,255,255,0.07)" />
                        <text x="34" y={y + 3} textAnchor="end" fill="#6B7280" fontSize="9" fontFamily="var(--font-mono)">
                          {Math.round(v * 100)}%
                        </text>
                      </g>
                    );
                  })}

                  {localCurve.map((pt, idx) => {
                    const x = 40 + (pt.tA / Math.max(1, trkA.durationSec)) * 865;
                    const barW = Math.max(4, 865 / Math.max(1, localCurve.length));
                    return pt.lowQuality ? (
                      <rect key={`lq-${idx}`} x={x} y={18} width={barW} height={110} fill="rgba(255,255,255,0.03)" />
                    ) : null;
                  })}

                  {showLayerChroma && (
                    <polyline
                      fill="none"
                      stroke="#5D93C4"
                      strokeWidth="1.6"
                      strokeOpacity="0.85"
                      points={localCurve
                        .map((pt) => `${(40 + (pt.tA / Math.max(1, trkA.durationSec)) * 865).toFixed(1)},${(128 - pt.chromaSim * 110).toFixed(1)}`)
                        .join(' ')}
                    />
                  )}
                  {showLayerChord && (
                    <polyline
                      fill="none"
                      stroke="#C8A977"
                      strokeWidth="1.7"
                      strokeDasharray="4 2"
                      points={localCurve
                        .filter((pt) => pt.chordRootMatch !== null && pt.chordRootMatch !== undefined)
                        .map((pt) => `${(40 + (pt.tA / Math.max(1, trkA.durationSec)) * 865).toFixed(1)},${(128 - (pt.chordRootMatch ?? 0) * 110).toFixed(1)}`)
                        .join(' ')}
                    />
                  )}
                  {showLayerPitch && (
                    <polyline
                      fill="none"
                      stroke="#5AA382"
                      strokeWidth="2.2"
                      points={localCurve
                        .filter((pt) => pt.pitchAgreement !== null && pt.pitchAgreement !== undefined)
                        .map((pt) => `${(40 + (pt.tA / Math.max(1, trkA.durationSec)) * 865).toFixed(1)},${(128 - (pt.pitchAgreement ?? 0) * 110).toFixed(1)}`)
                        .join(' ')}
                    />
                  )}
                </svg>
              </div>
            </div>
          )}

          {/* 1C. Self-Similarity & Cross-Similarity Matrices */}
          {activeMatrix && activeMatrix.values.length > 0 && (
            <div className="studio-surface p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-medium text-[#F2F1EE]">
                    {lang === 'zh'
                      ? '音乐相似度热力矩阵（越亮代表该处移调后音高色彩特征越接近 · 点击格子跳转对应秒数）'
                      : 'Self- & Cross-Similarity Matrix (Brighter = Closer CQT Harmonic Profile · Click Cell to Seek)'}
                  </h3>
                  <p className="text-[11px] text-[#9CA3AF] mt-0.5">
                    {lang === 'zh'
                      ? '对角亮线代表顺次对应的相似段落，交叉亮块揭示副歌重复结构；热力块不自动断言“主歌/副歌”边界。'
                      : 'Bright diagonals highlight parallel progression; off-diagonal blocks show repeated sections without asserting rigid verse/chorus boundaries.'}
                  </p>
                </div>
                <div className="flex gap-1.5 text-xs">
                  {(['cross', 'ssmA', 'ssmB'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setMatrixMode(mode)}
                      className={`px-2.5 py-1 rounded ${
                        matrixMode === mode ? 'bg-[#C8A977]/20 text-[#C8A977]' : 'bg-[#0E1013] text-[#9CA3AF]'
                      }`}
                    >
                      {mode === 'cross'
                        ? lang === 'zh' ? '跨曲 A × B' : 'Cross A × B'
                        : mode === 'ssmA'
                          ? lang === 'zh' ? 'Track A 自相似' : 'Self A'
                          : lang === 'zh' ? 'Track B 自相似' : 'Self B'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-[minmax(0,360px)_1fr] gap-5 items-center">
                <div className="studio-inset p-2.5 aspect-square w-full max-w-[340px]">
                  <svg viewBox="0 0 100 100" className="w-full h-full">
                    {activeMatrix.values.map((row, rIdx) =>
                      row.map((val, cIdx) => {
                        const nr = activeMatrix.values.length;
                        const nc = row.length;
                        const w = 100 / nc;
                        const h = 100 / nr;
                        const intensity = Math.max(0, Math.min(1, (val - 0.52) / 0.48));
                        return (
                          <rect
                            key={`${rIdx}-${cIdx}`}
                            x={cIdx * w}
                            y={rIdx * h}
                            width={w + 0.1}
                            height={h + 0.1}
                            fill={matrixMode === 'cross' ? '#5AA382' : matrixMode === 'ssmA' ? '#5D93C4' : '#D4894A'}
                            fillOpacity={Math.max(0.06, intensity)}
                            onMouseEnter={() =>
                              setHoveredCell({
                                tRow: activeMatrix.timesRow[rIdx] ?? 0,
                                tCol: activeMatrix.timesCol[cIdx] ?? 0,
                                val,
                              })
                            }
                            onClick={() => {
                              const tRow = activeMatrix.timesRow[rIdx] ?? 0;
                              const targetTrk = matrixMode === 'ssmB' ? trkB : trkA;
                              void engine.playUrl(`/api/tracks/${targetTrk.trackId}/audio/working`, {
                                label: `${targetTrk.title} (${tRow.toFixed(0)}s)`,
                                color: matrixMode === 'ssmB' ? '#D4894A' : '#5D93C4',
                                trackId: targetTrk.trackId,
                                startSec: tRow,
                              });
                            }}
                            className="cursor-pointer"
                          />
                        );
                      })
                    )}
                  </svg>
                </div>

                <div className="space-y-3 text-xs text-[#9CA3AF]">
                  <div className="studio-inset p-3.5 space-y-1.5">
                    <div className="text-[#F2F1EE] font-medium">
                      {hoveredCell
                        ? lang === 'zh'
                          ? `当前指针：纵轴 ${hoveredCell.tRow.toFixed(1)}s × 横轴 ${hoveredCell.tCol.toFixed(1)}s · 特征相似度 ${Math.round(hoveredCell.val * 100)}%`
                          : `Hovered Cell: Row ${hoveredCell.tRow.toFixed(1)}s × Col ${hoveredCell.tCol.toFixed(1)}s · CQT Cosine ${Math.round(hoveredCell.val * 100)}%`
                        : lang === 'zh'
                          ? '将鼠标悬停在左侧任意方格上，即可查看两端对应时间与特征接近度，点击即可试听。'
                          : 'Hover any cell to read exact Track A × B timestamps and CQT chroma closeness; click to seek playback.'}
                    </div>
                    <p className="text-[11px] text-[#6B7280]">
                      {lang === 'zh'
                        ? `数据源：实际音频 2.5 fps CQT Chroma 矩阵（${activeMatrix.values.length} × ${activeMatrix.values[0]?.length ?? 0} 真实降采样网格），Track B 已按 ${shift >= 0 ? `+${shift}` : shift} 半音移调对齐。`
                        : `Source: Real 2.5 fps CQT chroma matrix (${activeMatrix.values.length}×${activeMatrix.values[0]?.length ?? 0}); Track B transposed by ${shift >= 0 ? `+${shift}` : shift} st.`}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2: CONTINUOUS DUAL-ROW HARMONY TIMELINE ==================== */}
      {activeTab === 'harmony' && (
        <div className="studio-surface p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-medium text-[#F2F1EE]">
                {lang === 'zh' ? '连续双行和弦对比时间轴（非零散卡片，点击任意小节听 Track A 或 B）' : 'Continuous Proportional Dual-Row Chord Timeline (Click Lane A or Lane B to Audition)'}
              </h3>
              <p className="text-xs text-[#9CA3AF] mt-0.5">
                {lang === 'zh'
                  ? `连续展现每小节对应和声背景：绿边 = 根音与性质全同，金边 = 根音相同、性质（大/小/七）不同，橙边 = 存在差异。`
                  : `Shows harmonic progression continuously side-by-side. Click blue lane for Track A or orange lane for Track B.`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => setChordTransposed((v) => !v)}
                className={`px-2.5 py-1 rounded ${chordTransposed ? 'bg-[#C8A977]/20 text-[#C8A977]' : 'bg-[#0E1013] text-[#9CA3AF]'}`}
              >
                {chordTransposed ? (lang === 'zh' ? '移调等效和弦 ✓' : 'Transposed Key ✓') : (lang === 'zh' ? '原曲原始和弦' : 'Original Key')}
              </button>
              <button
                type="button"
                onClick={() => setChordDisplay((d) => (d === 'name' ? 'roman' : 'name'))}
                className="px-2.5 py-1 rounded bg-[#0E1013] border border-white/10 text-[#F2F1EE]"
              >
                {chordDisplay === 'name' ? (lang === 'zh' ? '显示罗马数字' : 'Show Roman Numerals') : (lang === 'zh' ? '显示和弦名称' : 'Show Chord Names')}
              </button>
              <button
                type="button"
                onClick={() => setChordGuideOpen((v) => !v)}
                className="px-2.5 py-1 rounded bg-[#0E1013] border border-white/10 text-[#9CA3AF] hover:text-[#F2F1EE]"
              >
                {lang === 'zh' ? '和弦怎么读？' : 'Chord Guide?'}
              </button>
            </div>
          </div>

          {chordGuideOpen && (
            <div className="studio-inset p-3.5 text-xs text-[#9CA3AF] leading-relaxed">
              {lang === 'zh'
                ? '普通听众阅读指南：主旋律是你能哼唱出的主线，而和弦是伴奏织体支撑这条线的“底色”。两首歌就算根音走向高度重合，不同的配器转位或大小七和弦选择也能带来截然不同的听感——但自动模板识别出的和弦不同并不直接等同于“编曲者刻意替换”，也不能机械把某种和弦绑定成单一固定情绪。'
                : 'Plain guide: Melody is the vocal tune you hum, whereas chords form the harmonic backdrop beneath it. Even when root motion matches across adaptations, differing chord voicings or mix overtones change template labels—automated differences never automatically equal fixed emotions or deliberate arranger changes.'}
            </div>
          )}

          {alignedChords.length > 0 ? (
            <div className="overflow-x-auto pb-2">
              <div className="inline-flex min-w-full gap-1">
                {alignedChords.slice(0, 60).map((pair) => {
                  const statusCls = pair.exactMatch
                    ? 'border-t-2 border-t-[#5AA382]'
                    : pair.rootMatch
                      ? 'border-t-2 border-t-[#C8A977]'
                      : 'border-t-2 border-t-[#D4894A]';
                  const durW = Math.max(82, Math.round((pair.endA - pair.startA) * 26));
                  return (
                    <div
                      key={pair.id}
                      style={{ width: `${durW}px` }}
                      className={`shrink-0 studio-inset p-1.5 space-y-1 ${statusCls}`}
                    >
                      <div className="text-[9px] font-mono-tabular text-[#6B7280] flex justify-between">
                        <span>{pair.startA.toFixed(0)}s</span>
                        <span>{pair.startB.toFixed(0)}s</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void engine.playUrl(`/api/tracks/${trkA.trackId}/audio/working`, {
                            label: `A · ${pair.chordA} (${pair.romanA})`,
                            color: '#5D93C4',
                            trackId: trkA.trackId,
                            startSec: pair.startA,
                            loopRange: [pair.startA, pair.endA],
                          })
                        }
                        className="w-full px-1.5 py-1 rounded bg-[#5D93C4]/10 hover:bg-[#5D93C4]/25 text-left text-[11px] font-medium text-[#5D93C4] truncate"
                        title={`Track A: ${pair.chordA} (${pair.romanA})`}
                      >
                        {chordDisplay === 'name' ? pair.chordA : pair.romanA}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void engine.playUrl(`/api/tracks/${trkB.trackId}/audio/working`, {
                            label: `B · ${pair.chordB} (${pair.romanB})`,
                            color: '#D4894A',
                            trackId: trkB.trackId,
                            startSec: pair.startB,
                            loopRange: [pair.startB, pair.endB],
                          })
                        }
                        className="w-full px-1.5 py-1 rounded bg-[#D4894A]/10 hover:bg-[#D4894A]/25 text-left text-[11px] font-medium text-[#D4894A] truncate"
                        title={`Track B: ${pair.chordB} → ${pair.chordBTransposed} (${pair.romanB})`}
                      >
                        {chordDisplay === 'name'
                          ? chordTransposed
                            ? pair.chordBTransposed
                            : pair.chordB
                          : pair.romanB}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="studio-inset p-4 text-xs text-[#9CA3AF]">
              {lang === 'zh'
                ? '暂无对齐和弦对比数据（两首歌可能没有对应匹配段落）。'
                : 'No aligned chord pairs available (tracks may be unrelated or too short).'}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 3: RHYTHM, BEAT GRID & STEM ENERGIES ==================== */}
      {activeTab === 'rhythm' && (
        <div className="space-y-6">
          {/* Tempo Candidates & Beat Alignment */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              { trk: trkA, f: featA, color: '#5D93C4', slot: 'A' },
              { trk: trkB, f: featB, color: '#D4894A', slot: 'B' },
            ].map(({ trk, f, color, slot }) => {
              if (!f) return null;
              return (
                <div key={trk.trackId} className="studio-surface p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-medium" style={{ color }}>Track {slot} · {trk.title}</div>
                      <div className="text-[11px] text-[#9CA3AF] mt-0.5">{f.tempoNote}</div>
                    </div>
                    <div className="text-right font-mono-tabular">
                      <div className="text-lg font-medium text-[#F2F1EE]">{f.bpm} BPM</div>
                      <div className="text-[10px] text-[#6B7280]">
                        {f.tempoCertainty === 'ambiguous_octave'
                          ? lang === 'zh' ? '存在半/倍拍候选' : 'Ambiguous metrical octave'
                          : lang === 'zh' ? '主拍清晰' : 'Clear pulse'}
                      </div>
                    </div>
                  </div>

                  {/* Multi-level BPM candidates */}
                  {f.tempoCandidates && f.tempoCandidates.length > 0 && (
                    <div className="space-y-1.5 pt-2 hairline-t">
                      <div className="text-[11px] text-[#9CA3AF]">
                        {lang === 'zh' ? '候选主拍层级与 Tempogram 支持度：' : 'Candidate BPM Hierarchy (Tempogram Support):'}
                      </div>
                      {f.tempoCandidates.map((c) => (
                        <div key={c.level} className="flex items-center gap-2 text-xs font-mono-tabular">
                          <span className="w-16 text-[#6B7280]">{c.level}</span>
                          <span className="w-20 text-[#F2F1EE]">{c.bpm} BPM</span>
                          <div className="flex-1 h-1.5 bg-white/8 rounded-full overflow-hidden">
                            <div className="h-full rounded-full" style={{ width: `${Math.round(c.relativeSupport * 100)}%`, backgroundColor: color }} />
                          </div>
                          <span className="w-10 text-right text-[10px] text-[#9CA3AF]">{Math.round(c.relativeSupport * 100)}%</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Demucs Stem Energies (without naming unspecified Other instruments) */}
                  {f.stemEnergies && Object.keys(f.stemEnergies).length > 0 && (
                    <div className="space-y-1.5 pt-2 hairline-t">
                      <div className="text-[11px] text-[#9CA3AF]">
                        {lang === 'zh' ? '分离音轨相对能量（dB · 非创作重要性）：' : 'Stem Signal Energy Balance (dB):'}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs font-mono-tabular">
                        {Object.entries(f.stemEnergies).map(([k, db]) => {
                          const labelMap: Record<string, string> = {
                            vocalsDb: lang === 'zh' ? 'Vocals 人声' : 'Vocals',
                            instrumentalDb: lang === 'zh' ? 'Instrumental 伴奏' : 'Instrumental',
                            drumsDb: lang === 'zh' ? 'Drums 鼓组' : 'Drums',
                            bassDb: lang === 'zh' ? 'Bass 贝斯' : 'Bass',
                            otherDb: lang === 'zh' ? 'Other 其余伴奏声部' : 'Other (unspec.)',
                          };
                          return (
                            <div key={k} className="studio-inset px-2.5 py-1.5">
                              <div className="text-[10px] text-[#6B7280]">{labelMap[k] ?? k}</div>
                              <div className="text-[#F2F1EE]">{db} dB</div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Stem Activity & Loudness Curve Timeline */}
          {(featA?.energyTimeline?.length || featB?.energyTimeline?.length) && (
            <div className="studio-surface p-5 space-y-3">
              <h3 className="text-sm font-medium text-[#F2F1EE]">
                {lang === 'zh' ? '音轨响度与人声活跃度随时间变化' : 'Loudness & Vocal/Instrumental Activity Over Time'}
              </h3>
              <p className="text-[11px] text-[#9CA3AF]">
                {lang === 'zh'
                  ? '蓝色：Track A 总响度；青绿：Track A 人声能量（若已分轨）；橙色：Track B 总响度。点击可跳转试听。'
                  : 'Blue: Track A total RMS; Emerald: Track A Vocals (if separated); Amber: Track B total RMS.'}
              </p>
              <div className="studio-inset p-3">
                <svg viewBox="0 0 920 140" className="w-full">
                  {[-40, -24, -12, 0].map((db) => {
                    const y = 120 - ((db + 45) / 50) * 105;
                    return (
                      <g key={db}>
                        <line x1="40" y1={y} x2="905" y2={y} stroke="rgba(255,255,255,0.06)" />
                        <text x="34" y={y + 3} textAnchor="end" fill="#6B7280" fontSize="9" fontFamily="var(--font-mono)">
                          {db} dB
                        </text>
                      </g>
                    );
                  })}
                  {featA?.energyTimeline && featA.energyTimeline.length > 1 && (
                    <polyline
                      fill="none"
                      stroke="#5D93C4"
                      strokeWidth="1.8"
                      points={featA.energyTimeline
                        .map((pt) => `${(40 + (pt.t / Math.max(1, trkA.durationSec)) * 865).toFixed(1)},${(120 - Math.max(0, Math.min(1, (pt.totalDb + 45) / 50)) * 105).toFixed(1)}`)
                        .join(' ')}
                    />
                  )}
                  {featA?.energyTimeline && featA.energyTimeline.some((pt) => pt.vocalsDb !== undefined) && (
                    <polyline
                      fill="none"
                      stroke="#5AA382"
                      strokeWidth="1.8"
                      strokeDasharray="3 2"
                      points={featA.energyTimeline
                        .filter((pt) => pt.vocalsDb !== undefined)
                        .map((pt) => `${(40 + (pt.t / Math.max(1, trkA.durationSec)) * 865).toFixed(1)},${(120 - Math.max(0, Math.min(1, ((pt.vocalsDb ?? -45) + 45) / 50)) * 105).toFixed(1)}`)
                        .join(' ')}
                    />
                  )}
                  {featB?.energyTimeline && featB.energyTimeline.length > 1 && (
                    <polyline
                      fill="none"
                      stroke="#D4894A"
                      strokeWidth="1.8"
                      points={featB.energyTimeline
                        .map((pt) => `${(40 + (pt.t / Math.max(1, trkB.durationSec)) * 865).toFixed(1)},${(120 - Math.max(0, Math.min(1, (pt.totalDb + 45) / 50)) * 105).toFixed(1)}`)
                        .join(' ')}
                    />
                  )}
                </svg>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 4: LYRICS, CROSS-LINGUAL SEMANTICS & STRICTLY GATED PLUGINS ==================== */}
      {activeTab === 'lyrics' && (
        <div className="space-y-6">
          <LyricsLanguageTab
            tracks={tracks}
            lyricsByTrack={lyricsByTrack}
            onUpdateLyrics={onUpdateLyrics}
            onSimilarityUpdated={() => {}}
          />

          {/* Cross-Lingual Semantic Embedding & Phrase Alignment Panel */}
          <div className="studio-surface p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-medium text-[#F2F1EE]">
                  {lang === 'zh'
                    ? `通用跨语言歌词与语义对照（${langDisplayName(trkA.language, 'zh')} ↔ ${langDisplayName(trkB.language, 'zh')}）`
                    : `Universal Cross-Lingual Lyric Comparison (${langDisplayName(trkA.language, 'en')} ↔ ${langDisplayName(trkB.language, 'en')})`}
                </h3>
                <p className="text-[11px] text-[#9CA3AF] mt-0.5">
                  {lang === 'zh'
                    ? '采用并排句对人工/语义分析架构（已永久废除字符 Jaccard 重合率）；语义向量余弦不等同于字面完全同义比例。'
                    : 'Uses multilingual semantic embeddings when installed alongside side-by-side line alignment; cosine distance is never treated as % identical meaning.'}
                </p>
              </div>
              <button
                type="button"
                disabled={semanticLoading}
                onClick={() => void handleRunSemanticCompare()}
                className="px-3.5 py-1.5 rounded bg-[#C8A977] text-[#0E1013] text-xs font-medium hover:bg-[#d6b98b]"
              >
                {semanticLoading
                  ? lang === 'zh' ? '计算中...' : 'Comparing...'
                  : lang === 'zh' ? '运行歌词句对与语义分析' : 'Compare Lyrics & Semantics'}
              </button>
            </div>

            {semanticRes && (
              <div className="space-y-3">
                <div className="studio-inset p-3 text-xs text-[#D6D3CE] flex flex-wrap items-center justify-between gap-2">
                  <span>{semanticRes.note}</span>
                  {semanticRes.semanticSimilarity !== null && (
                    <span className="font-mono-tabular text-[#5AA382] font-medium">
                      Cosine: {semanticRes.semanticSimilarity.toFixed(3)}
                    </span>
                  )}
                </div>

                {semanticRes.phrasePairs.length > 0 && (
                  <div className="grid grid-cols-1 gap-1.5 max-h-60 overflow-y-auto">
                    {semanticRes.phrasePairs.map((pp) => (
                      <div key={pp.index} className="studio-inset px-3 py-2 grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                        <div className="text-[#5D93C4]">
                          <span className="text-[10px] font-mono-tabular text-[#6B7280] mr-1.5">
                            {pp.timeA !== null ? `${pp.timeA}s` : `#${pp.index}`}
                          </span>
                          {pp.textA}
                        </div>
                        <div className="text-[#D4894A]">
                          <span className="text-[10px] font-mono-tabular text-[#6B7280] mr-1.5">
                            {pp.timeB !== null ? `${pp.timeB}s` : `#${pp.index}`}
                          </span>
                          {pp.textB}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Language-Specific Adaptation Plugin (STRICTLY GATED: 1989 Cantopop data NEVER leaks onto other uploads) */}
          {exampleLoaded ? (
            <div className="studio-surface p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-medium text-[#F2F1EE]">
                    {lang === 'zh'
                      ? '语言适应插件（1989 Built-in Case）：为什么粤语填词必须贴合原曲旋律？'
                      : 'Language Adaptation Plugin (1989 Case Study): Cantonese Tone–Melody Mapping'}
                  </h3>
                  <p className="text-xs text-[#9CA3AF] mt-1 leading-relaxed">
                    {lang === 'zh'
                      ? '仅针对内置 UCUG 2603 案例启用：绿线是副歌真实旋律走势，金线是「來日縱是千千闕歌」的粤语五度声调高低，两者同步起伏避免“倒字”。'
                      : 'Rendered strictly for the verified 1989 case study: green curve plots melody pitch and gold dashed curve plots Chao tone levels [1–5].'}
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded bg-[#C8A977]/15 text-[#C8A977] text-[10px]">
                  {lang === 'zh' ? '1989 内置实证数据（已校对）' : '1989 Case Data (Proofread)'}
                </span>
              </div>

              <ToneMelodyChart
                syllables={lyricsCaseData.cantoneseToneMapping.lines[0].syllables}
                accentColor="#5AA382"
              />
            </div>
          ) : (
            <div className="studio-surface p-4 text-xs text-[#9CA3AF] flex flex-wrap items-center justify-between gap-2">
              <span>
                {lang === 'zh'
                  ? `语种专项适应分析插件：当前设置 ${langDisplayName(trkA.language, 'zh')} ↔ ${langDisplayName(trkB.language, 'zh')}。为杜绝虚假分析，系统不会套用内置《千千阙歌》粤语协音数据；声调/音节对齐模块仅在导入逐字时间戳与校对歌词后启用。`
                  : `Language Adaptation Plugin (${langDisplayName(trkA.language, 'en')} ↔ ${langDisplayName(trkB.language, 'en')}): Currently unavailable for un-aligned uploads—built-in 1989 case study data is never injected into custom tracks.`}
              </span>
              <span className="px-2 py-0.5 rounded bg-white/6 text-[10px] text-[#6B7280]">Plugin Standby</span>
            </div>
          )}
        </div>
      )}

      {/* ==================== COLLAPSIBLE LAYER 4: ADVANCED PROFESSIONAL TOOLS ==================== */}
      <div className="studio-surface overflow-hidden">
        <button
          type="button"
          onClick={() => setAdvOpen((v) => !v)}
          className="w-full px-5 py-3.5 flex items-center justify-between text-xs font-medium text-[#9CA3AF] hover:text-[#F2F1EE]"
        >
          <span>
            {lang === 'zh'
              ? '第 4 层 · 专业方法、人工校对与原始参数（音符/和弦修改、12 半音移调得分、Chroma 热力分布、频谱参数）'
              : 'Layer 4 · Professional Methodology, Note/Chord Editing, 12-Shift Scores & Spectral Parameters'}
          </span>
          {advOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        </button>

        {advOpen && (
          <div className="p-5 pt-2 space-y-5 hairline-t">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditingSlot('A')}
                className={`px-3 py-1 rounded text-xs ${
                  editingSlot === 'A' ? 'bg-[#5D93C4]/25 text-[#F2F1EE]' : 'bg-[#0E1013] text-[#9CA3AF]'
                }`}
              >
                Edit Track A ({trkA.title})
              </button>
              <button
                type="button"
                onClick={() => setEditingSlot('B')}
                className={`px-3 py-1 rounded text-xs ${
                  editingSlot === 'B' ? 'bg-[#D4894A]/25 text-[#F2F1EE]' : 'bg-[#0E1013] text-[#9CA3AF]'
                }`}
              >
                Edit Track B ({trkB.title})
              </button>
            </div>

            {activeEditHarm && (
              <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto">
                {activeEditHarm.chords.slice(0, 24).map((ch) => (
                  <div key={ch.id} className="studio-inset px-2.5 py-1.5 text-xs">
                    <div className="text-[10px] font-mono-tabular text-[#6B7280]">{ch.startSec.toFixed(1)}s</div>
                    <input
                      type="text"
                      defaultValue={ch.chord}
                      onBlur={(e) => {
                        if (e.target.value !== ch.chord) void updateChordLabel(ch.id, e.target.value);
                      }}
                      className="w-14 bg-transparent text-[#F2F1EE] border-b border-white/10"
                    />
                    <div className="text-[10px] text-[#C8A977]">{ch.roman}</div>
                  </div>
                ))}
              </div>
            )}

            {activeEditMel && activeEditMel.notes.length > 0 && (
              <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto">
                {activeEditMel.notes.slice(0, 24).map((n) => (
                  <div key={n.id} className="studio-inset px-2 py-1 flex items-center gap-1.5 text-xs">
                    <span className="font-mono-tabular">{n.noteName}</span>
                    <button type="button" onClick={() => void adjustNoteSemitone(n.id, -1)} className="px-1 bg-white/5 rounded text-[10px]">-1</button>
                    <button type="button" onClick={() => void adjustNoteSemitone(n.id, 1)} className="px-1 bg-white/5 rounded text-[10px]">+1</button>
                  </div>
                ))}
              </div>
            )}

            {alignment?.shiftScores && (
              <div className="space-y-1.5">
                <div className="text-xs text-[#9CA3AF]">12-Transposition DTW Chroma Scores (Track B → A)</div>
                <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5 text-center font-mono-tabular text-[10px]">
                  {alignment.shiftScores.map((s) => (
                    <div
                      key={s.shiftSemitones}
                      className={`p-1.5 rounded ${
                        s.shiftSemitones === shift
                          ? 'bg-[#C8A977]/25 text-[#C8A977] border border-[#C8A977]/50'
                          : 'bg-[#0E1013] text-[#9CA3AF]'
                      }`}
                    >
                      <div>{s.shiftSemitones >= 0 ? `+${s.shiftSemitones}` : s.shiftSemitones}</div>
                      <div>{(s.score * 100).toFixed(0)}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {harmA && harmB && (
              <div className="space-y-2">
                <div className="grid grid-cols-[64px_repeat(12,minmax(0,1fr))] gap-1 text-center text-[10px] font-mono-tabular">
                  <div />
                  {harmA.pitchClasses.map((pc) => (
                    <div key={pc} className="text-[#6B7280]">{pc}</div>
                  ))}
                  <div className="text-left text-[#5D93C4]">Track A</div>
                  {harmA.normalizedChroma.map((v, i) => (
                    <div key={i} className="h-6 rounded-xs flex items-center justify-center" style={{ backgroundColor: '#5D93C4', opacity: Math.max(0.15, v), color: v > 0.55 ? '#0E1013' : '#F2F1EE' }}>
                      {v.toFixed(1)}
                    </div>
                  ))}
                  <div className="text-left text-[#D4894A]">Track B</div>
                  {harmB.normalizedChroma.map((v, i) => (
                    <div key={i} className="h-6 rounded-xs flex items-center justify-center" style={{ backgroundColor: '#D4894A', opacity: Math.max(0.15, v), color: v > 0.55 ? '#0E1013' : '#F2F1EE' }}>
                      {v.toFixed(1)}
                    </div>
                  ))}
                </div>
                <div className="text-[11px] text-[#6B7280]">
                  Spectral Centroid: A {featA?.advanced?.spectralCentroidHz ?? '—'} Hz · B {featB?.advanced?.spectralCentroidHz ?? '—'} Hz (Signal brightness only; never used to infer emotion or cultural identity).
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
