import React, { useEffect, useState, useCallback } from 'react';
import {
  Search,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Eye,
  Edit3,
  UploadCloud,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import Modal from '../components/Modal';

const EMPTY_STUDENT = {
  registerNumber: '',
  name: '',
  email: '',
  department: 'CSE',
  tenthPercentage: '',
  twelfthPercentage: '',
  diplomaPercentage: '',
  cgpa: '',
  activeArrears: '0',
  backlogHistory: '0',
  skills: '',
};

export default function Students() {
  const [students, setStudents] = useState([]);
  const [summary, setSummary] = useState({ total: 0, valid: 0, incomplete: 0, invalid: 0 });
  const [departments, setDepartments] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });

  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('ALL');
  const [validationStatus, setValidationStatus] = useState('ALL');
  const [arrears, setArrears] = useState('ALL');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  // Modals
  const [sheetModalOpen, setSheetModalOpen] = useState(false);
  const [sheetConfig, setSheetConfig] = useState({
    spreadsheetId: '',
    range: 'Students!A:K',
    googleConfigured: false,
    authMode: 'UNCONFIGURED',
  });
  const [sheetBusy, setSheetBusy] = useState(false);
  const [syncPreview, setSyncPreview] = useState(null);
  const [confirmRetainMongo, setConfirmRetainMongo] = useState(false);

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState(null);
  const [formState, setFormState] = useState(EMPTY_STUDENT);
  const [formBusy, setFormBusy] = useState(false);

  const [viewStudent, setViewStudent] = useState(null);

  const fetchStudents = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: '20',
      });
      if (search.trim()) params.set('search', search.trim());
      if (department !== 'ALL') params.set('department', department);
      if (validationStatus !== 'ALL') params.set('validationStatus', validationStatus);
      if (arrears !== 'ALL') params.set('arrears', arrears);

      const data = await apiRequest(`/students?${params.toString()}`);
      setStudents(data.students);
      setSummary(data.summary);
      setDepartments(data.departments);
      setPagination(data.pagination);
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [page, search, department, validationStatus, arrears]);

  const fetchSheetConfig = async () => {
    try {
      const data = await apiRequest('/students/sheets/config');
      setSheetConfig({
        spreadsheetId: data.spreadsheetId || '',
        range: data.range || 'Students!A:K',
        googleConfigured: Boolean(data.googleConfigured),
        authMode: data.authMode || 'UNCONFIGURED',
      });
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    fetchStudents();
  }, [fetchStudents]);

  useEffect(() => {
    fetchSheetConfig();
  }, []);

  const handleSaveSheetConfig = async (e) => {
    e.preventDefault();
    setSheetBusy(true);
    setFeedback({ type: '', message: '' });
    try {
      const res = await apiRequest('/students/sheets/connect', {
        method: 'POST',
        body: {
          spreadsheetId: sheetConfig.spreadsheetId,
          range: sheetConfig.range,
        },
      });
      setSheetConfig((prev) => ({
        ...prev,
        spreadsheetId: res.spreadsheetId,
        range: res.range,
      }));
      setFeedback({ type: 'success', message: res.message });
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSheetBusy(false);
    }
  };

  const handlePreviewSheetSync = async () => {
    setSheetBusy(true);
    setFeedback({ type: '', message: '' });
    setSyncPreview(null);
    setConfirmRetainMongo(false);
    try {
      const res = await apiRequest('/students/sheets/preview', {
        method: 'POST',
        body: {
          spreadsheetId: sheetConfig.spreadsheetId,
          range: sheetConfig.range,
        },
      });
      setSyncPreview(res);
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSheetBusy(false);
    }
  };

  const handleResolveConflictsRetain = async () => {
    if (!confirmRetainMongo) {
      setFeedback({
        type: 'error',
        message: 'Please check the confirmation box before retaining MongoDB values.',
      });
      return;
    }
    setSheetBusy(true);
    setFeedback({ type: '', message: '' });
    try {
      const res = await apiRequest('/students/sheets/resolve-conflicts', {
        method: 'POST',
        body: {
          spreadsheetId: sheetConfig.spreadsheetId,
          range: sheetConfig.range,
          resolutionPolicy: 'RETAIN_MONGODB',
          confirm: true,
        },
      });
      setFeedback({ type: 'success', message: res.message });
      setConfirmRetainMongo(false);
      // Refresh preview to clearly separate resolved vs unresolved conflicts
      const refreshed = await apiRequest('/students/sheets/preview', {
        method: 'POST',
        body: {
          spreadsheetId: sheetConfig.spreadsheetId,
          range: sheetConfig.range,
        },
      });
      setSyncPreview(refreshed);
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSheetBusy(false);
    }
  };

  const handleImportFromSheet = async () => {
    setSheetBusy(true);
    setFeedback({ type: '', message: '' });
    try {
      const res = await apiRequest('/students/sheets/import', {
        method: 'POST',
        body: {
          spreadsheetId: sheetConfig.spreadsheetId,
          range: sheetConfig.range,
          overwriteConflicts: false,
        },
      });
      setFeedback({ type: 'success', message: res.message });
      setSyncPreview(null);
      setConfirmRetainMongo(false);
      setSheetModalOpen(false);
      fetchStudents();
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSheetBusy(false);
    }
  };

  const handleRevalidateAll = async () => {
    setFeedback({ type: '', message: '' });
    try {
      const res = await apiRequest('/students/revalidate-all', { method: 'POST' });
      setFeedback({ type: 'success', message: res.message });
      fetchStudents();
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const openAddModal = () => {
    setEditingStudent(null);
    setFormState(EMPTY_STUDENT);
    setFormModalOpen(true);
  };

  const openEditModal = (s) => {
    setEditingStudent(s);
    setFormState({
      registerNumber: s.registerNumber || '',
      name: s.name || '',
      email: s.email || '',
      department: s.department || '',
      tenthPercentage: s.tenthPercentage ?? '',
      twelfthPercentage: s.twelfthPercentage ?? '',
      diplomaPercentage: s.diplomaPercentage ?? '',
      cgpa: s.cgpa ?? '',
      activeArrears: s.activeArrears ?? '',
      backlogHistory: s.backlogHistory ?? '',
      skills: Array.isArray(s.skills) ? s.skills.join(', ') : '',
    });
    setFormModalOpen(true);
  };

  const toNullableNum = (v) => {
    if (v === '' || v === null || v === undefined) return null;
    const n = Number(v);
    return Number.isNaN(n) ? null : n;
  };

  const handleSaveStudent = async (e) => {
    e.preventDefault();
    setFormBusy(true);
    setFeedback({ type: '', message: '' });
    try {
      const payload = {
        registerNumber: formState.registerNumber,
        name: formState.name,
        email: formState.email || null,
        department: formState.department || null,
        tenthPercentage: toNullableNum(formState.tenthPercentage),
        twelfthPercentage: toNullableNum(formState.twelfthPercentage),
        diplomaPercentage: toNullableNum(formState.diplomaPercentage),
        cgpa: toNullableNum(formState.cgpa),
        activeArrears: toNullableNum(formState.activeArrears),
        backlogHistory: toNullableNum(formState.backlogHistory),
        skills: formState.skills
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
      };

      if (editingStudent) {
        await apiRequest(`/students/${editingStudent.id}`, { method: 'PUT', body: payload });
        setFeedback({ type: 'success', message: `Updated ${payload.registerNumber}.` });
      } else {
        await apiRequest('/students', { method: 'POST', body: payload });
        setFeedback({ type: 'success', message: `Added ${payload.registerNumber}.` });
      }
      setFormModalOpen(false);
      fetchStudents();
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setFormBusy(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-serif text-2xl sm:text-3xl text-[#3A0F34]">Master Student Database</h2>
          <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs">
            <span className="px-2.5 py-0.5 rounded-full bg-white border border-[#DDE3E8] text-[#3A0F34] font-semibold">
              {summary.total} students
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-[#23845B]/10 border border-[#23845B]/25 text-[#23845B] font-semibold">
              {summary.valid} valid
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-[#B7791F]/10 border border-[#B7791F]/25 text-[#B7791F] font-semibold">
              {summary.incomplete + summary.invalid} missing/invalid fields
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button onClick={handleRevalidateAll} className="btn-secondary text-xs">
            <RefreshCw className="w-3.5 h-3.5" />
            Validate Records
          </button>
          <button onClick={() => setSheetModalOpen(true)} className="btn-secondary text-xs">
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#23845B]" />
            Google Sheets Import
          </button>
          <button onClick={openAddModal} className="btn-primary text-xs">
            <Plus className="w-4 h-4" />
            Add Student
          </button>
        </div>
      </div>

      {feedback.message && (
        <div
          className={`p-4 rounded-xl border text-sm flex items-center justify-between ${
            feedback.type === 'error'
              ? 'bg-[#B42332]/10 border-[#B42332]/25 text-[#B42332]'
              : 'bg-[#23845B]/10 border-[#23845B]/25 text-[#23845B]'
          }`}
        >
          <span>{feedback.message}</span>
          <button onClick={() => setFeedback({ type: '', message: '' })} className="text-xs font-semibold underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="glass-card p-4 bg-white border-[#DDE3E8] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#77727A] absolute left-3.5 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search Reg No, Name, Email..."
            className="input-field pl-10"
          />
        </div>

        <select
          value={department}
          onChange={(e) => {
            setDepartment(e.target.value);
            setPage(1);
          }}
          className="input-field"
        >
          <option value="ALL">All Departments</option>
          {departments.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>

        <select
          value={validationStatus}
          onChange={(e) => {
            setValidationStatus(e.target.value);
            setPage(1);
          }}
          className="input-field"
        >
          <option value="ALL">All Validation States</option>
          <option value="VALID">Valid Records</option>
          <option value="INCOMPLETE">Incomplete (Missing Data)</option>
          <option value="INVALID">Invalid Values</option>
        </select>

        <select
          value={arrears}
          onChange={(e) => {
            setArrears(e.target.value);
            setPage(1);
          }}
          className="input-field"
        >
          <option value="ALL">All Arrear Statuses</option>
          <option value="NONE">0 Active Arrears</option>
          <option value="HAS_ARREARS">Has Active Arrears</option>
          <option value="UNKNOWN">Missing Arrear Info</option>
        </select>
      </div>

      {/* Students Table */}
      <div className="glass-card bg-white border-[#DDE3E8] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#3A0F34] text-[11px] font-semibold uppercase tracking-wider text-white">
                <th className="py-3.5 px-4">Register No</th>
                <th className="py-3.5 px-4">Student</th>
                <th className="py-3.5 px-4">Dept</th>
                <th className="py-3.5 px-4">10th %</th>
                <th className="py-3.5 px-4">12th / Dip %</th>
                <th className="py-3.5 px-4">CGPA</th>
                <th className="py-3.5 px-4">Arrears</th>
                <th className="py-3.5 px-4">Validation</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DDE3E8] text-sm bg-white">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-[#77727A]">
                    Loading student records...
                  </td>
                </tr>
              ) : students.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 px-4 text-center">
                    {summary.total === 0 ? (
                      <div className="flex flex-col items-center gap-3">
                        <FileSpreadsheet className="w-8 h-8 text-[#77727A]" />
                        <p className="text-sm text-[#3A0F34] font-medium">
                          No students registered yet. Connect your master Google Sheet to import student records.
                        </p>
                        <button
                          onClick={() => setSheetModalOpen(true)}
                          className="btn-primary text-xs py-2"
                        >
                          <FileSpreadsheet className="w-4 h-4" />
                          Connect Master Google Sheet
                        </button>
                      </div>
                    ) : (
                      <span className="text-[#77727A]">
                        No students match the current filter criteria.
                      </span>
                    )}
                  </td>
                </tr>
              ) : (
                students.map((s) => (
                  <tr key={s.id} className="hover:bg-[#EAAA00]/10 transition-colors">
                    <td className="py-3.5 px-4 font-mono text-xs text-[#3A0F34] font-semibold">
                      {s.registerNumber}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-[#3A0F34]">{s.name}</div>
                      <div className="text-xs text-[#77727A]">{s.email || '— missing email —'}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      {s.department ? (
                        <span className="px-2.5 py-0.5 rounded-md bg-[#EEF1F4] border border-[#DDE3E8] text-xs font-medium text-[#3A0F34]">
                          {s.department}
                        </span>
                      ) : (
                        <span className="text-xs text-[#B7791F] font-medium">Missing</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-[#29212A]">
                      {s.tenthPercentage ?? <span className="text-[#B7791F] font-medium">Missing</span>}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-[#29212A]">
                      {s.twelfthPercentage !== null
                        ? `${s.twelfthPercentage}%`
                        : s.diplomaPercentage !== null
                          ? `${s.diplomaPercentage}% (Dip)`
                          : <span className="text-[#B7791F] font-medium">Missing</span>}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs font-semibold text-[#3A0F34]">
                      {s.cgpa ?? <span className="text-[#B7791F] font-medium">Missing</span>}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs">
                      {s.activeArrears === null ? (
                        <span className="text-[#B7791F] font-medium">Missing</span>
                      ) : s.activeArrears > 0 ? (
                        <span className="px-2 py-0.5 rounded-full bg-[#B42332]/10 text-[#B42332] font-semibold">
                          {s.activeArrears}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-[#23845B]/10 text-[#23845B] font-semibold">
                          0
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusBadge status={s.validationStatus} />
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-1 whitespace-nowrap">
                      <button
                        onClick={() => setViewStudent(s)}
                        className="p-1.5 rounded-lg text-[#77727A] hover:text-[#3A0F34] hover:bg-[#EEF1F4] transition-colors"
                        title="View Academic Profile"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => openEditModal(s)}
                        className="p-1.5 rounded-lg text-[#77727A] hover:text-[#3A0F34] hover:bg-[#EEF1F4] transition-colors"
                        title="Edit Student"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-[#DDE3E8] bg-[#F8F9FA] text-xs text-[#77727A]">
          <span>
            Showing page {pagination.page} of {pagination.totalPages} ({pagination.total} records)
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="btn-secondary py-1.5 px-2.5 text-xs"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Prev
            </button>
            <button
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="btn-secondary py-1.5 px-2.5 text-xs"
            >
              Next <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Google Sheets Connect & Import Modal */}
      <Modal
        open={sheetModalOpen}
        onClose={() => setSheetModalOpen(false)}
        title="Master Google Sheet Integration"
        subtitle="Connect and import student records from your read-only master Google Sheet"
      >
        <div className="space-y-4">
          <div
            className={`p-3.5 rounded-xl border text-xs ${
              sheetConfig.googleConfigured
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
            }`}
          >
            {sheetConfig.googleConfigured ? (
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Google Apps Script Web App Connected</p>
                  <p className="mt-0.5 text-emerald-200/80">
                    Your backend is authenticated with the deployed Apps Script bridge (<code>SpreadsheetApp</code> &amp; <code>DriveApp</code>). Ensure your Google account can view the Master Sheet.
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Google Apps Script Web App Not Configured</p>
                  <p className="mt-0.5">
                    Set <code>GOOGLE_APPS_SCRIPT_URL</code> and <code>APPS_SCRIPT_SECRET</code> in{' '}
                    <code>backend/.env</code> to enable live Google Sheets import &amp; export.
                  </p>
                </div>
              </div>
            )}
          </div>

          <form onSubmit={handleSaveSheetConfig} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Master Google Spreadsheet ID or URL
              </label>
              <input
                type="text"
                required
                value={sheetConfig.spreadsheetId}
                onChange={(e) => setSheetConfig((p) => ({ ...p, spreadsheetId: e.target.value }))}
                placeholder="https://docs.google.com/spreadsheets/d/... or Spreadsheet ID"
                className="input-field"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Sheet Range</label>
              <input
                type="text"
                required
                value={sheetConfig.range}
                onChange={(e) => setSheetConfig((p) => ({ ...p, range: e.target.value }))}
                placeholder="Students!A:K"
                className="input-field font-mono"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Expected columns: Register Number, Name, Email, Department, 10th %, 12th %, Diploma %, CGPA, Active Arrears, Backlog History, Skills
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button type="submit" disabled={sheetBusy} className="btn-secondary text-xs">
                Save Connection
              </button>
              <button
                type="button"
                disabled={sheetBusy || !sheetConfig.spreadsheetId}
                onClick={handlePreviewSheetSync}
                className="btn-secondary border-blue-500/40 text-blue-300 hover:bg-blue-500/10 text-xs"
              >
                {sheetBusy ? 'Reading...' : 'Preview Sync'}
              </button>
              <button
                type="button"
                disabled={sheetBusy || !sheetConfig.spreadsheetId}
                onClick={handleImportFromSheet}
                className="btn-primary text-xs"
              >
                <UploadCloud className="w-4 h-4" />
                {sheetBusy ? 'Syncing...' : 'Apply Sync'}
              </button>
            </div>
          </form>

          {syncPreview && (
            <div className="mt-4 p-4 rounded-xl bg-slate-900/70 border border-slate-800 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white">
                  Sync Preview — {syncPreview.spreadsheetTitle || 'Master Sheet'} ({syncPreview.sheetName})
                </span>
                <span className="text-slate-400">{syncPreview.summary.totalRows} rows</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25">
                  <div className="text-emerald-300">New</div>
                  <div className="text-lg font-bold text-white">{syncPreview.summary.newCount}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-800/70 border border-slate-700">
                  <div className="text-slate-300">Unchanged</div>
                  <div className="text-lg font-bold text-white">{syncPreview.summary.unchangedCount}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/25">
                  <div className="text-amber-300">Unresolved Conflicts</div>
                  <div className="text-lg font-bold text-white">
                    {syncPreview.summary.unresolvedConflictCount ?? syncPreview.summary.conflictCount}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-indigo-500/10 border border-indigo-500/25">
                  <div className="text-indigo-300">Resolved (Retained)</div>
                  <div className="text-lg font-bold text-white">
                    {syncPreview.summary.resolvedConflictCount ?? 0}
                  </div>
                </div>
              </div>

              {syncPreview.conflictingRecords?.length > 0 && (
                <div className="space-y-2.5">
                  <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                    {syncPreview.conflictingRecords.map((c) => (
                      <div
                        key={c.registerNumber}
                        className={`p-2.5 rounded-lg border text-[11px] ${
                          c.resolved
                            ? 'bg-emerald-500/5 border-emerald-500/25'
                            : 'bg-black/30 border-amber-500/25'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <span className="font-mono font-semibold text-amber-300">
                              {c.registerNumber}
                            </span>{' '}
                            <span className="text-slate-300">({c.name})</span>
                          </div>
                          {c.resolved ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px]">
                              Resolved · RETAIN_MONGODB
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px]">
                              Unresolved
                            </span>
                          )}
                        </div>
                        <div className="text-slate-400 mt-1 space-y-0.5">
                          {c.diffs.map((d) => (
                            <div key={d.field}>
                              <span className="text-slate-300">{d.field}:</span> Sheet=
                              <span className="text-amber-300 font-mono">
                                {d.rawSheetValue ? `"${d.rawSheetValue}"` : String(d.sheetValue)}
                              </span>
                              {d.passingYear ? ` (${d.passingYear})` : ''} · MongoDB=
                              <span className="text-emerald-300 font-mono">{String(d.mongoValue)}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>

                  {(syncPreview.summary.unresolvedConflictCount ?? 0) > 0 && (
                    <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 space-y-2.5">
                      <label className="flex items-start gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={confirmRetainMongo}
                          onChange={(e) => setConfirmRetainMongo(e.target.checked)}
                          className="mt-0.5"
                        />
                        <span className="text-amber-200">
                          I confirm retaining the existing MongoDB numeric values for all{' '}
                          {syncPreview.summary.unresolvedConflictCount} unresolved conflict(s) (keeps Master Sheet &quot;pass&quot; status preserved in audit reference without modifying MongoDB or the Master Sheet).
                        </span>
                      </label>

                      <button
                        type="button"
                        disabled={sheetBusy || !confirmRetainMongo}
                        onClick={handleResolveConflictsRetain}
                        className="btn-secondary border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10 text-xs w-full"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Retain MongoDB Values (Recommended)
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </Modal>

      {/* Add / Edit Student Modal */}
      <Modal
        open={formModalOpen}
        onClose={() => setFormModalOpen(false)}
        title={editingStudent ? `Edit Student — ${editingStudent.registerNumber}` : 'Add New Student'}
        subtitle="Academic fields left blank will be flagged for Manual Verification during analysis."
      >
        <form onSubmit={handleSaveStudent} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Register Number *</label>
            <input
              required
              disabled={Boolean(editingStudent)}
              value={formState.registerNumber}
              onChange={(e) => setFormState((p) => ({ ...p, registerNumber: e.target.value }))}
              className="input-field font-mono"
              placeholder="2022CSE001"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Full Name *</label>
            <input
              required
              value={formState.name}
              onChange={(e) => setFormState((p) => ({ ...p, name: e.target.value }))}
              className="input-field"
              placeholder="Aarav Sharma"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Email</label>
            <input
              type="email"
              value={formState.email}
              onChange={(e) => setFormState((p) => ({ ...p, email: e.target.value }))}
              className="input-field"
              placeholder="aarav@campus.edu"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Department</label>
            <input
              value={formState.department}
              onChange={(e) => setFormState((p) => ({ ...p, department: e.target.value }))}
              className="input-field"
              placeholder="CSE, IT, ECE, MECH..."
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">10th Percentage</label>
            <input
              type="number"
              step="0.1"
              min="0"
              max="100"
              value={formState.tenthPercentage}
              onChange={(e) => setFormState((p) => ({ ...p, tenthPercentage: e.target.value }))}
              className="input-field"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">12th Percentage</label>
            <input
              type="number"
              step="0.1"
              min="0"
              max="100"
              value={formState.twelfthPercentage}
              onChange={(e) => setFormState((p) => ({ ...p, twelfthPercentage: e.target.value }))}
              className="input-field"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Diploma % (Optional)</label>
            <input
              type="number"
              step="0.1"
              min="0"
              max="100"
              value={formState.diplomaPercentage}
              onChange={(e) => setFormState((p) => ({ ...p, diplomaPercentage: e.target.value }))}
              className="input-field"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">CGPA (0 - 10)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              max="10"
              value={formState.cgpa}
              onChange={(e) => setFormState((p) => ({ ...p, cgpa: e.target.value }))}
              className="input-field"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Active Arrears</label>
            <input
              type="number"
              min="0"
              value={formState.activeArrears}
              onChange={(e) => setFormState((p) => ({ ...p, activeArrears: e.target.value }))}
              className="input-field"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Backlog History</label>
            <input
              type="number"
              min="0"
              value={formState.backlogHistory}
              onChange={(e) => setFormState((p) => ({ ...p, backlogHistory: e.target.value }))}
              className="input-field"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Skills (comma-separated)
            </label>
            <input
              value={formState.skills}
              onChange={(e) => setFormState((p) => ({ ...p, skills: e.target.value }))}
              className="input-field"
              placeholder="Python, React, SQL"
            />
          </div>

          <div className="sm:col-span-2 flex justify-end gap-2.5 pt-2">
            <button type="button" onClick={() => setFormModalOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={formBusy} className="btn-primary">
              {formBusy ? 'Saving...' : editingStudent ? 'Save Changes' : 'Create Student'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Academic Profile Detail Modal */}
      <Modal
        open={Boolean(viewStudent)}
        onClose={() => setViewStudent(null)}
        title={viewStudent ? `${viewStudent.name} (${viewStudent.registerNumber})` : ''}
        subtitle={viewStudent?.email || 'No email on file'}
      >
        {viewStudent && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <StatusBadge status={viewStudent.validationStatus} />
              <span className="text-xs text-slate-400">Source: {viewStudent.source}</span>
            </div>

            {viewStudent.validationIssues?.length > 0 && (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">
                <p className="font-semibold mb-1">Validation Issues Detected:</p>
                <ul className="list-disc list-inside space-y-0.5">
                  {viewStudent.validationIssues.map((iss, idx) => (
                    <li key={idx}>{iss}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
              {[
                ['Department', viewStudent.department || 'Missing'],
                ['10th %', viewStudent.tenthPercentage ?? 'Missing'],
                ['12th %', viewStudent.twelfthPercentage ?? 'Missing'],
                ['Diploma %', viewStudent.diplomaPercentage ?? 'N/A'],
                ['CGPA', viewStudent.cgpa ?? 'Missing'],
                ['Active Arrears', viewStudent.activeArrears ?? 'Missing'],
                ['Backlog History', viewStudent.backlogHistory ?? 'N/A'],
                ['Domain', viewStudent.domain || 'N/A'],
              ].map(([k, v]) => (
                <div key={k} className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                  <div className="text-[11px] text-slate-400">{k}</div>
                  <div className="font-mono font-semibold text-white mt-0.5">{String(v)}</div>
                </div>
              ))}
            </div>

            <div>
              <div className="text-xs font-medium text-slate-400 mb-1.5">Technical Skills</div>
              <div className="flex flex-wrap gap-1.5">
                {viewStudent.skills?.length > 0 ? (
                  viewStudent.skills.map((skill) => (
                    <span
                      key={skill}
                      className="px-2.5 py-1 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-xs text-indigo-200"
                    >
                      {skill}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-slate-500">No skills listed</span>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
