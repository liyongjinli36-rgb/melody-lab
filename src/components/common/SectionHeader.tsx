import React from 'react';
import { ProvenanceStatus } from '@/types/music';
import { ProvenanceBadge } from './ProvenanceBadge';

interface Props {
  chapterNum: string;
  kicker: string;
  title: string;
  subtitle?: string;
  status?: ProvenanceStatus;
}

export const SectionHeader: React.FC<Props> = ({
  chapterNum,
  kicker,
  title,
  subtitle,
  status,
}) => {
  return (
    <header className="pb-6 mb-8 hairline-b grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
      <div className="lg:col-span-2 flex items-baseline gap-3">
        <span className="font-editorial text-5xl lg:text-6xl leading-none text-[#C2A478] tracking-tight">
          {chapterNum}
        </span>
        <span className="font-mono-tabular text-[11px] uppercase tracking-[0.14em] text-[#969DA5]">
          {kicker}
        </span>
      </div>
      <div className="lg:col-span-7">
        <h2 className="font-editorial presentation-scale-title text-3xl sm:text-4xl lg:text-5xl text-[#F0EFEB] leading-[1.06] tracking-tight">
          {title}
        </h2>
        {subtitle && (
          <p className="mt-2 text-sm text-[#969DA5] max-w-2xl leading-relaxed">
            {subtitle}
          </p>
        )}
      </div>
      <div className="lg:col-span-3 flex lg:justify-end items-center">
        {status && <ProvenanceBadge status={status} />}
      </div>
    </header>
  );
};
