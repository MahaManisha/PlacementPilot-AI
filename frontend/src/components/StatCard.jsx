import React from 'react';

const ACCENT_MAP = {
  blue: 'from-blue-500/20 to-blue-600/5 border-blue-500/25 text-blue-400',
  violet: 'from-violet-500/20 to-violet-600/5 border-violet-500/25 text-violet-400',
  emerald: 'from-emerald-500/20 to-emerald-600/5 border-emerald-500/25 text-emerald-400',
  rose: 'from-rose-500/20 to-rose-600/5 border-rose-500/25 text-rose-400',
  amber: 'from-amber-500/20 to-amber-600/5 border-amber-500/25 text-amber-400',
};

export default function StatCard({ title, value, subtitle, icon: Icon, accent = 'blue' }) {
  const accentCls = ACCENT_MAP[accent] || ACCENT_MAP.blue;

  return (
    <div className="glass-card p-5 hover:border-slate-700/90 transition-all duration-200 animate-fade-in">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">{title}</p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-white">{value}</p>
          {subtitle && <p className="mt-1 text-xs text-slate-400">{subtitle}</p>}
        </div>
        {Icon && (
          <div
            className={`p-3 rounded-xl bg-gradient-to-br border ${accentCls}`}
          >
            <Icon className="w-5 h-5" />
          </div>
        )}
      </div>
    </div>
  );
}
