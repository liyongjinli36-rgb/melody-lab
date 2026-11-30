import React from 'react';
import { SongId } from '@/types/music';
import { useI18n } from '@/i18n/I18nContext';

interface Props {
  pitchClasses: string[];
  vectors: Record<SongId, number[]>;
}

const ROWS: { id: SongId; label: string; color: string }[] = [
  { id: 'jp', label: 'JP · 夕焼けの歌', color: '#6189A8' },
  { id: 'pc', label: 'PC · 千千闕歌', color: '#56927A' },
  { id: 'am', label: 'AM · 夕陽之歌', color: '#C8844B' },
];

export const ChromaHeatmap: React.FC<Props> = ({ pitchClasses, vectors }) => {
  const { lang } = useI18n();

  return (
    <div className="bg-[#191C20] hairline-border p-4">
      <div className="flex items-center justify-between mb-3">
        <span className="font-mono-tabular text-[11px] uppercase tracking-wider text-[#969DA5]">
          {lang === 'zh'
            ? '归一化 12 音级色度能量热力图 (C Major)'
            : 'Key-Normalized 12-Bin Chroma Heatmap (C Major)'}
        </span>
        <span className="font-mono-tabular text-[10px] text-[#676E77]">0.00 → 1.00</span>
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[540px]">
          <div className="grid grid-cols-[150px_repeat(12,minmax(0,1fr))] gap-1 mb-1.5">
            <div />
            {pitchClasses.map((pc) => (
              <div
                key={pc}
                className="text-center font-mono-tabular text-[11px] text-[#969DA5]"
              >
                {pc}
              </div>
            ))}
          </div>

          {ROWS.map((row) => (
            <div
              key={row.id}
              className="grid grid-cols-[150px_repeat(12,minmax(0,1fr))] gap-1 mb-1 items-center"
            >
              <div className="text-xs font-mono-tabular text-[#F0EFEB] pr-2 truncate">
                {row.label}
              </div>
              {vectors[row.id].map((val, idx) => (
                <div
                  key={idx}
                  title={`${row.label} · ${pitchClasses[idx]}: ${val.toFixed(2)}`}
                  className="h-7 flex items-center justify-center font-mono-tabular text-[10px] border border-[#30353B]/70"
                  style={{
                    backgroundColor: row.color,
                    opacity: Math.max(0.14, val),
                    color: val > 0.55 ? '#101214' : '#F0EFEB',
                  }}
                >
                  {val.toFixed(2).replace('0.', '.')}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
