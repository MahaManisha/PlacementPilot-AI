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
          <h2 className="font-serif text-2xl sm:text-3xl text-[#3A0F34]">
            Execution History & Audit Trail
          </h2>
          <p className="text-sm text-[#625965]">
            Complete record of eligibility runs, officer approvals, and generated Google Sheets.
          </p>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => setTab('EXECUTIONS')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-all inline-flex items-center gap-2 ${
              tab === 'EXECUTIONS'
                ? 'bg-[#3A0F34] text-white border-[#3A0F34]'
                : 'bg-white text-[#3A0F34] border-[#DDE3E8] hover:bg-[#F8F9FA]'
            }`}
          >
            <HistoryIcon className="w-3.5 h-3.5" />
            Executions ({executions.length})
          </button>
          <button
            onClick={() => setTab('AUDIT')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-all inline-flex items-center gap-2 ${
              tab === 'AUDIT'
                ? 'bg-[#3A0F34] text-white border-[#3A0F34]'
                : 'bg-white text-[#3A0F34] border-[#DDE3E8] hover:bg-[#F8F9FA]'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            Audit Logs ({auditLogs.length})
          </button>
        </div>
      </div>

      {loading ? (
        <div className="glass-card p-12 bg-white border-[#DDE3E8] text-center text-[#77727A]">Loading history...</div>
      ) : tab === 'EXECUTIONS' ? (
        <div className="glass-card bg-white border-[#DDE3E8] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#3A0F34] text-[11px] font-semibold uppercase tracking-wider text-white">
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
              <tbody className="divide-y divide-[#DDE3E8] text-sm bg-white">
                {executions.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 px-4 text-center">
                      <div className="flex flex-col items-center gap-3">
                        <HistoryIcon className="w-8 h-8 text-[#77727A]" />
                        <p className="text-sm text-[#3A0F34] font-medium">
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
                    <tr key={ex.id} className="hover:bg-[#EEF1F4]/70 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-[#3A0F34]">{ex.company?.name}</div>
                        <div className="text-xs text-[#625965]">{ex.company?.jobRole}</div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#625965] whitespace-nowrap">
                        {new Date(ex.createdAt).toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs font-semibold text-[#3A0F34]">{ex.totalProcessed}</td>
                      <td className="py-3.5 px-4 font-mono text-xs text-[#23845B] font-semibold">
                        {ex.eligibleCount}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-[#B42332] font-semibold">
                        {ex.ineligibleCount}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-[#B7791F] font-semibold">
                        {ex.manualVerificationCount}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-col gap-1 items-start">
                          <StatusBadge status={ex.status} />
                          {ex.officerApproved && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#23845B]">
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
                            className="inline-flex items-center gap-1 text-[#3A0F34] hover:text-[#EAAA00] hover:underline font-semibold transition-colors"
                          >
                            Open Sheet <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-[#EEF1F4] text-[#625965] text-[11px] font-medium">
                            Not exported
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <Link
                          to={`/results?executionId=${ex.id}`}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#3A0F34] hover:text-[#EAAA00] transition-colors"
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
        <div className="glass-card bg-white border-[#DDE3E8] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#3A0F34] text-[11px] font-semibold uppercase tracking-wider text-white">
                  <th className="py-3.5 px-4">Timestamp</th>
                  <th className="py-3.5 px-4">Action</th>
                  <th className="py-3.5 px-4">Entity</th>
                  <th className="py-3.5 px-4">Officer</th>
                  <th className="py-3.5 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DDE3E8] text-xs bg-white">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-[#77727A]">
                      No audit activity recorded yet.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-[#EEF1F4]/70 transition-colors">
                      <td className="py-3.5 px-4 text-[#625965] whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-semibold text-[#3A0F34]">
                        {log.action}
                      </td>
                      <td className="py-3.5 px-4 text-[#3A0F34]">
                        {log.entityType} {log.entityId ? `#${log.entityId}` : ''}
                      </td>
                      <td className="py-3.5 px-4 text-[#625965]">
                        {log.officer?.name || 'System'}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-[11px] text-[#625965] max-w-md truncate">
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
