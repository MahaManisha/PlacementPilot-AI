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
            <div key={i} className="h-32 glass-card bg-white/80" />
          ))}
        </div>
        <div className="h-80 glass-card bg-white/80" />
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
      <div className="glass-card p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-[#DDE3E8] bg-white">
        <div>
          <h2 className="font-serif text-xl text-[#3A0F34]">Autonomous Placement Command Center</h2>
          <p className="text-xs text-[#77727A] mt-0.5">
            Master Student DB → Gemini Extraction → Deterministic Engine → Officer Approval → Google Sheets
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border ${
              integrations.geminiConfigured
                ? 'bg-[#23845B]/10 text-[#23845B] border-[#23845B]/25'
                : 'bg-[#B7791F]/10 text-[#B7791F] border-[#B7791F]/25'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Gemini ({integrations.geminiModel}): {integrations.geminiConfigured ? 'Connected' : 'API Key Missing'}
          </span>

          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border ${
              integrations.googleSheetsConfigured
                ? 'bg-[#23845B]/10 text-[#23845B] border-[#23845B]/25'
                : 'bg-[#B7791F]/10 text-[#B7791F] border-[#B7791F]/25'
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
        <div className="lg:col-span-2 glass-card p-5 sm:p-6 bg-white border-[#DDE3E8]">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-semibold text-[#3A0F34]">Company-wise Eligibility Statistics</h3>
              <p className="text-xs text-[#77727A]">Latest deterministic analysis breakdown per company</p>
            </div>
            <Link to="/analysis" className="text-xs font-medium text-[#3A0F34] hover:text-[#EAAA00] inline-flex items-center gap-1 transition-colors">
              Run Analysis <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {companyStats.length === 0 ? (
            <div className="h-72 flex flex-col items-center justify-center text-center border border-dashed border-[#DDE3E8] rounded-xl px-4">
              <AlertTriangle className="w-8 h-8 text-[#77727A] mb-2" />
              <p className="text-sm text-[#3A0F34] font-medium">
                No placement analysis has been performed yet.
              </p>
              <p className="text-xs text-[#77727A] mt-1 mb-3">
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
                  <CartesianGrid strokeDasharray="3 3" stroke="#EEF1F4" />
                  <XAxis dataKey="companyName" stroke="#77727A" fontSize={12} />
                  <YAxis stroke="#77727A" fontSize={12} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#DDE3E8',
                      borderRadius: '12px',
                      color: '#29212A',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.06)',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', color: '#29212A' }} />
                  <Bar dataKey="eligible" name="Eligible" fill="#23845B" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="ineligible" name="Ineligible" fill="#B42332" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="manualVerification" name="Manual Verify" fill="#EAAA00" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="glass-card p-5 sm:p-6 bg-white border-[#DDE3E8]">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-semibold text-[#3A0F34]">Department Cohort</h3>
              <p className="text-xs text-[#77727A]">Student distribution & avg CGPA</p>
            </div>
            <Link to="/students" className="text-xs font-medium text-[#3A0F34] hover:text-[#EAAA00] inline-flex items-center gap-1 transition-colors">
              Students <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {departmentDistribution.length === 0 ? (
            <div className="h-72 flex flex-col items-center justify-center text-center border border-dashed border-[#DDE3E8] rounded-xl px-4">
              <Users className="w-8 h-8 text-[#77727A] mb-2" />
              <p className="text-sm text-[#3A0F34] font-medium">No student data available yet.</p>
              <p className="text-xs text-[#77727A] mt-1 mb-3">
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
                  <CartesianGrid strokeDasharray="3 3" stroke="#EEF1F4" horizontal={false} />
                  <XAxis type="number" stroke="#77727A" fontSize={11} />
                  <YAxis type="category" dataKey="department" stroke="#3A0F34" fontSize={11} width={68} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#DDE3E8',
                      borderRadius: '12px',
                      color: '#29212A',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.06)',
                    }}
                  />
                  <Bar dataKey="count" name="Students" fill="#3A0F34" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Row: Recent Executions & Recent Audit Activities */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="glass-card p-5 sm:p-6 bg-white border-[#DDE3E8]">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-[#3A0F34]">Recent Recruitment Drives</h3>
            <Link to="/history" className="text-xs font-medium text-[#3A0F34] hover:text-[#EAAA00] transition-colors">
              View All →
            </Link>
          </div>

          {recentExecutions.length === 0 ? (
            <div className="py-10 text-center space-y-2 border border-dashed border-[#DDE3E8] rounded-xl px-4">
              <p className="text-sm text-[#3A0F34] font-medium">No execution history available yet.</p>
              <Link to="/analysis" className="inline-flex text-xs text-[#3A0F34] hover:text-[#EAAA00] font-medium">
                Go to AI Eligibility Analysis →
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              {recentExecutions.map((ex) => (
                <Link
                  key={ex.id}
                  to={`/results?executionId=${ex.id}`}
                  className="flex items-center justify-between gap-3 p-4 rounded-xl bg-white border border-[#DDE3E8] hover:border-[#3A0F34]/35 hover:shadow-sm transition-all"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#3A0F34] truncate">{ex.company?.name}</p>
                    <p className="text-xs text-[#77727A] truncate mt-0.5">
                      {ex.company?.jobRole} · {ex.totalProcessed} students evaluated
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right text-xs font-medium">
                      <span className="text-[#23845B] font-semibold">{ex.eligibleCount}</span>
                      <span className="text-[#77727A]"> / </span>
                      <span className="text-[#B42332] font-semibold">{ex.ineligibleCount}</span>
                      <span className="text-[#77727A]"> / </span>
                      <span className="text-[#B7791F] font-semibold">{ex.manualVerificationCount}</span>
                    </div>
                    <StatusBadge status={ex.status} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="glass-card p-5 sm:p-6 bg-white border-[#DDE3E8]">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-[#3A0F34] flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#EAAA00]" />
              Recent Workflow Activity
            </h3>
          </div>

          {recentActivities.length === 0 ? (
            <div className="py-10 text-center border border-dashed border-[#DDE3E8] rounded-xl px-4">
              <p className="text-sm text-[#77727A]">No placement activity recorded yet.</p>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {recentActivities.map((log) => (
                <div
                  key={log.id}
                  className="flex items-start justify-between gap-3 p-3.5 rounded-xl bg-white border border-[#DDE3E8] text-xs"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="mt-1 w-2 h-2 rounded-full bg-[#EAAA00] shrink-0" />
                    <div className="min-w-0">
                      <span className="font-mono font-semibold text-[#3A0F34] break-all">{log.action}</span>
                      <p className="text-[#77727A] mt-0.5">
                        {log.entityType} {log.entityId ? `#${log.entityId}` : ''}{' '}
                        {log.officer?.name ? `· by ${log.officer.name}` : ''}
                      </p>
                    </div>
                  </div>
                  <span className="text-[#77727A] whitespace-nowrap shrink-0">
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
