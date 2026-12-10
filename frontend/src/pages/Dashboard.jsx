import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  Building2,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Sparkles,
  FileSpreadsheet,
  ArrowUpRight,
  Activity,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { apiRequest } from '../api/client';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest('/dashboard');
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-32 glass-card bg-slate-900/50" />
          ))}
        </div>
        <div className="h-80 glass-card bg-slate-900/50" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="glass-card p-6 border-rose-500/30 text-rose-300 flex items-center justify-between">
        <span>Failed to load dashboard: {error}</span>
        <button onClick={loadDashboard} className="btn-secondary">
          Retry
        </button>
      </div>
    );
  }

  const { kpis, companyStats, departmentDistribution, recentExecutions, recentActivities, integrations } = data;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Top Action & Integration Strip */}
      <div className="glass-card p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-indigo-500/20 bg-gradient-to-r from-[#0D1426] via-[#111936] to-[#0D1426]">
        <div>
          <h2 className="text-base font-semibold text-white">Autonomous Placement Command Center</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Master Student DB → Gemini Extraction → Deterministic Engine → Officer Approval → Google Sheets
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border ${
              integrations.geminiConfigured
                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
                : 'bg-amber-500/10 text-amber-300 border-amber-500/25'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Gemini ({integrations.geminiModel}): {integrations.geminiConfigured ? 'Connected' : 'API Key Missing'}
          </span>

          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border ${
              integrations.googleSheetsConfigured
                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
                : 'bg-amber-500/10 text-amber-300 border-amber-500/25'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Google Sheets: {integrations.googleSheetsConfigured ? 'Ready' : 'Credentials Missing'}
          </span>

          <button onClick={loadDashboard} className="btn-secondary py-1.5 px-3 text-xs">
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Registered Students"
          value={kpis.totalStudents}
          subtitle={`${kpis.validStudents} valid · ${kpis.incompleteStudents} needing review`}
          icon={Users}
          accent="blue"
        />
        <StatCard
          title="Companies Processed"
          value={kpis.companiesProcessed}
          subtitle={`${kpis.totalCompanies} total drives · ${kpis.sheetsGenerated} sheets exported`}
          icon={Building2}
          accent="violet"
        />
        <StatCard
          title="Eligible Students"
          value={kpis.eligibleCount}
          subtitle={
            kpis.companiesProcessed > 0
              ? `Across latest ${kpis.companiesProcessed} approved drive(s)`
              : 'No completed drives yet'
          }
          icon={CheckCircle2}
          accent="emerald"
        />
        <StatCard
          title="Ineligible / Review"
          value={kpis.ineligibleCount}
          subtitle={`${kpis.manualVerificationCount} flagged for manual verification`}
          icon={XCircle}
          accent="rose"
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 glass-card p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-white">Company-wise Eligibility Statistics</h3>
              <p className="text-xs text-slate-400">Latest deterministic analysis breakdown per company</p>
            </div>
            <Link to="/analysis" className="text-xs text-blue-400 hover:text-blue-300 inline-flex items-center gap-1">
              Run Analysis <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {companyStats.length === 0 ? (
            <div className="h-72 flex flex-col items-center justify-center text-center border border-dashed border-slate-800 rounded-xl px-4">
              <AlertTriangle className="w-8 h-8 text-slate-500 mb-2" />
              <p className="text-sm text-slate-300 font-medium">
                No placement analysis has been performed yet.
              </p>
              <p className="text-xs text-slate-500 mt-1 mb-3">
                Submit company requirements, approve criteria, and run eligibility analysis.
              </p>
              <Link to="/companies" className="btn-primary text-xs py-2">
                Add Company Drive
              </Link>
            </div>
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={companyStats} margin={{ top: 10, right: 16, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="companyName" stroke="#94a3b8" fontSize={12} />
                  <YAxis stroke="#94a3b8" fontSize={12} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B1120',
                      borderColor: '#334155',
                      borderRadius: '12px',
                      color: '#f8fafc',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="eligible" name="Eligible" fill="#10b981" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="ineligible" name="Ineligible" fill="#f43f5e" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="manualVerification" name="Manual Verify" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="glass-card p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-white">Department Cohort</h3>
              <p className="text-xs text-slate-400">Student distribution & avg CGPA</p>
            </div>
            <Link to="/students" className="text-xs text-blue-400 hover:text-blue-300 inline-flex items-center gap-1">
              Students <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {departmentDistribution.length === 0 ? (
            <div className="h-72 flex flex-col items-center justify-center text-center border border-dashed border-slate-800 rounded-xl px-4">
              <Users className="w-8 h-8 text-slate-500 mb-2" />
              <p className="text-sm text-slate-300 font-medium">No student data available yet.</p>
              <p className="text-xs text-slate-500 mt-1 mb-3">
                Import your master Google Sheet to populate department analytics.
              </p>
              <Link to="/students" className="btn-secondary text-xs py-2">
                Go to Student Management
              </Link>
            </div>
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={departmentDistribution} layout="vertical" margin={{ top: 5, right: 16, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                  <XAxis type="number" stroke="#94a3b8" fontSize={11} />
                  <YAxis type="category" dataKey="department" stroke="#cbd5e1" fontSize={11} width={68} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B1120',
                      borderColor: '#334155',
                      borderRadius: '12px',
                      color: '#f8fafc',
                    }}
                  />
                  <Bar dataKey="count" name="Students" fill="#6366f1" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Row: Recent Executions & Recent Audit Activities */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="glass-card p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-white">Recent Automation Executions</h3>
            <Link to="/history" className="text-xs text-blue-400 hover:text-blue-300">
              View All
            </Link>
          </div>

          {recentExecutions.length === 0 ? (
            <div className="py-10 text-center space-y-2 border border-dashed border-slate-800 rounded-xl px-4">
              <p className="text-sm text-slate-300 font-medium">No execution history available yet.</p>
              <Link to="/analysis" className="inline-flex text-xs text-blue-400 hover:text-blue-300">
                Go to AI Eligibility Analysis →
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              {recentExecutions.map((ex) => (
                <Link
                  key={ex.id}
                  to={`/results?executionId=${ex.id}`}
                  className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-900/60 border border-slate-800/80 hover:border-indigo-500/40 transition-all"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">{ex.company?.name}</p>
                    <p className="text-xs text-slate-400 truncate">
                      {ex.company?.jobRole} · {ex.totalProcessed} students
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right text-xs">
                      <span className="text-emerald-400 font-semibold">{ex.eligibleCount}</span>
                      <span className="text-slate-500"> / </span>
                      <span className="text-rose-400">{ex.ineligibleCount}</span>
                      <span className="text-slate-500"> / </span>
                      <span className="text-amber-400">{ex.manualVerificationCount}</span>
                    </div>
                    <StatusBadge status={ex.status} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="glass-card p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Activity className="w-4 h-4 text-violet-400" />
              Recent Placement Activities (Audit Log)
            </h3>
          </div>

          {recentActivities.length === 0 ? (
            <div className="py-10 text-center border border-dashed border-slate-800 rounded-xl px-4">
              <p className="text-sm text-slate-400">No placement activity recorded yet.</p>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {recentActivities.map((log) => (
                <div
                  key={log.id}
                  className="flex items-start justify-between gap-3 p-3 rounded-xl bg-slate-900/50 border border-slate-800/60 text-xs"
                >
                  <div>
                    <span className="font-mono font-semibold text-indigo-300">{log.action}</span>
                    <p className="text-slate-400 mt-0.5">
                      {log.entityType} {log.entityId ? `#${log.entityId}` : ''}{' '}
                      {log.officer?.name ? `· by ${log.officer.name}` : ''}
                    </p>
                  </div>
                  <span className="text-slate-500 whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
