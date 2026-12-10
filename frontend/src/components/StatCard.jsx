import React from 'react';

const ACCENT_MAP = {
  blue: 'bg-[#3A0F34]/10 border-[#3A0F34]/20 text-[#3A0F34]',
  violet: 'bg-[#EAAA00]/15 border-[#EAAA00]/30 text-[#9A6F00]',
  emerald: 'bg-[#23845B]/10 border-[#23845B]/20 text-[#23845B]',
  rose: 'bg-[#B42332]/10 border-[#B42332]/20 text-[#B42332]',
  amber: 'bg-[#B7791F]/10 border-[#B7791F]/20 text-[#B7791F]',
};

export default function StatCard({ title, value, subtitle, icon: Icon, accent = 'blue' }) {
  const accentCls = ACCENT_MAP[accent] || ACCENT_MAP.blue;

  return (
    <div className="glass-card p-5 hover:border-[#3A0F34]/30 transition-all duration-200 animate-fade-in">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#77727A]">{title}</p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-[#3A0F34]">{value}</p>
          {subtitle && <p className="mt-1 text-xs text-[#77727A]">{subtitle}</p>}
        </div>
        {Icon && (
          <div className={`p-3 rounded-xl border ${accentCls}`}>
            <Icon className="w-5 h-5" />
          </div>
        )}
      </div>
    </div>
  );
}
