import React from 'react';
import { SimilarityDimension } from '@/types/music';
import { useI18n } from '@/i18n/I18nContext';

interface Props {
  dimensions: SimilarityDimension[];
  selectedDimId: string;
  onSelectDim: (id: string) => void;
}

const PAIR_CONFIG = [
  { key: 'jp-pc' as const, color: '#56927A', labelEn: 'JP vs PC (千千闕歌)', labelZh: '日版 vs 陈慧娴版' },
  { key: 'jp-am' as const, color: '#C8844B', labelEn: 'JP vs AM (夕陽之歌)', labelZh: '日版 vs 梅艳芳版' },
  { key: 'pc-am' as const, color: '#6189A8', labelEn: 'PC vs AM (HK Twins)', labelZh: '陈慧娴版 vs 梅艳芳版' },
];

export const RadarChart: React.FC<Props> = ({ dimensions, selectedDimId, onSelectDim }) => {
  const { lang } = useI18n();
  const size = 380;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 124;
  const n = dimensions.length;

  const getPoint = (index: number, value: number) => {
    const angle = (Math.PI * 2 * index) / n - Math.PI / 2;
    return {
      x: cx + Math.cos(angle) * radius * value,
      y: cy + Math.sin(angle) * radius * value,
    };
  };

  const rings = [0.25, 0.5, 0.75, 1.0];

  return (
    <div className="flex flex-col items-center">
      <svg viewBox={`0 0 ${size} ${size}`} className="w-full max-w-[380px]">
        {/* Concentric rings */}
        {rings.map((r) => {
          const pts = dimensions
            .map((_, idx) => {
              const p = getPoint(idx, r);
              return `${p.x},${p.y}`;
            })
            .join(' ');
          return (
            <polygon
              key={r}
              points={pts}
              fill="none"
              stroke="#30353B"
              strokeWidth={r === 1 ? 1.2 : 0.75}
              strokeDasharray={r < 1 ? '2,3' : undefined}
            />
          );
        })}

        {/* Radial spokes */}
        {dimensions.map((d, idx) => {
          const outer = getPoint(idx, 1);
          const labelPt = getPoint(idx, 1.19);
          const isSelected = d.id === selectedDimId;
          const shortName =
            lang === 'zh'
              ? d.nameZh.replace('相似度', '').replace('度', '')
              : d.nameEn.split(' ')[0];

          return (
            <g
              key={d.id}
              onClick={() => onSelectDim(d.id)}
              className="cursor-pointer"
            >
              <line
                x1={cx}
                y1={cy}
                x2={outer.x}
                y2={outer.y}
                stroke={isSelected ? '#C2A478' : '#30353B'}
                strokeWidth={isSelected ? 1.5 : 0.8}
              />
              <text
                x={labelPt.x}
                y={labelPt.y}
                textAnchor="middle"
                dominantBaseline="middle"
                fill={isSelected ? '#C2A478' : '#969DA5'}
                fontSize="10"
                fontFamily="var(--font-mono)"
              >
                {shortName}
              </text>
            </g>
          );
        })}

        {/* Pair polygons */}
        {PAIR_CONFIG.map((pair) => {
          const pts = dimensions
            .map((d, idx) => {
              const p = getPoint(idx, d.scores[pair.key]);
              return `${p.x},${p.y}`;
            })
            .join(' ');
          return (
            <g key={pair.key}>
              <polygon
                points={pts}
                fill={pair.color}
                fillOpacity={0.11}
                stroke={pair.color}
                strokeWidth={1.8}
              />
              {dimensions.map((d, idx) => {
                const p = getPoint(idx, d.scores[pair.key]);
                return (
                  <circle
                    key={`${pair.key}-${d.id}`}
                    cx={p.x}
                    cy={p.y}
                    r={3}
                    fill={pair.color}
                  />
                );
              })}
            </g>
          );
        })}
      </svg>

      {/* Legend */}
      <div className="flex flex-wrap justify-center gap-4 mt-2 pt-3 hairline-t w-full">
        {PAIR_CONFIG.map((p) => (
          <div key={p.key} className="flex items-center gap-2 text-xs text-[#969DA5]">
            <span className="w-3 h-[2px]" style={{ backgroundColor: p.color }} />
            <span className="font-mono-tabular text-[11px]">
              {lang === 'zh' ? p.labelZh : p.labelEn}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
