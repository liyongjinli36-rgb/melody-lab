import React from 'react';
import { SimilarityDimension } from '@/types/music';
import { useI18n } from '@/i18n/I18nContext';

interface Props {
  dimensions: SimilarityDimension[];
  selectedDimId: string;
  onSelectDim: (id: string) => void;
}

export const SimilarityMatrix: React.FC<Props> = ({
  dimensions,
  selectedDimId,
  onSelectDim,
}) => {
  const { lang } = useI18n();

  const cellBg = (val: number) => {
    if (val >= 0.85) return 'rgba(86, 146, 122, 0.34)';
    if (val >= 0.6) return 'rgba(194, 164, 120, 0.24)';
    if (val >= 0.4) return 'rgba(97, 137, 168, 0.20)';
    return 'rgba(200, 132, 75, 0.16)';
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="hairline-b text-[11px] font-mono-tabular uppercase tracking-wider text-[#969DA5]">
            <th className="py-2.5 pr-4">{lang === 'zh' ? '分析维度' : 'Dimension'}</th>
            <th className="py-2.5 px-3 text-center text-[#56927A]">JP ↔ PC</th>
            <th className="py-2.5 px-3 text-center text-[#C8844B]">JP ↔ AM</th>
            <th className="py-2.5 px-3 text-center text-[#6189A8]">PC ↔ AM</th>
          </tr>
        </thead>
        <tbody>
          {dimensions.map((d) => {
            const active = d.id === selectedDimId;
            return (
              <tr
                key={d.id}
                onClick={() => onSelectDim(d.id)}
                className={`hairline-b cursor-pointer transition-colors ${
                  active ? 'bg-[#20242A]' : 'hover:bg-[#191C20]'
                }`}
              >
                <td className="py-2.5 pr-4">
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-1.5 h-3 ${active ? 'bg-[#C2A478]' : 'bg-transparent'}`}
                    />
                    <span className={`text-xs ${active ? 'text-[#F0EFEB] font-medium' : 'text-[#969DA5]'}`}>
                      {lang === 'zh' ? d.nameZh : d.nameEn}
                    </span>
                  </div>
                </td>
                {(['jp-pc', 'jp-am', 'pc-am'] as const).map((pairKey) => {
                  const val = d.scores[pairKey];
                  return (
                    <td
                      key={pairKey}
                      className="py-2 px-3 text-center font-mono-tabular text-xs border-l border-[#30353B]"
                      style={{ backgroundColor: cellBg(val) }}
                    >
                      {(val * 100).toFixed(0)}%
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
