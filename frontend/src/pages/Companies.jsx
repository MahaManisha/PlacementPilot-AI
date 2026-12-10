import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
} from 'lucide-react';
import { apiRequest } from '../api/client';
import StatusBadge from '../components/StatusBadge';

export default function Companies() {
  const navigate = useNavigate();
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Form
  const [name, setName] = useState('');
  const [jobRole, setJobRole] = useState('');
  const [rawRequirementsText, setRawRequirementsText] = useState('');
  const [pdfFile, setPdfFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);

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

      const res = await apiRequest('/companies', {
        method: 'POST',
        body: formData,
        isFormData: true,
      });

      setName('');
      setJobRole('');
      setRawRequirementsText('');
      setPdfFile(null);

      navigate(`/analysis?companyId=${res.company.id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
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
        <div className="glass-card p-6 sticky top-24">
          <div className="flex items-center gap-2.5 mb-4">
            <div className="p-2 rounded-xl bg-blue-500/15 text-blue-400 border border-blue-500/25">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Add New Company Drive</h2>
              <p className="text-xs text-slate-400">Paste requirements or upload a PDF</p>
            </div>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Company Name *</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., ABC Technologies"
                className="input-field"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Job Role *</label>
              <input
                required
                value={jobRole}
                onChange={(e) => setJobRole(e.target.value)}
                placeholder="e.g., Software Development Engineer"
                className="input-field"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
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
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Upload Requirement PDF (Optional, Text-based PDF)
              </label>
              <label className="flex flex-col items-center justify-center p-4 rounded-xl border border-dashed border-slate-700 bg-[#070B18] hover:border-blue-500/60 cursor-pointer transition-colors">
                <Upload className="w-5 h-5 text-blue-400 mb-1.5" />
                <span className="text-xs text-slate-300 font-medium">
                  {pdfFile ? pdfFile.name : 'Click to attach PDF document (max 10 MB)'}
                </span>
                {pdfFile && (
                  <span className="text-[11px] text-emerald-400 mt-1">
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

            <button type="submit" disabled={submitting} className="btn-primary w-full py-3">
              <Sparkles className="w-4 h-4" />
              {submitting ? 'Processing Document...' : 'Save & Proceed to AI Extraction'}
            </button>
          </form>
        </div>
      </div>

      {/* Previously Added / Processed Companies */}
      <div className="lg:col-span-7 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold text-white">Recruitment Drives</h2>
            <p className="text-sm text-slate-400">{companies.length} company drives registered</p>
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
                className="glass-card p-5 hover:border-indigo-500/35 transition-all"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h3 className="text-base font-bold text-white">{c.name}</h3>
                      <StatusBadge status={c.sourceType} />
                      {c.criteria?.isApproved ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                          <CheckCircle2 className="w-3 h-3" /> Criteria Approved
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30">
                          <Clock className="w-3 h-3" /> Criteria Pending Review
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-indigo-300 mt-0.5">{c.jobRole}</p>
                    {c.pdfFileName && (
                      <p className="text-xs text-slate-400 mt-1 flex items-center gap-1">
                        <FileText className="w-3.5 h-3.5 text-blue-400" />
                        PDF: {c.pdfFileName}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => navigate(`/analysis?companyId=${c.id}`)}
                      className="btn-primary py-2 px-3 text-xs"
                    >
                      Analyze Criteria <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDelete(c.id, c.name)}
                      className="p-2 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 border border-slate-800"
                      title="Delete drive"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {c.criteria && (
                  <div className="mt-4 pt-3 border-t border-slate-800/80 flex flex-wrap gap-2 text-xs">
                    {c.criteria.minimumCgpa !== null && (
                      <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-300">
                        CGPA ≥ <strong className="text-white">{c.criteria.minimumCgpa}</strong>
                      </span>
                    )}
                    {c.criteria.minimumTenthPercentage !== null && (
                      <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-300">
                        10th ≥ <strong className="text-white">{c.criteria.minimumTenthPercentage}%</strong>
                      </span>
                    )}
                    {c.criteria.minimumTwelfthPercentage !== null && (
                      <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-300">
                        12th ≥ <strong className="text-white">{c.criteria.minimumTwelfthPercentage}%</strong>
                      </span>
                    )}
                    {c.criteria.eligibleDepartments?.length > 0 && (
                      <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-300">
                        Depts:{' '}
                        <strong className="text-white">
                          {c.criteria.eligibleDepartments.join(', ')}
                        </strong>
                      </span>
                    )}
                    {c.criteria.allowActiveArrears !== null && (
                      <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-300">
                        Active Arrears:{' '}
                        <strong className="text-white">
                          {c.criteria.allowActiveArrears ? 'Allowed' : 'Not Allowed'}
                        </strong>
                      </span>
                    )}
                  </div>
                )}

                {c.latestExecution && (
                  <div className="mt-3 flex items-center justify-between text-xs bg-slate-900/60 px-3 py-2 rounded-xl border border-slate-800/70">
                    <span className="text-slate-400">
                      Latest Run: <strong className="text-emerald-400">{c.latestExecution.eligibleCount} Eligible</strong> ·{' '}
                      <strong className="text-rose-400">{c.latestExecution.ineligibleCount} Ineligible</strong> ·{' '}
                      <strong className="text-amber-400">{c.latestExecution.manualVerificationCount} Verify</strong>
                    </span>
                    <button
                      onClick={() => navigate(`/results?executionId=${c.latestExecution.id}`)}
                      className="text-blue-400 hover:text-blue-300 font-medium"
                    >
                      View Results →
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
