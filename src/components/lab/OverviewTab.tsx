import React, { useState } from 'react';
import { AlertTriangle, Info } from 'lucide-react';
import { AnalysisJob, PairComparisonResult, TrackSlot, UploadedTrack } from '@/types/lab';
import { useI18n } from '@/i18n/I18nContext';

interface Props {
  tracks: Partial<Record<TrackSlot, UploadedTrack>>;
  job: AnalysisJob;
  overrideComparison?: PairComparisonResult | null;
}

export const OverviewTab: React.FC<Props> = ({ tracks, job, overrideComparison }) => {
  const { lang } = useI18n();
  const a = tracks.A;
  const b = tracks.B;
  const c = tracks.C;

  const pairKeys = Object.keys(job.results.comparisons);
  const [selectedPairKey, setSelectedPairKey] = useState<string>(pairKeys[0] ?? '');
  const activeKey = job.results.comparisons[selectedPairKey] ? selectedPairKey : pairKeys[0] ?? '';

  const comparison =
    overrideComparison && activeKey === pairKeys[0]
      ? overrideComparison
      : job.results.comparisons[activeKey];

  const [selectedDimId, setSelectedDimId] = useState<string>('melodic');

  if (!a || !b) return null;

  const anA = job.results.tracks[a.trackId];
  const anB = job.results.tracks[b.trackId];
  const dims = comparison?.dimensions ?? [];
  const selectedDim = dims.find((d) => d.id === selectedDimId) ?? dims[0];

  return (
    <div className="space-y-6">
      {/* Unrelated Songs Warning */}
      {comparison?.unrelatedWarning && (
        <div className="p-4 rounded-lg bg-[#D4894A]/12 border border-[#D4894A]/40 flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 text-[#D4894A] shrink-0 mt-0.5" />
          <div className="text-xs text-[#F2F1EE] leading-relaxed">
            <strong className="text-[#D4894A] mr-1.5">
              {lang === 'zh' ? '低声学关联提示：' : 'Unrelated Music Guard:'}
            </strong>
            {comparison.unrelatedMessage}
          </div>
        </div>
      )}

      {/* Pair selector if 3rd track exists */}
      {pairKeys.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {pairKeys.map((pk) => {
            const [id1, id2] = pk.split('__');
            const t1 = [a, b, c].find((t) => t?.trackId === id1);
            const t2 = [a, b, c].find((t) => t?.trackId === id2);
            return (
              <button
                key={pk}
                type="button"
                onClick={() => setSelectedPairKey(pk)}
                className={`px-3 py-1.5 rounded-md text-xs border ${
                  activeKey === pk
                    ? 'bg-[#232830] border-[#C8A977] text-[#F2F1EE]'
                    : 'bg-[#15181D] border-white/8 text-[#9CA3AF]'
                }`}
              >
                {t1?.slot} ({t1?.title}) ↔ {t2?.slot} ({t2?.title})
              </button>
            );
          })}
        </div>
      )}

      {/* Side-by-Side Acoustic Feature Telemetry */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {[
          { track: a, an: anA, color: '#5D93C4', slot: 'A' },
          { track: b, an: anB, color: '#D4894A', slot: 'B' },
        ].map(({ track, an, color, slot }) => {
          const f = an?.features;
          const m = an?.melody;
          return (
            <div key={track.trackId} className="studio-surface p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-medium" style={{ color }}>
                    Track {slot} · {track.artist}
                  </div>
                  <h3 className="text-lg font-medium text-[#F2F1EE]">{track.title}</h3>
                </div>
                <span className="font-mono-tabular text-xs text-[#9CA3AF]">
                  {track.durationSec.toFixed(1)}s
                </span>
              </div>

              {f && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                  <div className="studio-inset p-2.5">
                    <div className="text-[#6B7280] text-[10px]">BPM (Conf.)</div>
                    <div className="text-[#F2F1EE] font-mono-tabular mt-0.5">
                      {f.bpm} <span className="text-[#6B7280]">({Math.round(f.bpmConfidence * 100)}%)</span>
                    </div>
                  </div>
                  <div className="studio-inset p-2.5">
                    <div className="text-[#6B7280] text-[10px]">Key (Corr.)</div>
                    <div className="text-[#F2F1EE] font-mono-tabular mt-0.5">
                      {f.key} <span className="text-[#6B7280]">({Math.round(f.keyConfidence * 100)}%)</span>
                    </div>
                  </div>
                  <div className="studio-inset p-2.5">
                    <div className="text-[#6B7280] text-[10px]">Pitch Range</div>
                    <div className="text-[#F2F1EE] font-mono-tabular mt-0.5">
                      {m?.pitchRange ?? '—'}
                    </div>
                  </div>
                  <div className="studio-inset p-2.5">
                    <div className="text-[#6B7280] text-[10px]">RMS / Dynamic</div>
                    <div className="text-[#F2F1EE] font-mono-tabular mt-0.5">
                      {f.rmsDb} dB / {f.dynamicRangeDb} dB
                    </div>
                  </div>
                  <div className="studio-inset p-2.5">
                    <div className="text-[#6B7280] text-[10px]">Spectral Centroid</div>
                    <div className="text-[#F2F1EE] font-mono-tabular mt-0.5">
                      {f.spectralCentroidHz} Hz
                    </div>
                  </div>
                  <div className="studio-inset p-2.5">
                    <div className="text-[#6B7280] text-[10px]">Melody Signal</div>
                    <div className="text-[#F2F1EE] font-mono-tabular mt-0.5">
                      {m?.quality === 'good' ? `${m.noteCount} notes` : 'Weak vocal'}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Pairwise Multi-Dimensional Similarity */}
      {comparison && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 studio-surface p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium text-[#F2F1EE]">
                {lang === 'zh' ? '分维度量化相似度（不作无依据加权总分）' : 'Multi-Dimensional Similarity (Independent Metrics)'}
              </h3>
            </div>

            <div className="space-y-3">
              {dims.map((dim) => {
                const active = dim.id === selectedDim?.id;
                const pct = dim.score !== null ? Math.round(dim.score * 100) : null;
                return (
                  <button
                    key={dim.id}
                    type="button"
                    onClick={() => setSelectedDimId(dim.id)}
                    className={`w-full text-left p-3 rounded-lg transition-colors ${
                      active ? 'bg-[#1D2128] ring-1 ring-[#C8A977]/60' : 'bg-[#0E1013]/70 hover:bg-[#1D2128]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-[#F2F1EE] font-medium">
                        {lang === 'zh' ? dim.nameZh : dim.nameEn}
                      </span>
                      <span className="font-mono-tabular text-[#C8A977]">
                        {pct !== null ? `${pct}%` : dim.status === 'not_provided' ? 'No Lyrics' : 'Insufficient Signal'}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#15181D] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${pct ?? 0}%`,
                          backgroundColor:
                            pct === null ? '#374151' : pct >= 80 ? '#5AA382' : pct >= 55 ? '#C8A977' : '#D4894A',
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="text-[11px] text-[#6B7280] flex items-start gap-2 pt-2">
              <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#9CA3AF]" />
              <span>{comparison.policyNote}</span>
            </div>
          </div>

          {selectedDim && (
            <div className="lg:col-span-5 studio-surface p-5 space-y-4">
              <div>
                <div className="text-[11px] text-[#C8A977] uppercase tracking-wider">
                  {lang === 'zh' ? '指标方法论解释' : 'Metric Documentation'}
                </div>
                <h4 className="text-lg font-medium text-[#F2F1EE] mt-1">
                  {lang === 'zh' ? selectedDim.nameZh : selectedDim.nameEn}
                </h4>
              </div>

              <div className="space-y-3 text-xs leading-relaxed">
                <div>
                  <div className="text-[#6B7280] mb-0.5">{lang === 'zh' ? '定义' : 'Definition'}</div>
                  <p className="text-[#F2F1EE]/90">{selectedDim.definition}</p>
                </div>
                <div>
                  <div className="text-[#6B7280] mb-0.5">{lang === 'zh' ? '算法与路径' : 'Method'}</div>
                  <p className="text-[#9CA3AF]">{selectedDim.method}</p>
                </div>
                <div>
                  <div className="text-[#6B7280] mb-0.5">{lang === 'zh' ? '分析范围与观察' : 'Scope & Observation'}</div>
                  <p className="text-[#F2F1EE]/90">{selectedDim.scope}</p>
                </div>
                <div className="pt-2 hairline-t">
                  <div className="text-[#D4894A] mb-0.5">{lang === 'zh' ? '方法局限性' : 'Limitations'}</div>
                  <p className="text-[#9CA3AF]">{selectedDim.limitations}</p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
