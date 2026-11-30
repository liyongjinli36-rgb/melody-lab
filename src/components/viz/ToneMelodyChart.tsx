import React from 'react';
import { useI18n } from '@/i18n/I18nContext';

export interface ToneSyllable {
  char: string;
  jyutping: string;
  tone: number;
  chao: string;
  pitchLevel: number; // linguistic register 1..5
  midi: number;
  noteName: string;
  match: string;
}

interface Props {
  syllables: ToneSyllable[];
  accentColor: string;
}

export const ToneMelodyChart: React.FC<Props> = ({ syllables, accentColor }) => {
  const { lang } = useI18n();
  const width = 820;
  const height = 270;
  const padL = 70;
  const padR = 30;
  const padT = 28;
  const padB = 64;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const midiMin = 58;
  const midiMax = 75;

  const xForIdx = (i: number) =>
    padL + ((i + 0.5) / Math.max(1, syllables.length)) * plotW;

  const yForMidi = (m: number) =>
    padT + ((midiMax - m) / (midiMax - midiMin)) * plotH;

  // Map linguistic Chao register (1..5) onto the same visual height band
  const yForChao = (lvl: number) =>
    padT + ((5.2 - lvl) / 4.2) * plotH;

  const melodyPoints = syllables
    .map((s, i) => `${xForIdx(i)},${yForMidi(s.midi)}`)
    .join(' ');

  const tonePoints = syllables
    .map((s, i) => `${xForIdx(i)},${yForChao(s.pitchLevel)}`)
    .join(' ');

  return (
    <div className="bg-[#191C20] hairline-border p-4">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-3 mb-2 hairline-b text-xs">
        <div className="flex items-center gap-5">
          <span className="flex items-center gap-2 font-mono-tabular text-[#F0EFEB]">
            <span className="w-4 h-[2px]" style={{ backgroundColor: accentColor }} />
            {lang === 'zh' ? '旋律音高 (MIDI)' : 'Melody Pitch (MIDI)'}
          </span>
          <span className="flex items-center gap-2 font-mono-tabular text-[#C2A478]">
            <span className="w-4 border-t-2 border-dashed border-[#C2A478]" />
            {lang === 'zh'
              ? '粤语声调五度相对音域 (Chao 1–5)'
              : 'Cantonese Chao Pitch Register (1–5)'}
          </span>
        </div>
        <span className="font-mono-tabular text-[11px] text-[#969DA5]">
          {lang === 'zh'
            ? '注：声调编号(1–6)非线性音高，此处按五度值绘制'
            : 'Tone IDs (1–6) are categorical; plotted by Chao contour height'}
        </span>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full">
        {/* Linguistic register bands */}
        {[
          { label: 'High [5]', lvl: 5 },
          { label: 'Mid [3]', lvl: 3 },
          { label: 'Low [2]', lvl: 2 },
        ].map((band) => {
          const y = yForChao(band.lvl);
          return (
            <g key={band.label}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="#2B3036"
                strokeDasharray="2,4"
              />
              <text
                x={padL - 8}
                y={y + 3}
                textAnchor="end"
                fill="#676E77"
                fontSize="9"
                fontFamily="var(--font-mono)"
              >
                {band.label}
              </text>
            </g>
          );
        })}

        {/* Vertical guides per syllable */}
        {syllables.map((s, i) => {
          const x = xForIdx(i);
          return (
            <g key={i}>
              <line
                x1={x}
                y1={padT}
                x2={x}
                y2={height - padB}
                stroke="#23272D"
              />
              {/* Chinese Character */}
              <text
                x={x}
                y={height - 40}
                textAnchor="middle"
                fill="#F0EFEB"
                fontSize="16"
                fontFamily="var(--font-serif)"
              >
                {s.char}
              </text>
              {/* Jyutping + Tone */}
              <text
                x={x}
                y={height - 23}
                textAnchor="middle"
                fill="#969DA5"
                fontSize="10"
                fontFamily="var(--font-mono)"
              >
                {s.jyutping}
              </text>
              {/* Chao value + Note */}
              <text
                x={x}
                y={height - 9}
                textAnchor="middle"
                fill="#C2A478"
                fontSize="9"
                fontFamily="var(--font-mono)"
              >
                [{s.chao}] · {s.noteName}
              </text>
            </g>
          );
        })}

        {/* Chao Tone Contour */}
        <polyline
          fill="none"
          stroke="#C2A478"
          strokeWidth={2}
          strokeDasharray="5,4"
          points={tonePoints}
        />

        {/* Melody Contour */}
        <polyline
          fill="none"
          stroke={accentColor}
          strokeWidth={2.5}
          points={melodyPoints}
        />

        {/* Nodes */}
        {syllables.map((s, i) => {
          const x = xForIdx(i);
          return (
            <g key={`pts-${i}`}>
              <circle
                cx={x}
                cy={yForChao(s.pitchLevel)}
                r={3.5}
                fill="#101214"
                stroke="#C2A478"
                strokeWidth={1.6}
              />
              <circle
                cx={x}
                cy={yForMidi(s.midi)}
                r={4.2}
                fill={accentColor}
                stroke="#101214"
                strokeWidth={1}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
};
