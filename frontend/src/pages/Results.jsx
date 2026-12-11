import React, { useEffect, useState, useMemo } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ShieldCheck,
  FileSpreadsheet,
  ExternalLink,
  Search,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import StatusBadge from '../components/StatusBadge';

export default function Results() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [executions, setExecutions] = useState([]);
  const [selectedExecId, setSelectedExecId] = useState(searchParams.get('executionId') || '');
  const [execution, setExecution] = useState(null);
  const [results, setResults] = useState([]);
  const [activeTab, setActiveTab] = useState('ELIGIBLE');
  const [search, setSearch] = useState('');

  const [loading, setLoading] = useState(true);
  const [approving, setApproving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadExecutions = async () => {
    try {
      const data = await apiRequest('/analysis/executions');
      setExecutions(data.executions);
      const paramId = searchParams.get('executionId');
      const initial = paramId || (data.executions[0]?.id ? String(data.executions[0].id) : '');
      setSelectedExecId(initial);
      if (!initial) setLoading(false);
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  };

  const loadExecutionDetail = async (id) => {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest(`/analysis/executions/${id}`);
      setExecution(data.execution);
      setResults(data.results);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadExecutions();
  }, []);

  useEffect(() => {
    if (selectedExecId) {
      loadExecutionDetail(selectedExecId);
    }
  }, [selectedExecId]);

  const handleSelectExecution = (id) => {
    setSelectedExecId(id);
    setSearchParams({ executionId: id });
    setSuccess('');
    setError('');
  };

  const handleApproveResults = async () => {
    if (!execution) return;
    setApproving(true);
    setError('');
    setSuccess('');
    try {
      await apiRequest(`/analysis/executions/${execution.id}/approve`, { method: 'POST' });
      setSuccess('Placement officer approval recorded. You can now generate the Google Sheet.');
      await loadExecutionDetail(execution.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setApproving(false);
    }
  };

  const handleGenerateSheet = async (force = false) => {
    if (!execution) return;
    if (
      force &&
      !window.confirm(
        'A Google Sheet has already been generated for this execution. Create a new spreadsheet anyway?'
      )
    ) {
      return;
    }
    setExporting(true);
    setError('');
    setSuccess('');
    try {
      const res = await apiRequest(`/analysis/executions/${execution.id}/export-sheet`, {
        method: 'POST',
        body: { force },
      });
      setSuccess(
        res.alreadyExported
          ? 'Loaded existing exported Google Sheet for this execution.'
          : `Google Sheet generated successfully with ${res.counts.eligible} Eligible, ${res.counts.ineligible} Ineligible, and ${res.counts.manualVerification} Manual Verification records.`
      );
      await loadExecutionDetail(execution.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  };

  const filteredResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    return results.filter((r) => {
      if (r.status !== activeTab) return false;
      if (!q) return true;
      return (
        r.student.registerNumber.toLowerCase().includes(q) ||
        r.student.name.toLowerCase().includes(q) ||
        (r.student.department || '').toLowerCase().includes(q) ||
        r.explanation.toLowerCase().includes(q)
      );
    });
  }, [results, activeTab, search]);

  const counts = useMemo(() => {
    return {
      ELIGIBLE: results.filter((r) => r.status === 'ELIGIBLE').length,
      INELIGIBLE: results.filter((r) => r.status === 'INELIGIBLE').length,
      MANUAL_VERIFICATION: results.filter((r) => r.status === 'MANUAL_VERIFICATION').length,
    };
  }, [results]);

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Execution Selector */}
      <div className="glass-card p-5 bg-white border-[#DDE3E8] flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex-1">
          <label className="block text-xs font-semibold text-[#3A0F34] mb-1.5">
            Select Analysis Execution
          </label>
          {executions.length === 0 ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-sm text-[#77727A]">No execution history available yet.</p>
              <Link to="/analysis" className="btn-primary text-xs py-2 self-start">
                Go to AI Eligibility Analysis
              </Link>
            </div>
          ) : (
            <select
              value={selectedExecId}
              onChange={(e) => handleSelectExecution(e.target.value)}
              className="input-field max-w-xl"
            >
              {executions.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.company?.name} ({ex.company?.jobRole}) —{' '}
                  {new Date(ex.createdAt).toLocaleString()}
                </option>
              ))}
            </select>
          )}
        </div>

        {execution && <StatusBadge status={execution.status} />}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-[#FCE9EC] border border-[#F3B8C2] text-[#B4233D] text-sm font-medium flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#B4233D]" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="p-4 rounded-xl bg-[#E5F5EF] border border-[#A8DDC8] text-[#087A55] text-sm font-medium flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#087A55]" />
          <span>{success}</span>
        </div>
      )}

      {loading ? (
        <div className="glass-card p-12 text-center text-slate-400">Loading execution results...</div>
      ) : execution ? (
        <>
          {/* Human-in-the-Loop Approval & Google Sheet Export Gate */}
          <div className="glass-card p-5 sm:p-6 bg-white border-[#3A0F34]/25">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <ShieldCheck
                    className={`w-5 h-5 ${
                      execution.officerApproved ? 'text-[#23845B]' : 'text-[#EAAA00]'
                    }`}
                  />
                  <h3 className="font-serif text-lg text-[#3A0F34]">
                    {execution.officerApproved
                      ? 'Results Approved by Placement Officer'
                      : 'Officer Approval Required Before Sharing'}
                  </h3>
                </div>
                <p className="text-xs text-[#77727A]">
                  {execution.officerApproved
                    ? `Approved by ${execution.approvedBy?.name || 'Officer'} on ${new Date(
                        execution.approvedAt
                      ).toLocaleString()}. Ready to export a 3-tab Google Spreadsheet.`
                    : 'Verify the Eligible, Ineligible, and Manual Verification lists below. Student records cannot be exported to Google Sheets until approved.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {!execution.officerApproved && (
                  <button
                    onClick={handleApproveResults}
                    disabled={approving}
                    className="btn-primary text-xs"
                  >
                    {approving ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ShieldCheck className="w-4 h-4" />
                    )}
                    {approving ? 'Approving...' : 'Approve Results'}
                  </button>
                )}

                <button
                  onClick={() => handleGenerateSheet(Boolean(execution.generatedSheetUrl))}
                  disabled={!execution.officerApproved || exporting}
                  className="btn-secondary text-xs"
                >
                  {exporting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="w-4 h-4 text-[#23845B]" />
                  )}
                  {exporting
                    ? 'Generating Google Sheet...'
                    : execution.generatedSheetUrl
                      ? 'Regenerate Google Sheet'
                      : 'Generate Google Sheet'}
                </button>

                {execution.generatedSheetUrl && (
                  <a
                    href={execution.generatedSheetUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-primary text-xs"
                  >
                    Open Google Sheet <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>

            {exporting && (
              <div className="mt-4 p-3 rounded-xl bg-blue-500/10 border border-blue-500/30 text-blue-200 text-xs flex items-center gap-2.5">
                <Loader2 className="w-4 h-4 animate-spin text-blue-400 shrink-0" />
                <span>
                  Creating 3-tab Google Spreadsheet (Eligible Students, Ineligible Students, Manual Verification)...
                </span>
              </div>
            )}

            {execution.generatedSheetUrl && (
              <div className="mt-4 p-3.5 rounded-xl bg-[#F8F9FA] border border-[#DDE3E8] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[#77727A] font-medium shrink-0">Generated Sheet URL:</span>
                  <a
                    href={execution.generatedSheetUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono text-[#3A0F34] hover:text-[#EAAA00] hover:underline truncate"
                  >
                    {execution.generatedSheetUrl}
                  </a>
                </div>
                {execution.sheetGeneratedAt && (
                  <span className="text-[#77727A] shrink-0">
                    Exported on {new Date(execution.sheetGeneratedAt).toLocaleString()}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Category Tabs & Search */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setActiveTab('ELIGIBLE')}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold border transition-all ${
                  activeTab === 'ELIGIBLE'
                    ? 'bg-[#23845B]/15 text-[#23845B] border-[#23845B]/40'
                    : 'bg-white text-[#77727A] border-[#DDE3E8] hover:text-[#3A0F34]'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                Eligible ({counts.ELIGIBLE})
              </button>

              <button
                onClick={() => setActiveTab('INELIGIBLE')}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold border transition-all ${
                  activeTab === 'INELIGIBLE'
                    ? 'bg-[#B42332]/15 text-[#B42332] border-[#B42332]/40'
                    : 'bg-white text-[#77727A] border-[#DDE3E8] hover:text-[#3A0F34]'
                }`}
              >
                <XCircle className="w-4 h-4" />
                Ineligible ({counts.INELIGIBLE})
              </button>

              <button
                onClick={() => setActiveTab('MANUAL_VERIFICATION')}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold border transition-all ${
                  activeTab === 'MANUAL_VERIFICATION'
                    ? 'bg-[#B7791F]/15 text-[#B7791F] border-[#B7791F]/40'
                    : 'bg-white text-[#77727A] border-[#DDE3E8] hover:text-[#3A0F34]'
                }`}
              >
                <AlertTriangle className="w-4 h-4" />
                Manual Verification ({counts.MANUAL_VERIFICATION})
              </button>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-[#77727A] absolute left-3.5 top-3" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter students or reasons..."
                className="input-field pl-10 py-2 text-xs"
              />
            </div>
          </div>

          {/* Results Table */}
          <div className="glass-card bg-white border-[#DDE3E8] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#3A0F34] text-[11px] font-semibold uppercase tracking-wider text-white">
                    <th className="py-3.5 px-4">Register No</th>
                    <th className="py-3.5 px-4">Student</th>
                    <th className="py-3.5 px-4">Dept</th>
                    <th className="py-3.5 px-4">10th / 12th</th>
                    <th className="py-3.5 px-4">CGPA</th>
                    <th className="py-3.5 px-4">Active / Hist Arrears</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4">Decision Explanation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DDE3E8] text-sm bg-white">
                  {filteredResults.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-[#77727A]">
                        No students in this category.
                      </td>
                    </tr>
                  ) : (
                    filteredResults.map((r) => (
                      <tr key={r.id} className="hover:bg-[#EAAA00]/10 transition-colors">
                        <td className="py-3.5 px-4 font-mono text-xs text-[#3A0F34] font-semibold whitespace-nowrap">
                          {r.student.registerNumber}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-[#3A0F34]">{r.student.name}</div>
                          <div className="text-xs text-[#625965]">{r.student.email || '—'}</div>
                        </td>
                        <td className="py-3.5 px-4 text-xs font-medium text-[#3A0F34]">
                          {r.student.department || <span className="text-[#B7791F]">Missing</span>}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-[#3A0F34] whitespace-nowrap">
                          {r.student.tenthPercentage ?? '—'}% /{' '}
                          {r.student.twelfthPercentage ?? r.student.diplomaPercentage ?? '—'}%
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs font-semibold text-[#3A0F34]">
                          {r.student.cgpa ?? '—'}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-[#3A0F34] whitespace-nowrap">
                          <span>{r.student.activeArrears ?? '—'} active</span>
                          <span className="block text-[11px] text-[#625965]">
                            {r.student.backlogHistory ?? '—'} hist
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <StatusBadge status={r.status} />
                        </td>
                        <td className="py-3.5 px-4 text-[13px] text-[#514752] leading-relaxed min-w-[260px] max-w-lg">
                          {r.explanation}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
