import React from 'react';

const STYLES = {
  ELIGIBLE: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  VALID: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  APPROVED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  SHEET_GENERATED: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
  EXTRACTED: 'bg-blue-500/15 text-blue-300 border-blue-500/30',

  INELIGIBLE: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  INVALID: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  FAILED: 'bg-rose-500/15 text-rose-300 border-rose-500/30',

  MANUAL_VERIFICATION: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  INCOMPLETE: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  AWAITING_APPROVAL: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  PENDING: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
  RUNNING: 'bg-blue-500/15 text-blue-300 border-blue-500/30 animate-pulse',
  MANUAL: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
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
