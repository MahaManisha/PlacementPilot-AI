import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import {
  Sparkles,
  CheckCircle2,
  Play,
  ShieldCheck,
  AlertCircle,
  Loader2,
  ArrowRight,
  FileCode2,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import StatusBadge from '../components/StatusBadge';

const MODEL_OPTIONS = [
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-flash-lite-latest',
  'gemini-flash-latest',
];

export default function Analysis() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const [companies, setCompanies] = useState([]);
  const [selectedId, setSelectedId] = useState(searchParams.get('companyId') || '');
  const [company, setCompany] = useState(null);
  const [aiConfig, setAiConfig] = useState({ geminiConfigured: false, defaultModel: 'gemini-3.5-flash-lite' });
  const [selectedModel, setSelectedModel] = useState('gemini-3.5-flash-lite');

  // Editable criteria form
  const [form, setForm] = useState({
    minimumTenthPercentage: '',
    minimumTwelfthPercentage: '',
    minimumDiplomaPercentage: '',
    minimumCgpa: '',
    eligibleDepartments: '',
    allowActiveArrears: 'UNSPECIFIED',
    maxBacklogHistory: '',
    requiredSkills: '',
  });

  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [hasUnsavedEdits, setHasUnsavedEdits] = useState(false);
  const [progressStage, setProgressStage] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [latestExecution, setLatestExecution] = useState(null);

  const hydrateCriteriaForm = (criteria) => {
    if (!criteria) {
      setForm({
        minimumTenthPercentage: '',
        minimumTwelfthPercentage: '',
        minimumDiplomaPercentage: '',
        minimumCgpa: '',
        eligibleDepartments: '',
        allowActiveArrears: 'UNSPECIFIED',
        maxBacklogHistory: '',
        requiredSkills: '',
      });
      return;
    }

    setForm({
      minimumTenthPercentage: criteria.minimumTenthPercentage ?? '',
      minimumTwelfthPercentage: criteria.minimumTwelfthPercentage ?? '',
      minimumDiplomaPercentage: criteria.minimumDiplomaPercentage ?? '',
      minimumCgpa: criteria.minimumCgpa ?? '',
      eligibleDepartments: Array.isArray(criteria.eligibleDepartments)
        ? criteria.eligibleDepartments.join(', ')
        : '',
      allowActiveArrears:
        criteria.allowActiveArrears === true
          ? 'TRUE'
          : criteria.allowActiveArrears === false
            ? 'FALSE'
            : 'UNSPECIFIED',
      maxBacklogHistory: criteria.maxBacklogHistory ?? '',
      requiredSkills: Array.isArray(criteria.requiredSkills)
        ? criteria.requiredSkills.join(', ')
        : '',
    });
    setHasUnsavedEdits(false);
  };

  useEffect(() => {
    (async () => {
      try {
        const [compRes, aiRes] = await Promise.all([
          apiRequest('/companies'),
          apiRequest('/companies/ai-config'),
        ]);
        setCompanies(compRes.companies);
        setAiConfig(aiRes);
        setSelectedModel(aiRes.defaultModel || 'gemini-3.5-flash-lite');

        const paramId = searchParams.get('companyId');
        const initialId = paramId || (compRes.companies[0]?.id ? String(compRes.companies[0].id) : '');
        setSelectedId(initialId);
      } catch (err) {
        setError(err.message);
      }
    })();
  }, [searchParams]);

  useEffect(() => {
    if (!selectedId) {
      setCompany(null);
      return;
    }
    (async () => {
      setError('');
      setSuccess('');
      setLatestExecution(null);
      try {
        const data = await apiRequest(`/companies/${selectedId}`);
        setCompany(data.company);
        hydrateCriteriaForm(data.company.criteria);
      } catch (err) {
        setError(err.message);
      }
    })();
  }, [selectedId]);

  const handleSelectCompany = (id) => {
    setSelectedId(id);
    setSearchParams({ companyId: id });
  };

  const handleExtractGemini = async () => {
    if (!company) return;
    setExtracting(true);
    setError('');
    setSuccess('');
    setProgressStage('Sending untrusted recruitment document to Gemini AI with strict schema guard...');
    try {
      const res = await apiRequest(`/companies/${company.id}/extract`, {
        method: 'POST',
        body: { model: selectedModel },
      });
      hydrateCriteriaForm(res.criteria);
      setCompany((prev) => ({ ...prev, criteria: res.criteria }));
      setHasUnsavedEdits(false);
      setSuccess(
        `Criteria extracted using ${res.criteria.extractionModel}. Review the fields below and click "Approve Criteria" before running analysis.`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setExtracting(false);
      setProgressStage('');
    }
  };

  const toNullableFloat = (v) => (v === '' || v === null || v === undefined ? null : Number(v));

  const handleSaveCriteria = async (approve = false) => {
    if (!company) return;
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const depts = form.eligibleDepartments
        .split(',')
        .map((d) => d.trim().toUpperCase())
        .filter(Boolean);
      const skills = form.requiredSkills
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const payload = {
        minimumTenthPercentage: toNullableFloat(form.minimumTenthPercentage),
        minimumTwelfthPercentage: toNullableFloat(form.minimumTwelfthPercentage),
        minimumDiplomaPercentage: toNullableFloat(form.minimumDiplomaPercentage),
        minimumCgpa: toNullableFloat(form.minimumCgpa),
        eligibleDepartments: depts.length > 0 ? depts : null,
        allowActiveArrears:
          form.allowActiveArrears === 'TRUE'
            ? true
            : form.allowActiveArrears === 'FALSE'
              ? false
              : null,
        maxBacklogHistory:
          form.maxBacklogHistory === '' ? null : Math.trunc(Number(form.maxBacklogHistory)),
        requiredSkills: skills.length > 0 ? skills : null,
        isApproved: approve,
      };

      const res = await apiRequest(`/companies/${company.id}/criteria`, {
        method: 'PUT',
        body: payload,
      });
      setCompany((prev) => ({ ...prev, criteria: res.criteria }));
      setHasUnsavedEdits(false);
      setSuccess(
        approve
          ? 'Eligibility criteria approved! You can now run the deterministic eligibility engine.'
          : 'Criteria saved as draft. Click "Approve Criteria" when ready.'
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleRunAnalysis = async () => {
    if (!company) return;
    setRunning(true);
    setError('');
    setSuccess('');
    setProgressStage('Evaluating all student records against approved criteria using deterministic engine...');
    try {
      const res = await apiRequest(`/analysis/run/${company.id}`, {
        method: 'POST',
      });
      setLatestExecution(res.execution);
      setSuccess('Analysis completed! Review categorized results and approve before exporting.');
    } catch (err) {
      setError(err.message);
    } finally {
      setRunning(false);
      setProgressStage('');
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Company Selector Header */}
      {companies.length === 0 ? (
        <div className="glass-card p-10 bg-white border-[#DDE3E8] text-center space-y-3">
          <Sparkles className="w-8 h-8 text-[#EAAA00] mx-auto" />
          <p className="text-sm text-[#3A0F34] font-medium">
            No companies added yet. Add your first company to begin placement analysis.
          </p>
          <Link to="/companies" className="btn-primary text-xs py-2">
            Go to Company Management <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      ) : (
      <div className="glass-card p-5 bg-white border-[#DDE3E8] flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex-1">
          <label className="block text-xs font-semibold text-[#3A0F34] mb-1.5">
            Select Company Drive for AI Extraction & Eligibility Analysis
          </label>
          <select
            value={selectedId}
            onChange={(e) => handleSelectCompany(e.target.value)}
            className="input-field max-w-md"
          >
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} — {c.jobRole}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-[#77727A] mb-1">Gemini Model</label>
            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="input-field py-2 text-xs font-mono"
            >
              {MODEL_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div className="pt-4">
            <button
              onClick={handleExtractGemini}
              disabled={!company || extracting}
              className="btn-primary text-xs"
            >
              {extracting ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#EAAA00]" />
              ) : (
                <Sparkles className="w-4 h-4 text-[#EAAA00]" />
              )}
              {extracting ? 'Extracting...' : 'Extract with Gemini AI'}
            </button>
          </div>
        </div>
      </div>
      )}

      {!aiConfig.geminiConfigured && (
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>
            <code>GEMINI_API_KEY</code> is not set in <code>backend/.env</code>. You can still review/edit and approve criteria manually below, or add a Gemini key to run live AI extraction.
          </span>
        </div>
      )}

      {progressStage && (
        <div className="p-4 rounded-xl bg-[#EEF1F4] border border-[#3A0F34]/25 text-[#3A0F34] text-sm font-medium flex items-center gap-3">
          <Loader2 className="w-5 h-5 animate-spin text-[#3A0F34]" />
          <span>{progressStage}</span>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-[#FCE9EC] border border-[#F3B8C2] text-[#B4233D] text-sm font-medium flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="p-4 rounded-xl bg-[#E5F5EF] border border-[#A8DDC8] text-[#087A55] text-sm font-medium flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{success}</span>
        </div>
      )}

      {company && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Raw Document + AI JSON */}
          <div className="lg:col-span-5 space-y-5">
            <div className="glass-card p-5 bg-white border-[#DDE3E8]">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-[#3A0F34]">Submitted Recruitment Document</h3>
              </div>
              <pre className="p-4 rounded-xl bg-[#F8F9FA] border border-[#DDE3E8] text-xs text-[#29212A] whitespace-pre-wrap font-sans max-h-72 overflow-y-auto leading-relaxed">
                {company.rawRequirementsText}
              </pre>
            </div>

            {company.criteria?.rawAiOutput && (
              <div className="glass-card p-5 bg-white border-[#DDE3E8]">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold text-[#3A0F34] flex items-center gap-2">
                    <FileCode2 className="w-4 h-4 text-[#EAAA00]" />
                    Validated Gemini JSON Output
                  </h3>
                  <span className="text-[11px] font-mono text-[#77727A]">
                    {company.criteria.extractionModel}
                  </span>
                </div>
                <pre className="p-4 rounded-xl bg-[#EEF1F4] border border-[#DDE3E8] text-xs text-[#3A0F34] font-mono overflow-x-auto">
                  {JSON.stringify(company.criteria.rawAiOutput, null, 2)}
                </pre>
              </div>
            )}
          </div>

          {/* Right: Editable Criteria Review + Approval + Run */}
          <div className="lg:col-span-7 glass-card p-6 bg-white border-[#DDE3E8] space-y-5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h3 className="font-serif text-xl text-[#3A0F34]">Extracted Eligibility Criteria</h3>
                <p className="text-xs text-[#77727A]">
                  Unspecified criteria remain null and are not enforced. Approve before executing.
                </p>
              </div>
              {company.criteria?.isApproved && !hasUnsavedEdits ? (
                <StatusBadge status="APPROVED" label="Criteria Approved" />
              ) : (
                <StatusBadge status="AWAITING_APPROVAL" label="Review Required" />
              )}
            </div>

            {(() => {
              const missingList = [
                form.minimumTenthPercentage === '' && '10th %',
                form.minimumTwelfthPercentage === '' && '12th %',
                form.minimumDiplomaPercentage === '' && 'Diploma %',
                form.minimumCgpa === '' && 'CGPA',
                !form.eligibleDepartments.trim() && 'Departments',
                form.allowActiveArrears === 'UNSPECIFIED' && 'Active Arrears',
                form.maxBacklogHistory === '' && 'Backlog History',
                !form.requiredSkills.trim() && 'Required Skills',
              ].filter(Boolean);

              return (
                <div className="p-3.5 rounded-xl bg-[#FFF4D6] border border-[#EAAA00] text-xs flex items-start gap-2.5 text-[#795000]">
                  <AlertCircle className="w-4 h-4 text-[#966000] shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">
                      {8 - missingList.length} specified · {missingList.length} unspecified (null):
                    </span>{' '}
                    <span>
                      {missingList.length > 0
                        ? missingList.join(', ')
                        : 'All optional and mandatory criteria populated.'}
                    </span>
                  </div>
                </div>
              );
            })()}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-sm font-semibold text-[#3A0F34]">
                    Minimum 10th Percentage
                  </label>
                  {form.minimumTenthPercentage === '' && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                      Unspecified (null)
                    </span>
                  )}
                </div>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={form.minimumTenthPercentage}
                  onChange={(e) => {
                    setForm((p) => ({ ...p, minimumTenthPercentage: e.target.value }));
                    setHasUnsavedEdits(true);
                  }}
                  placeholder="null (not required)"
                  className={`input-field ${form.minimumTenthPercentage === '' ? 'border-amber-500/40' : ''}`}
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-300">
                    Minimum 12th Percentage
                  </label>
                  {form.minimumTwelfthPercentage === '' && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                      Unspecified (null)
                    </span>
                  )}
                </div>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={form.minimumTwelfthPercentage}
                  onChange={(e) => {
                    setForm((p) => ({ ...p, minimumTwelfthPercentage: e.target.value }));
                    setHasUnsavedEdits(true);
                  }}
                  placeholder="null (not required)"
                  className={`input-field ${form.minimumTwelfthPercentage === '' ? 'border-amber-500/40' : ''}`}
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-300">
                    Minimum Diploma % (Optional)
                  </label>
                  {form.minimumDiplomaPercentage === '' && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                      Unspecified (null)
                    </span>
                  )}
                </div>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={form.minimumDiplomaPercentage}
                  onChange={(e) => {
                    setForm((p) => ({ ...p, minimumDiplomaPercentage: e.target.value }));
                    setHasUnsavedEdits(true);
                  }}
                  placeholder="null (not required)"
                  className={`input-field ${form.minimumDiplomaPercentage === '' ? 'border-amber-500/40' : ''}`}
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-300">
                    Minimum CGPA (0 - 10)
                  </label>
                  {form.minimumCgpa === '' && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                      Unspecified (null)
                    </span>
                  )}
                </div>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="10"
                  value={form.minimumCgpa}
                  onChange={(e) => {
                    setForm((p) => ({ ...p, minimumCgpa: e.target.value }));
                    setHasUnsavedEdits(true);
                  }}
                  placeholder="null (not required)"
                  className={`input-field ${form.minimumCgpa === '' ? 'border-amber-500/40' : ''}`}
                />
              </div>

              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-300">
                    Eligible Departments (comma-separated, leave blank for all)
                  </label>
                  {!form.eligibleDepartments.trim() && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                      Unspecified (null)
                    </span>
                  )}
                </div>
                <input
                  value={form.eligibleDepartments}
                  onChange={(e) => {
                    setForm((p) => ({ ...p, eligibleDepartments: e.target.value }));
                    setHasUnsavedEdits(true);
                  }}
                  placeholder="CSE, IT, ECE"
                  className={`input-field ${!form.eligibleDepartments.trim() ? 'border-amber-500/40' : ''}`}
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-300">
                    Active Arrears Policy
                  </label>
                  {form.allowActiveArrears === 'UNSPECIFIED' && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                      Unspecified (null)
                    </span>
                  )}
                </div>
                <select
                  value={form.allowActiveArrears}
                  onChange={(e) => {
                    setForm((p) => ({ ...p, allowActiveArrears: e.target.value }));
                    setHasUnsavedEdits(true);
                  }}
                  className={`input-field ${form.allowActiveArrears === 'UNSPECIFIED' ? 'border-amber-500/40' : ''}`}
                >
                  <option value="UNSPECIFIED">Unspecified (null)</option>
                  <option value="FALSE">Not Allowed (0 active arrears)</option>
                  <option value="TRUE">Allowed</option>
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-300">
                    Max Backlog History
                  </label>
                  {form.maxBacklogHistory === '' && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                      Unspecified (null)
                    </span>
                  )}
                </div>
                <input
                  type="number"
                  min="0"
                  value={form.maxBacklogHistory}
                  onChange={(e) => {
                    setForm((p) => ({ ...p, maxBacklogHistory: e.target.value }));
                    setHasUnsavedEdits(true);
                  }}
                  placeholder="null (no limit)"
                  className={`input-field ${form.maxBacklogHistory === '' ? 'border-amber-500/40' : ''}`}
                />
              </div>

              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-300">
                    Required Skills (comma-separated, optional)
                  </label>
                  {!form.requiredSkills.trim() && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                      Unspecified (null)
                    </span>
                  )}
                </div>
                <input
                  value={form.requiredSkills}
                  onChange={(e) => {
                    setForm((p) => ({ ...p, requiredSkills: e.target.value }));
                    setHasUnsavedEdits(true);
                  }}
                  placeholder="Python, SQL"
                  className={`input-field ${!form.requiredSkills.trim() ? 'border-amber-500/40' : ''}`}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-800/80">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveCriteria(false)}
                  className="btn-secondary text-xs"
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveCriteria(true)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-[#E5F5EF] text-[#087A55] border border-[#A8DDC8] hover:bg-[#D4EFE5] transition-colors disabled:opacity-60"
                >
                  <ShieldCheck className="w-4 h-4" />
                  Approve Criteria
                </button>
              </div>

              <button
                type="button"
                disabled={running || !company.criteria?.isApproved || hasUnsavedEdits}
                onClick={handleRunAnalysis}
                className="btn-primary text-xs"
              >
                {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                {running ? 'Analyzing Database...' : 'Run Eligibility Analysis'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Latest Execution Result Summary */}
      {latestExecution && (
        <div className="glass-card p-6 bg-white border-[#DDE3E8] animate-slide-up">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-serif text-xl text-[#3A0F34]">
                Analysis Complete — {latestExecution.company?.name}
              </h3>
              <p className="text-xs text-[#625965] mt-0.5">
                Processed {latestExecution.totalProcessed} students deterministically
              </p>
            </div>
            <button
              onClick={() => navigate(`/results?executionId=${latestExecution.id}`)}
              className="btn-primary text-xs"
            >
              Open Results & Approval Gate <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-5">
            <div className="p-4 rounded-xl bg-[#E5F5EF] border border-[#A8DDC8]">
              <div className="text-sm font-semibold text-[#087A55]">Eligible Students</div>
              <div className="text-3xl font-bold text-[#087A55] mt-1">
                {latestExecution.eligibleCount}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#FCE9EC] border border-[#F3B8C2]">
              <div className="text-sm font-semibold text-[#B4233D]">Ineligible Students</div>
              <div className="text-3xl font-bold text-[#B4233D] mt-1">
                {latestExecution.ineligibleCount}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#FFF4D6] border border-[#F2D58A]">
              <div className="text-sm font-semibold text-[#966000]">Manual Verification</div>
              <div className="text-3xl font-bold text-[#966000] mt-1">
                {latestExecution.manualVerificationCount}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
