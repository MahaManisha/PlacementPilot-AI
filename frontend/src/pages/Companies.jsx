import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Building2,
  FileText,
  Upload,
  Sparkles,
  ArrowRight,
  Trash2,
  CheckCircle2,
  Clock,
  AlertCircle,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import StatusBadge from '../components/StatusBadge';

const WORKFLOW_STAGES = [
  { key: 'SUBMITTING', label: 'Submitting company details' },
  { key: 'EXTRACTING_CRITERIA', label: 'Extracting criteria with Gemini' },
  { key: 'VALIDATING_CRITERIA', label: 'Validating criteria' },
  { key: 'EVALUATING_STUDENTS', label: 'Evaluating students' },
  { key: 'GENERATING_SHEET', label: 'Generating Google Spreadsheet' },
  { key: 'VERIFYING_TABS', label: 'Verifying spreadsheet tabs' },
  { key: 'COMPLETED', label: 'Completed' },
];

export default function Companies() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const workflowRunId = searchParams.get('workflowRunId');

  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Form
  const [name, setName] = useState('');
  const [jobRole, setJobRole] = useState('');
  const [rawRequirementsText, setRawRequirementsText] = useState('');
  const [pdfFile, setPdfFile] = useState(null);
  const [workflowMode, setWorkflowMode] = useState('AUTOMATIC_MODE');
  const [submitting, setSubmitting] = useState(false);

  // Live workflow state
  const [workflowRun, setWorkflowRun] = useState(null);
  const [retrying, setRetrying] = useState(false);
  const [rerunningCompanyId, setRerunningCompanyId] = useState(null);

  const loadCompanies = async () => {
    setLoading(true);
    try {
      const data = await apiRequest('/companies');
      setCompanies(data.companies);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCompanies();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('name', name);
      formData.append('jobRole', jobRole);
      if (rawRequirementsText.trim()) {
        formData.append('rawRequirementsText', rawRequirementsText.trim());
      }
      if (pdfFile) {
        formData.append('pdf', pdfFile);
      }
      formData.append('workflowMode', workflowMode);

      const res = await apiRequest('/companies/auto-process', {
        method: 'POST',
        body: formData,
        isFormData: true,
      });

      setName('');
      setJobRole('');
      setRawRequirementsText('');
      setPdfFile(null);
      setWorkflowRun(res.workflowRun);
      setSearchParams({ workflowRunId: res.workflowRun.id });
      loadCompanies();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (!workflowRunId) {
      setWorkflowRun(null);
      return undefined;
    }

    let cancelled = false;
    let timerId = null;

    const pollWorkflow = async () => {
      try {
        const res = await apiRequest(`/analysis/workflow/${workflowRunId}`);
        if (cancelled) return;
        const run = res.workflowRun;
        setWorkflowRun(run);

        if (run.currentStage === 'COMPLETED') {
          if (run.mode === 'AUTOMATIC_MODE' && run.executionId) {
            if (run.spreadsheetUrl) {
              window.open(run.spreadsheetUrl, '_blank', 'noopener,noreferrer');
            }
            navigate(`/results?executionId=${run.executionId}`);
          }
          return;
        }

        if (run.currentStage === 'FAILED' || run.currentStage === 'NEEDS_CLARIFICATION') {
          return;
        }

        timerId = setTimeout(pollWorkflow, 750);
      } catch (err) {
        if (!cancelled) {
          setError(err.message);
        }
      }
    };

    pollWorkflow();

    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
    };
  }, [workflowRunId, navigate]);

  const handleRetryWorkflow = async () => {
    if (!workflowRunId) return;
    setRetrying(true);
    setError('');
    try {
      await apiRequest(`/analysis/workflow/${workflowRunId}/retry`, {
        method: 'POST',
      });
      const res = await apiRequest(`/analysis/workflow/${workflowRunId}`);
      setWorkflowRun(res.workflowRun);
      setSearchParams({ workflowRunId });
    } catch (err) {
      setError(err.message);
    } finally {
      setRetrying(false);
    }
  };

  const handleAutoRerun = async (companyId) => {
    if (rerunningCompanyId) return;
    setRerunningCompanyId(companyId);
    setError('');
    try {
      const res = await apiRequest(`/companies/${companyId}/auto-rerun`, {
        method: 'POST',
      });
      setWorkflowRun(res.workflowRun);
      setSearchParams({ workflowRunId: res.workflowRun.id });
    } catch (err) {
      setError(err.message);
    } finally {
      setRerunningCompanyId(null);
    }
  };

  const handleDelete = async (id, companyName) => {
    if (!window.confirm(`Delete recruitment drive for "${companyName}"?`)) return;
    try {
      await apiRequest(`/companies/${id}`, { method: 'DELETE' });
      loadCompanies();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-fade-in">
      {/* Add New Company Drive Form */}
      <div className="lg:col-span-5">
        <div className="glass-card p-6 bg-white border-[#DDE3E8] sticky top-24">
          <div className="flex items-center gap-3 mb-5">
            <div className="p-2.5 rounded-xl bg-[#3A0F34]/10 text-[#3A0F34] border border-[#3A0F34]/20">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-serif text-xl text-[#3A0F34]">Add New Company Drive</h2>
              <p className="text-xs text-[#77727A]">Paste requirements or upload a PDF</p>
            </div>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-[#B42332]/10 border border-[#B42332]/25 text-[#B42332] text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#3A0F34] mb-1.5">Company Name *</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., ABC Technologies"
                className="input-field"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#3A0F34] mb-1.5">Job Role *</label>
              <input
                required
                value={jobRole}
                onChange={(e) => setJobRole(e.target.value)}
                placeholder="e.g., Software Development Engineer"
                className="input-field"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#3A0F34] mb-1.5">
                Recruitment Requirements (Text)
              </label>
              <textarea
                rows={6}
                value={rawRequirementsText}
                onChange={(e) => setRawRequirementsText(e.target.value)}
                placeholder="Paste job description & eligibility rules (10th %, 12th %, CGPA, departments, arrears)..."
                className="input-field resize-y font-sans text-xs leading-relaxed"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#3A0F34] mb-1.5">
                Upload Requirement PDF (Optional, Text-based PDF)
              </label>
              <label className="flex flex-col items-center justify-center p-4 rounded-xl border border-dashed border-[#DDE3E8] bg-[#F8F9FA] hover:bg-[#EEF1F4] hover:border-[#3A0F34]/40 cursor-pointer transition-colors">
                <Upload className="w-5 h-5 text-[#EAAA00] mb-1.5" />
                <span className="text-xs text-[#3A0F34] font-medium">
                  {pdfFile ? pdfFile.name : 'Click to attach PDF document (max 10 MB)'}
                </span>
                {pdfFile && (
                  <span className="text-[11px] text-[#23845B] font-medium mt-1">
                    {(pdfFile.size / 1024).toFixed(1)} KB selected
                  </span>
                )}
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>

            <div className="rounded-xl border border-[#DDE3E8] bg-[#F8F9FA] p-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-1.5">
                <span className="text-xs font-semibold text-[#3A0F34] flex items-center gap-1.5 shrink-0">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#EAAA00]" />
                  Workflow Mode
                </span>
                <select
                  value={workflowMode}
                  onChange={(e) => setWorkflowMode(e.target.value)}
                  style={{ colorScheme: 'light' }}
                  className="w-full sm:w-auto min-w-[220px] bg-[#F8F9FA] hover:bg-[#EEF1F4] text-[#3A0F34] border border-[#D1D5DB] focus:border-[#3A0F34] focus:outline-none rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <option value="AUTOMATIC_MODE" className="bg-white text-[#29212A]">
                    Automatic Mode (Recommended)
                  </option>
                  <option value="MANUAL_APPROVAL_MODE" className="bg-white text-[#29212A]">
                    Manual Approval Mode
                  </option>
                </select>
              </div>
              <p className="text-[11px] text-slate-400">
                {workflowMode === 'AUTOMATIC_MODE'
                  ? 'Automatically extracts criteria, evaluates all students, generates the 3-tab Google Sheet, and opens results.'
                  : 'Extracts criteria and pauses for manual officer review before evaluation and export.'}
              </p>
            </div>

            <button type="submit" disabled={submitting} className="btn-primary w-full py-3">
              <Sparkles className="w-4 h-4" />
              {submitting
                ? 'Starting Workflow...'
                : workflowMode === 'AUTOMATIC_MODE'
                  ? 'Submit & Start Automatic Analysis'
                  : 'Submit & Start Manual Review'}
            </button>
          </form>

          {workflowRun && (
            <div className="mt-5 rounded-xl border border-brand-500/30 bg-surface-900/70 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Autonomous Processing</h3>
                <span className="text-xs px-2 py-0.5 rounded bg-brand-500/20 text-brand-300">
                  {workflowRun.currentStage}
                </span>
              </div>

              <div className="space-y-2">
                {WORKFLOW_STAGES.map((stage) => {
                  const completed = (workflowRun.completedStages || []).includes(stage.key);
                  const isCurrent = workflowRun.currentStage === stage.key;
                  const isFailed = workflowRun.currentStage === 'FAILED' && workflowRun.failedStage === stage.key;
                  return (
                    <div key={stage.key} className="flex items-center gap-2 text-xs">
                      {completed ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      ) : isFailed ? (
                        <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                      ) : isCurrent ? (
                        <Loader2 className="w-4 h-4 text-brand-400 animate-spin shrink-0" />
                      ) : (
                        <div className="w-4 h-4 rounded-full border border-surface-600 shrink-0" />
                      )}
                      <span
                        className={
                          completed
                            ? 'text-emerald-300'
                            : isFailed
                              ? 'text-rose-300 font-medium'
                              : isCurrent
                                ? 'text-white font-medium'
                                : 'text-slate-500'
                        }
                      >
                        {stage.label}
                      </span>
                    </div>
                  );
                })}
              </div>

              {workflowRun.currentStage === 'FAILED' && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 space-y-2">
                  <p className="text-xs text-rose-200">
                    Failed at <span className="font-semibold">{workflowRun.failedStage}</span>:{' '}
                    {workflowRun.errorMessage || 'Unexpected error'}
                  </p>
                  <button
                    type="button"
                    onClick={handleRetryWorkflow}
                    disabled={retrying}
                    className="btn-secondary text-xs py-1.5 px-3 inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${retrying ? 'animate-spin' : ''}`} />
                    {retrying ? 'Retrying...' : 'Retry Failed Stage'}
                  </button>
                </div>
              )}

              {workflowRun.currentStage === 'NEEDS_CLARIFICATION' && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 space-y-2">
                  <p className="text-xs text-amber-200">
                    {workflowRun.errorMessage || 'Extracted criteria need manual clarification.'}
                  </p>
                  <Link
                    to={`/analysis?companyId=${workflowRun.companyId}`}
                    className="btn-secondary text-xs py-1.5 px-3 inline-flex items-center gap-1.5"
                  >
                    Review & Clarify Criteria
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              )}

              {workflowRun.currentStage === 'COMPLETED' && workflowRun.mode === 'MANUAL_APPROVAL_MODE' && (
                <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 space-y-2">
                  <p className="text-xs text-emerald-200">
                    Criteria extracted and ready for manual officer review.
                  </p>
                  <Link
                    to={`/analysis?companyId=${workflowRun.companyId}`}
                    className="btn-primary text-xs py-1.5 px-3 inline-flex items-center gap-1.5"
                  >
                    Proceed to Manual Review
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Previously Added / Processed Companies */}
      <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-serif text-2xl text-[#3A0F34]">Recruitment Drives</h2>
              <p className="text-sm text-[#77727A]">{companies.length} company drives registered</p>
            </div>
          </div>

        {loading ? (
          <div className="glass-card p-10 text-center text-slate-400">Loading companies...</div>
        ) : companies.length === 0 ? (
          <div className="glass-card p-10 text-center space-y-2">
            <Building2 className="w-8 h-8 text-slate-500 mx-auto" />
            <p className="text-sm text-slate-300 font-medium">
              No companies added yet. Add your first company to begin placement analysis.
            </p>
            <p className="text-xs text-slate-500">
              Use the form on the left to paste recruitment requirements or upload a PDF.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {companies.map((c) => (
              <div
                key={c.id}
                className="glass-card p-5 hover:border-[#3A0F34]/35 transition-all"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h3 className="text-base font-bold text-[#3A0F34]">{c.name}</h3>
                      {c.criteria?.isApproved ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#23845B]/10 text-[#23845B] border border-[#23845B]/25">
                          <CheckCircle2 className="w-3 h-3" /> Criteria Approved
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#B7791F]/10 text-[#B7791F] border border-[#B7791F]/25">
                          <Clock className="w-3 h-3" /> Criteria Pending Review
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-medium text-[#77727A] mt-0.5">{c.jobRole}</p>
                    {c.pdfFileName && (
                      <p className="text-xs text-slate-400 mt-1 flex items-center gap-1">
                        <FileText className="w-3.5 h-3.5 text-blue-400" />
                        PDF: {c.pdfFileName}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    <button
                      onClick={() => handleAutoRerun(c.id)}
                      disabled={
                        rerunningCompanyId === c.id ||
                        (workflowRun?.companyId === c.id &&
                          !['COMPLETED', 'FAILED', 'NEEDS_CLARIFICATION'].includes(workflowRun.currentStage))
                      }
                      className="btn-primary py-2 px-3 text-xs"
                    >
                      {rerunningCompanyId === c.id ||
                      (workflowRun?.companyId === c.id &&
                        !['COMPLETED', 'FAILED', 'NEEDS_CLARIFICATION'].includes(workflowRun.currentStage)) ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Running...
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" /> Run Automatic Analysis
                        </>
                      )}
                    </button>
                    <button
                      onClick={() => navigate(`/analysis?companyId=${c.id}`)}
                      className="btn-secondary py-2 px-3 text-xs"
                    >
                      Edit Criteria
                    </button>
                    <button
                      onClick={() => navigate('/history')}
                      className="btn-secondary py-2 px-3 text-xs"
                    >
                      View History
                    </button>
                    <button
                      onClick={() => handleDelete(c.id, c.name)}
                      className="p-2 rounded-xl text-[#77727A] hover:text-[#B42332] hover:bg-[#B42332]/10 border border-[#DDE3E8] transition-colors"
                      title="Delete drive"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {c.criteria && (
                  <div className="mt-4 pt-3 border-t border-[#DDE3E8] flex flex-wrap gap-2 text-xs">
                    {c.criteria.minimumCgpa !== null && (
                      <span className="px-2.5 py-1 rounded-lg bg-[#EEF1F4] border border-[#DDE3E8] text-[#3A0F34]">
                        CGPA ≥ <strong>{c.criteria.minimumCgpa}</strong>
                      </span>
                    )}
                    {c.criteria.minimumTenthPercentage !== null && (
                      <span className="px-2.5 py-1 rounded-lg bg-[#EEF1F4] border border-[#DDE3E8] text-[#3A0F34]">
                        10th ≥ <strong>{c.criteria.minimumTenthPercentage}%</strong>
                      </span>
                    )}
                    {c.criteria.minimumTwelfthPercentage !== null && (
                      <span className="px-2.5 py-1 rounded-lg bg-[#EEF1F4] border border-[#DDE3E8] text-[#3A0F34]">
                        12th ≥ <strong>{c.criteria.minimumTwelfthPercentage}%</strong>
                      </span>
                    )}
                    {c.criteria.eligibleDepartments?.length > 0 && (
                      <span className="px-2.5 py-1 rounded-lg bg-[#EEF1F4] border border-[#DDE3E8] text-[#3A0F34]">
                        Depts:{' '}
                        <strong>
                          {c.criteria.eligibleDepartments.join(', ')}
                        </strong>
                      </span>
                    )}
                    {c.criteria.allowActiveArrears !== null && (
                      <span className="px-2.5 py-1 rounded-lg bg-[#EEF1F4] border border-[#DDE3E8] text-[#3A0F34]">
                        Active Arrears:{' '}
                        <strong>
                          {c.criteria.allowActiveArrears ? 'Allowed' : 'Not Allowed'}
                        </strong>
                      </span>
                    )}
                  </div>
                )}

                {c.latestExecution && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs bg-[#F8F9FA] px-3.5 py-2.5 rounded-xl border border-[#DDE3E8]">
                    <span className="text-[#77727A]">
                      Latest Run: <strong className="text-[#23845B]">{c.latestExecution.eligibleCount} Eligible</strong> ·{' '}
                      <strong className="text-[#B42332]">{c.latestExecution.ineligibleCount} Ineligible</strong> ·{' '}
                      <strong className="text-[#B7791F]">{c.latestExecution.manualVerificationCount} Verify</strong>
                      {c.latestExecution.completedAt && (
                        <span className="ml-2 text-[#77727A]">
                          ({new Date(c.latestExecution.completedAt).toLocaleString()})
                        </span>
                      )}
                    </span>
                    <button
                      onClick={() => navigate(`/results?executionId=${c.latestExecution.id}`)}
                      className="text-[#3A0F34] hover:text-[#EAAA00] font-semibold transition-colors"
                    >
                      View Latest Results →
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
