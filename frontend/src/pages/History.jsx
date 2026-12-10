import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { History as HistoryIcon, ExternalLink, ArrowRight, ShieldCheck, Activity } from 'lucide-react';
import { apiRequest } from '../api/client';
import StatusBadge from '../components/StatusBadge';

export default function History() {
  const [executions, setExecutions] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [tab, setTab] = useState('EXECUTIONS');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const [execRes, auditRes] = await Promise.all([
          apiRequest('/analysis/executions'),
          apiRequest('/audit?limit=100'),
        ]);
        setExecutions(execRes.executions);
        setAuditLogs(auditRes.logs);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Execution History & Audit Trail</h2>
          <p className="text-sm text-slate-400">
            Complete record of eligibility runs, officer approvals, and generated Google Sheets.
          </p>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => setTab('EXECUTIONS')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-all inline-flex items-center gap-2 ${
              tab === 'EXECUTIONS'
                ? 'bg-blue-600/20 text-blue-300 border-blue-500/40'
                : 'bg-slate-900/60 text-slate-400 border-slate-800'
            }`}
          >
            <HistoryIcon className="w-3.5 h-3.5" />
            Executions ({executions.length})
          </button>
          <button
            onClick={() => setTab('AUDIT')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-all inline-flex items-center gap-2 ${
              tab === 'AUDIT'
                ? 'bg-violet-600/20 text-violet-300 border-violet-500/40'
                : 'bg-slate-900/60 text-slate-400 border-slate-800'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            Audit Logs ({auditLogs.length})
          </button>
        </div>
      </div>

      {loading ? (
        <div className="glass-card p-12 text-center text-slate-400">Loading history...</div>
      ) : tab === 'EXECUTIONS' ? (
        <div className="glass-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900/60 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <th className="py-3.5 px-4">Company</th>
                  <th className="py-3.5 px-4">Date & Time</th>
                  <th className="py-3.5 px-4">Processed</th>
                  <th className="py-3.5 px-4">Eligible</th>
                  <th className="py-3.5 px-4">Ineligible</th>
                  <th className="py-3.5 px-4">Manual</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Generated Sheet</th>
                  <th className="py-3.5 px-4 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-sm">
                {executions.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 px-4 text-center">
                      <div className="flex flex-col items-center gap-3">
                        <HistoryIcon className="w-8 h-8 text-slate-500" />
                        <p className="text-sm text-slate-300 font-medium">
                          No execution history available yet.
                        </p>
                        <Link to="/analysis" className="btn-primary text-xs py-2">
                          Run Eligibility Analysis
                        </Link>
                      </div>
                    </td>
                  </tr>
                ) : (
                  executions.map((ex) => (
                    <tr key={ex.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-white">{ex.company?.name}</div>
                        <div className="text-xs text-slate-400">{ex.company?.jobRole}</div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-300 whitespace-nowrap">
                        {new Date(ex.createdAt).toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs">{ex.totalProcessed}</td>
                      <td className="py-3.5 px-4 font-mono text-xs text-emerald-400 font-semibold">
                        {ex.eligibleCount}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-rose-400 font-semibold">
                        {ex.ineligibleCount}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-amber-400 font-semibold">
                        {ex.manualVerificationCount}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-col gap-1 items-start">
                          <StatusBadge status={ex.status} />
                          {ex.officerApproved && (
                            <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400">
                              <ShieldCheck className="w-3 h-3" /> Approved
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        {ex.generatedSheetUrl ? (
                          <a
                            href={ex.generatedSheetUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-blue-400 hover:underline font-medium"
                          >
                            Open Sheet <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span className="text-slate-500">Not exported</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <Link
                          to={`/results?executionId=${ex.id}`}
                          className="inline-flex items-center gap-1 text-xs font-medium text-indigo-300 hover:text-indigo-200"
                        >
                          Inspect <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="glass-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900/60 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <th className="py-3.5 px-4">Timestamp</th>
                  <th className="py-3.5 px-4">Action</th>
                  <th className="py-3.5 px-4">Entity</th>
                  <th className="py-3.5 px-4">Officer</th>
                  <th className="py-3.5 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-xs">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-slate-400">
                      No audit activity recorded yet.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-800/30">
                      <td className="py-3 px-4 text-slate-400 whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 font-mono font-semibold text-indigo-300">
                        {log.action}
                      </td>
                      <td className="py-3 px-4 text-slate-200">
                        {log.entityType} {log.entityId ? `#${log.entityId}` : ''}
                      </td>
                      <td className="py-3 px-4 text-slate-300">
                        {log.officer?.name || 'System'}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-400 max-w-md truncate">
                        {log.details ? JSON.stringify(log.details) : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
