import React from 'react';

const STYLES = {
  ELIGIBLE: 'bg-[#23845B]/10 text-[#23845B] border-[#23845B]/25',
  VALID: 'bg-[#23845B]/10 text-[#23845B] border-[#23845B]/25',
  APPROVED: 'bg-[#23845B]/10 text-[#23845B] border-[#23845B]/25',
  SHEET_GENERATED: 'bg-[#3A0F34]/10 text-[#3A0F34] border-[#3A0F34]/25',
  EXTRACTED: 'bg-[#3A0F34]/10 text-[#3A0F34] border-[#3A0F34]/25',

  INELIGIBLE: 'bg-[#B42332]/10 text-[#B42332] border-[#B42332]/25',
  INVALID: 'bg-[#B42332]/10 text-[#B42332] border-[#B42332]/25',
  FAILED: 'bg-[#B42332]/10 text-[#B42332] border-[#B42332]/25',

  MANUAL_VERIFICATION: 'bg-[#B7791F]/10 text-[#B7791F] border-[#B7791F]/25',
  INCOMPLETE: 'bg-[#B7791F]/10 text-[#B7791F] border-[#B7791F]/25',
  AWAITING_APPROVAL: 'bg-[#EAAA00]/15 text-[#8A6200] border-[#EAAA00]/35',
  PENDING: 'bg-[#EEF1F4] text-[#77727A] border-[#D1D5DB]',
  RUNNING: 'bg-[#3A0F34]/10 text-[#3A0F34] border-[#3A0F34]/25 animate-pulse',
  MANUAL: 'bg-[#3A0F34]/10 text-[#3A0F34] border-[#3A0F34]/25',
};

const LABELS = {
  MANUAL_VERIFICATION: 'Manual Verification',
  AWAITING_APPROVAL: 'Awaiting Approval',
  SHEET_GENERATED: 'Sheet Generated',
};

export default function StatusBadge({ status, label }) {
  const key = String(status || 'PENDING').toUpperCase();
  const cls = STYLES[key] || 'bg-slate-700/40 text-slate-300 border-slate-600/40';
  const text = label || LABELS[key] || key.replace(/_/g, ' ');

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${cls}`}
    >
      {text}
    </span>
  );
}
