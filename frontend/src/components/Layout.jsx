import React, { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Building2,
  Sparkles,
  CheckCircle2,
  History,
  LogOut,
  Menu,
  X,
  Bot,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/students', label: 'Student Management', icon: Users },
  { to: '/companies', label: 'Company Management', icon: Building2 },
  { to: '/analysis', label: 'AI Eligibility Analysis', icon: Sparkles },
  { to: '/results', label: 'Results & Approval', icon: CheckCircle2 },
  { to: '/history', label: 'Execution History', icon: History },
];

export default function Layout() {
  const { officer, logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();

  const currentNav =
    NAV_ITEMS.find((n) =>
      n.to === '/' ? location.pathname === '/' : location.pathname.startsWith(n.to)
    ) || NAV_ITEMS[0];

  const SidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-3 px-5 py-6 border-b border-white/10">
        <div className="w-10 h-10 rounded-xl bg-[#EAAA00] flex items-center justify-center shadow-sm">
          <Bot className="w-5 h-5 text-[#3A0F34]" />
        </div>
        <div>
          <div className="font-serif text-lg tracking-tight text-white">PlacementPilot AI</div>
          <div className="text-[11px] font-medium text-[#EAAA00]/90">
            Autonomous Placement Intelligence
          </div>
        </div>
      </div>

      <nav className="flex-1 px-3 py-5 space-y-1.5 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 ${
                  isActive
                    ? 'bg-white/12 text-white border-l-4 border-[#EAAA00] pl-2.5 shadow-sm'
                    : 'text-[#D8C6D6] hover:text-white hover:bg-white/5 border-l-4 border-transparent pl-2.5'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-[#EAAA00]' : 'text-[#B89BB5]'
                    }`}
                  />
                  <span>{item.label}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className="p-4 border-t border-white/10 space-y-3">
        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/10 border border-white/10">
          <ShieldCheck className="w-4 h-4 text-[#EAAA00] shrink-0" />
          <span className="text-xs text-white/90 font-medium">Human-in-the-Loop Guard Active</span>
        </div>

        <div className="flex items-center justify-between gap-2 px-2">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white truncate">{officer?.name}</p>
            <p className="text-xs text-[#CBB5C8] truncate">{officer?.email}</p>
          </div>
          <button
            onClick={logout}
            title="Sign out"
            className="p-2 rounded-lg text-[#CBB5C8] hover:text-white hover:bg-white/10 transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#DDE3E8] text-[#29212A]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-72 lg:flex-col lg:fixed lg:inset-y-0 bg-[#3A0F34] border-r border-[#270823]">
        <SidebarContent />
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#29212A]/40 backdrop-blur-sm"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-50 w-72 max-w-[85vw] bg-[#3A0F34] border-r border-[#270823] h-full">
            <button
              onClick={() => setSidebarOpen(false)}
              className="absolute top-4 right-4 p-1.5 rounded-lg text-[#D8C6D6] hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
            <SidebarContent />
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-72 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-16 px-4 sm:px-8 flex items-center justify-between bg-white/95 backdrop-blur-md border-b border-[#D1D5DB]/80">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-[#3A0F34] hover:bg-[#EEF1F4]"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <h1 className="font-serif text-xl sm:text-2xl text-[#3A0F34] tracking-tight">
                {currentNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-[#23845B]/10 text-[#23845B] border border-[#23845B]/25">
              <span className="w-1.5 h-1.5 rounded-full bg-[#23845B] animate-pulse" />
              Agent Ready
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
