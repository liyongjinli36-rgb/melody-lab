import React from 'react';
import { ProvenanceStatus } from '@/types/music';
import { useI18n } from '@/i18n/I18nContext';

interface Props {
  status: ProvenanceStatus;
  className?: string;
}

const STYLE_MAP: Record<ProvenanceStatus, string> = {
  verified: 'border-[#56927A]/60 text-[#8FC5AF] bg-[#56927A]/10',
  verified_local: 'border-[#56927A]/60 text-[#8FC5AF] bg-[#56927A]/10',
  demo: 'border-[#C2A478]/50 text-[#C2A478] bg-[#C2A478]/10',
  synthesized_reference: 'border-[#6189A8]/60 text-[#91B5D1] bg-[#6189A8]/10',
  pending: 'border-[#454C55] text-[#969DA5] bg-[#191C20]',
  empty_waiting_collection: 'border-[#454C55] text-[#969DA5] bg-[#191C20]',
};

export const ProvenanceBadge: React.FC<Props> = ({ status, className = '' }) => {
  const { t } = useI18n();
  const label = t.provenance[status] ?? status.toUpperCase();

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 border font-mono-tabular text-[10px] tracking-[0.08em] uppercase rounded-[2px] ${STYLE_MAP[status]} ${className}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current opacity-85" />
      {label}
    </span>
  );
};
