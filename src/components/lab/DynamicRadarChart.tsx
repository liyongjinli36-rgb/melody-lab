import React from 'react';
import { PairSimilarityDimension } from '@/types/lab';
import { useI18n } from '@/i18n/I18nContext';

interface Props {
  dimensions: PairSimilarityDimension[];
  selectedDimId: string;
  onSelectDim: (id: string) => void;
  pairLabel?: string;
}

export const DynamicRadarChart: React.FC<Props> = ({
  dimensions,
  selectedDimId,
  onSelectDim,
  pairLabel,
}) => {
  const { lang } = useI18n();
  const size = 340;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 108;
  const n = Math.max(3, dimensions.length);

  const getPoint = (index: number, value: number) => {
    const angle = (Math.PI * 2 * index) / n - Math.PI / 2;
    return {
      x: cx + Math.cos(angle) * radius * value,
      y: cy + Math.sin(angle) * radius * value,
    };
  };

  const rings = [0.25, 0.5, 0.75, 1.0];
  const pts = dimensions
    .map((d, idx) => {
      const val = d.score ?? 0;
      const p = getPoint(idx, val);
      return `${p.x},${p.y}`;
    })
    .join(' ');

  return (
    <div className="flex flex-col items-center">
      <svg viewBox={`0 0 ${size} ${size}`} className="w-full max-w-[340px]">
        {rings.map((r) => {
          const rPts = dimensions
            .map((_, idx) => {
              const p = getPoint(idx, r);
              return `${p.x},${p.y}`;
            })
            .join(' ');
          return (
            <polygon
              key={r}
              points={rPts}
              fill="none"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth={r === 1 ? 1.2 : 0.8}
              strokeDasharray={r < 1 ? '2,3' : undefined}
            />
          );
        })}

        {dimensions.map((d, idx) => {
          const outer = getPoint(idx, 1);
          const labelPt = getPoint(idx, 1.22);
          const isSelected = d.id === selectedDimId;
          const shortName =
            lang === 'zh'
              ? d.nameZh.replace('相似度', '').replace('匹配度', '').replace('接近度', '').replace('重合度', '')
              : d.nameEn.split(' ')[0];

          return (
            <g key={d.id} onClick={() => onSelectDim(d.id)} className="cursor-pointer">
              <line
                x1={cx}
                y1={cy}
                x2={outer.x}
                y2={outer.y}
                stroke={isSelected ? '#C8A977' : 'rgba(255,255,255,0.08)'}
                strokeWidth={isSelected ? 1.5 : 0.8}
              />
              <text
                x={labelPt.x}
                y={labelPt.y}
                textAnchor="middle"
                dominantBaseline="middle"
                fill={isSelected ? '#C8A977' : '#9CA3AF'}
                fontSize="10"
                fontFamily="var(--font-sans)"
              >
                {shortName}
              </text>
            </g>
          );
        })}

        <polygon
          points={pts}
          fill="#C8A977"
          fillOpacity={0.16}
          stroke="#C8A977"
          strokeWidth={2}
        />

        {dimensions.map((d, idx) => {
          const val = d.score ?? 0;
          const p = getPoint(idx, val);
          return (
            <circle
              key={d.id}
              cx={p.x}
              cy={p.y}
              r={d.score === null ? 2.5 : 4}
              fill={d.score === null ? '#4B5563' : '#C8A977'}
              stroke="#0E1013"
              strokeWidth={1}
              className="cursor-pointer"
              onClick={() => onSelectDim(d.id)}
            />
          );
        })}
      </svg>

      {pairLabel && (
        <div className="text-[11px] text-[#9CA3AF] mt-1 font-mono-tabular">
          {pairLabel}
        </div>
      )}
    </div>
  );
};
