import React, { useState } from 'react';
import { Download, AlertTriangle, Edit3, Check, Play } from 'lucide-react';
import { AnalysisJob, ExtractedChord, ExtractedNote, TrackSlot, UploadedTrack } from '@/types/lab';
import { api } from '@/api/client';
import { useAudio } from '@/audio/AudioContext';
import { useI18n } from '@/i18n/I18nContext';

interface Props {
  tracks: Partial<Record<TrackSlot, UploadedTrack>>;
  job: AnalysisJob;
  onUpdateJobTrack: (trackId: string, patch: Partial<AnalysisJob['results']['tracks'][string]>) => void;
}

export const MelodyHarmonyTab: React.FC<Props> = ({ tracks, job, onUpdateJobTrack }) => {
  const { engine, state } = useAudio();
  const { lang } = useI18n();
  const [normalized, setNormalized] = useState(true);
  const [showPianoRoll, setShowPianoRoll] = useState(true);
  const [editingSlot, setEditingSlot] = useState<'A' | 'B'>('A');
  const [savingNotes, setSavingNotes] = useState(false);

  const trkA = tracks.A;
  const trkB = tracks.B;
  if (!trkA || !trkB) return null;

  const anA = job.results.tracks[trkA.trackId];
  const anB = job.results.tracks[trkB.trackId];
  const melA = anA?.melody;
  const melB = anB?.melody;
  const harmA = anA?.harmony;
  const harmB = anB?.harmony;
  const tonicA = anA?.features?.tonicSemitone ?? 0;
  const tonicB = anB?.features?.tonicSemitone ?? 0;

  const maxDur = Math.max(trkA.durationSec, trkB.durationSec, 1);

  const width = 920;
  const height = 240;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const minVal = normalized ? -12 : 40;
  const maxVal = normalized ? 24 : 84;

  const toX = (t: number) => padL + (t / maxDur) * plotW;
  const toY = (v: number) => padT + ((maxVal - v) / (maxVal - minVal)) * plotH;

  const buildSegments = (f0Series: { t: number; midi: number | null; normMidi: number | null }[]) => {
    const segments: string[] = [];
    let cur: string[] = [];
    for (const pt of f0Series) {
      const val = normalized ? pt.normMidi : pt.midi;
      if (val === null || val === undefined) {
        if (cur.length > 1) segments.push(cur.join(' '));
        cur = [];
      } else {
        cur.push(`${toX(pt.t).toFixed(1)},${toY(val).toFixed(1)}`);
      }
    }
    if (cur.length > 1) segments.push(cur.join(' '));
    return segments;
  };

  const activeEditTrack = editingSlot === 'A' ? trkA : trkB;
  const activeEditMel = editingSlot === 'A' ? melA : melB;
  const activeEditHarm = editingSlot === 'A' ? harmA : harmB;

  const adjustNoteSemitone = async (noteId: string, delta: number) => {
    if (!activeEditMel) return;
    const nextNotes: ExtractedNote[] = activeEditMel.notes.map((n) =>
      n.id === noteId ? { ...n, midi: n.midi + delta } : n
    );
    setSavingNotes(true);
    try {
      const updated = await api.updateMelodyNotes(activeEditTrack.trackId, nextNotes);
      onUpdateJobTrack(activeEditTrack.trackId, { melody: updated });
    } finally {
      setSavingNotes(false);
    }
  };

  const updateChordLabel = async (chordId: string, newChord: string) => {
    if (!activeEditHarm) return;
    const nextChords: ExtractedChord[] = activeEditHarm.chords.map((c) =>
      c.id === chordId ? { ...c, chord: newChord } : c
    );
    const updated = await api.updateHarmonyChords(activeEditTrack.trackId, nextChords);
    onUpdateJobTrack(activeEditTrack.trackId, { harmony: updated });
  };

  const renderPianoRollRects = (
    notes: ExtractedNote[] | undefined,
    tonic: number,
    color: string
  ) => {
    if (!notes || !showPianoRoll) return null;
    return notes.map((n) => {
      const yVal = normalized ? ((n.midi - tonic) % 24) : n.midi;
      const x = toX(n.startSec);
      const w = Math.max(2, toX(n.startSec + n.durationSec) - x);
      const y = toY(yVal) - 3;
      return (
        <rect
          key={n.id}
          x={x}
          y={y}
          width={w}
          height={6}
          rx={1}
          fill={color}
          fillOpacity={0.28}
          stroke={color}
          strokeOpacity={0.65}
          strokeWidth={0.6}
        />
      );
    });
  };

  return (
    <div className="space-y-6">
      {(melA?.quality === 'insufficient_vocal_signal' || melB?.quality === 'insufficient_vocal_signal') && (
        <div className="p-3.5 rounded-lg bg-[#D4894A]/12 border border-[#D4894A]/40 text-xs text-[#F2F1EE] flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-[#D4894A] shrink-0 mt-0.5" />
          <div>
            {melA?.quality === 'insufficient_vocal_signal' && (
              <div>Track A ({trkA.title}): {melA.qualityNote}</div>
            )}
            {melB?.quality === 'insufficient_vocal_signal' && (
              <div>Track B ({trkB.title}): {melB.qualityNote}</div>
            )}
          </div>
        </div>
      )}

      {/* Dual Piano Roll + F0 Contour Overlay */}
      <div className="studio-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-medium text-[#F2F1EE]">
              {lang === 'zh' ? '双歌曲 Piano Roll 钢琴卷帘与 F0 旋律叠加' : 'Dual-Track Piano Roll & F0 Pitch Contour Overlay'}
            </h3>
            <p className="text-[11px] text-[#9CA3AF] mt-0.5">
              {lang === 'zh'
                ? '真实提取的 MIDI 音符块 + pYIN 基频曲线；支持调性归一化对比、点击试听及导出标准 MIDI 文件。'
                : 'Real extracted MIDI note blocks + pYIN F0 curves; click timeline to audition or export .mid.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setNormalized(true)}
              className={`px-2.5 py-1 rounded text-xs ${
                normalized ? 'bg-[#C8A977]/20 text-[#C8A977]' : 'bg-[#0E1013] text-[#9CA3AF]'
              }`}
            >
              {lang === 'zh' ? '调性归一化' : 'Key-Normalized'}
            </button>
            <button
              type="button"
              onClick={() => setNormalized(false)}
              className={`px-2.5 py-1 rounded text-xs ${
                !normalized ? 'bg-[#C8A977]/20 text-[#C8A977]' : 'bg-[#0E1013] text-[#9CA3AF]'
              }`}
            >
              {lang === 'zh' ? '原始 MIDI 音高' : 'Native MIDI'}
            </button>
            <button
              type="button"
              onClick={() => setShowPianoRoll((v) => !v)}
              className={`px-2.5 py-1 rounded text-xs ${
                showPianoRoll ? 'bg-[#5AA382]/20 text-[#8FC5AF]' : 'bg-[#0E1013] text-[#9CA3AF]'
              }`}
            >
              Piano Roll
            </button>
            <a
              href={`/api/tracks/${trkA.trackId}/midi`}
              className="px-2.5 py-1 rounded bg-[#0E1013] border border-white/10 hover:border-white/25 text-xs text-[#F2F1EE] flex items-center gap-1"
            >
              <Download className="w-3 h-3 text-[#5D93C4]" /> A.mid
            </a>
            <a
              href={`/api/tracks/${trkB.trackId}/midi`}
              className="px-2.5 py-1 rounded bg-[#0E1013] border border-white/10 hover:border-white/25 text-xs text-[#F2F1EE] flex items-center gap-1"
            >
              <Download className="w-3 h-3 text-[#D4894A]" /> B.mid
            </a>
          </div>
        </div>

        <div className="studio-inset p-3">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const x = ((e.clientX - rect.left) / rect.width) * width;
              const sec = Math.max(0, Math.min(maxDur, ((x - padL) / plotW) * maxDur));
              void engine.playUrl(`/api/tracks/${trkA.trackId}/audio/working`, {
                label: `A: ${trkA.title}`,
                color: '#5D93C4',
                trackId: trkA.trackId,
                startSec: Math.min(sec, Math.max(0, trkA.durationSec - 0.5)),
              });
            }}
            className="w-full cursor-pointer"
          >
            {(normalized ? [-12, 0, 7, 12, 19] : [48, 60, 72, 84]).map((val) => {
              const y = toY(val);
              return (
                <g key={val}>
                  <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="rgba(255,255,255,0.06)" />
                  <text x={padL - 6} y={y + 3} textAnchor="end" fill="#6B7280" fontSize="9" fontFamily="var(--font-mono)">
                    {normalized ? (val === 0 ? 'Tonic' : `${val > 0 ? '+' : ''}${val}st`) : `M${val}`}
                  </text>
                </g>
              );
            })}

            {renderPianoRollRects(melA?.notes, tonicA, '#5D93C4')}
            {renderPianoRollRects(melB?.notes, tonicB, '#D4894A')}

            {melA &&
              buildSegments(melA.f0Series).map((pts, idx) => (
                <polyline key={`a-${idx}`} fill="none" stroke="#5D93C4" strokeWidth={1.8} points={pts} />
              ))}

            {melB &&
              buildSegments(melB.f0Series).map((pts, idx) => (
                <polyline key={`b-${idx}`} fill="none" stroke="#D4894A" strokeWidth={1.8} strokeOpacity={0.9} points={pts} />
              ))}

            {state.mode === 'url' && (
              <line
                x1={toX(state.currentTime)}
                y1={padT}
                x2={toX(state.currentTime)}
                y2={height - padB}
                stroke="#F2F1EE"
                strokeWidth={1.5}
              />
            )}
          </svg>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9CA3AF]">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-[#5D93C4]" /> A · {trkA.title} ({melA?.noteCount ?? 0} notes)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-[#D4894A]" /> B · {trkB.title} ({melB?.noteCount ?? 0} notes)
            </span>
          </div>
          <span>{lang === 'zh' ? '点击旋律图即可定位播放真实录音' : 'Click timeline to audition'}</span>
        </div>
      </div>

      {/* Auditionable Chord Progression & Manual Note/Chord Editor */}
      <div className="studio-surface p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Edit3 className="w-4 h-4 text-[#C8A977]" />
            <h3 className="text-sm font-medium text-[#F2F1EE]">
              {lang === 'zh' ? '和弦时间轴试听与人工纠错（支持原声片段试听）' : 'Auditionable Chord Progression & Note Editor'}
            </h3>
          </div>
          <div className="flex items-center gap-1.5 bg-[#0E1013] p-0.5 rounded-md">
            <button
              type="button"
              onClick={() => setEditingSlot('A')}
              className={`px-3 py-1 rounded text-xs ${
                editingSlot === 'A' ? 'bg-[#5D93C4]/25 text-[#F2F1EE]' : 'text-[#9CA3AF]'
              }`}
            >
              Track A · {trkA.title}
            </button>
            <button
              type="button"
              onClick={() => setEditingSlot('B')}
              className={`px-3 py-1 rounded text-xs ${
                editingSlot === 'B' ? 'bg-[#D4894A]/25 text-[#F2F1EE]' : 'text-[#9CA3AF]'
              }`}
            >
              Track B · {trkB.title}
            </button>
          </div>
        </div>

        {activeEditHarm && (
          <div className="space-y-3">
            <div className="text-xs text-[#9CA3AF]">
              {lang === 'zh'
                ? '点击和弦卡片右上角播放按钮，可直接试听该和弦所在真实录音片段；点击和弦名可修改。'
                : 'Click play on any chord block to audition that exact audio segment, or edit chord symbols inline.'}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 max-h-64 overflow-y-auto p-0.5">
              {activeEditHarm.chords.slice(0, 36).map((ch) => (
                <div key={ch.id} className="studio-inset p-3 space-y-1.5">
                  <div className="flex items-center justify-between font-mono-tabular text-[10px] text-[#6B7280]">
                    <span>{ch.startSec.toFixed(1)}–{ch.endSec.toFixed(1)}s</span>
                    <button
                      type="button"
                      onClick={() =>
                        void engine.playUrl(`/api/tracks/${activeEditTrack.trackId}/audio/working`, {
                          label: `${editingSlot} · ${ch.chord} (${ch.roman})`,
                          color: editingSlot === 'A' ? '#5D93C4' : '#D4894A',
                          trackId: activeEditTrack.trackId,
                          startSec: ch.startSec,
                          loopRange: [ch.startSec, ch.endSec],
                        })
                      }
                      className="p-1 rounded bg-white/8 hover:bg-[#C8A977] text-[#F2F1EE] hover:text-[#0E1013] transition-colors"
                      title={`Audition ${ch.chord}`}
                    >
                      <Play className="w-2.5 h-2.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    defaultValue={ch.chord}
                    onBlur={(e) => {
                      if (e.target.value !== ch.chord) {
                        void updateChordLabel(ch.id, e.target.value);
                      }
                    }}
                    className="w-full bg-transparent text-lg font-editorial text-[#F2F1EE] border-b border-white/10 focus:border-[#C8A977] focus:outline-none"
                  />
                  <div className="flex items-center justify-between text-[11px] font-mono-tabular">
                    <span className="text-[#C8A977]">{ch.roman}</span>
                    <span className="text-[#6B7280]">{Math.round(ch.templateMatch * 100)}%</span>
                  </div>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-[#6B7280]">{activeEditHarm.methodNote}</p>
          </div>
        )}

        {activeEditMel && activeEditMel.notes.length > 0 && (
          <div className="space-y-2 pt-3 hairline-t">
            <div className="flex items-center justify-between text-xs text-[#9CA3AF]">
              <span>
                {lang === 'zh'
                  ? '主旋律音符列表（点击音名播放对应时间点，或按 ±1 半音纠错）'
                  : 'Extracted Melody Notes (Click pitch to audition, ±1 semitone to correct)'}
              </span>
              {savingNotes && <span className="text-[#5AA382] flex items-center gap-1"><Check className="w-3 h-3" /> Saved</span>}
            </div>
            <div className="flex flex-wrap gap-2 max-h-44 overflow-y-auto">
              {activeEditMel.notes.slice(0, 28).map((n) => (
                <div key={n.id} className="studio-inset px-2.5 py-1.5 flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      void engine.playUrl(`/api/tracks/${activeEditTrack.trackId}/audio/working`, {
                        label: `${editingSlot}: ${activeEditTrack.title}`,
                        color: editingSlot === 'A' ? '#5D93C4' : '#D4894A',
                        trackId: activeEditTrack.trackId,
                        startSec: n.startSec,
                      })
                    }
                    className="font-mono-tabular text-[#F2F1EE] hover:text-[#C8A977]"
                    title={`Audition at ${n.startSec}s`}
                  >
                    {n.noteName}
                  </button>
                  <div className="flex items-center gap-1 text-[10px]">
                    <button
                      type="button"
                      onClick={() => void adjustNoteSemitone(n.id, -1)}
                      className="px-1 rounded bg-white/5 hover:bg-white/15 text-[#9CA3AF]"
                    >
                      -1
                    </button>
                    <button
                      type="button"
                      onClick={() => void adjustNoteSemitone(n.id, 1)}
                      className="px-1 rounded bg-white/5 hover:bg-white/15 text-[#9CA3AF]"
                    >
                      +1
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {harmA && harmB && (
          <div className="space-y-2 pt-3 hairline-t">
            <div className="text-xs text-[#9CA3AF]">
              {lang === 'zh' ? '调性归一化 12 音级色度能量热力图' : 'Key-Normalized 12-Bin Chroma Heatmap'}
            </div>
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
          </div>
        )}
      </div>
    </div>
  );
};
