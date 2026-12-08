import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  ClipboardCheck,
  Database,
  FileCheck2,
  GraduationCap,
  LogOut,
  Menu,
  Package,
  ShieldAlert,
  Sparkles,
  Ticket,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { useEduCore } from '../context/EduCoreContext';
import { ROLE_LABELS, ROLE_MENUS, type RoleNavItem } from '../lib/rbac';

const ICON_MAP: Record<RoleNavItem['iconName'], React.ComponentType<{ className?: string }>> = {
  Database,
  Wallet,
  Wrench,
  Package,
  ClipboardCheck,
  FileCheck2,
  Ticket,
  ShieldAlert,
  BarChart3,
  Sparkles,
};

interface DashboardLayoutProps {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

export function DashboardLayout({ title, subtitle, children }: DashboardLayoutProps) {
  const { session, dataError, refreshLiveData, logout, toasts, dismissToast } =
    useEduCore();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (!session) return null;

  const menuItems = ROLE_MENUS[session.role] || [];

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {session.isDemo && (
        <div className="no-print bg-amber-50 border-b border-amber-200 px-4 py-2 text-center text-xs font-medium text-amber-900">
          Mode Demo — perubahan tidak disimpan
        </div>
      )}

      <div className="flex flex-1 min-h-0">
        {/* Desktop Sidebar (256px) */}
        <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col border-r border-slate-200 bg-white shrink-0">
          <div className="h-16 px-6 flex items-center gap-2.5 border-b border-slate-200">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <GraduationCap className="h-4 w-4" />
            </div>
            <span className="font-semibold tracking-tight text-slate-900 whitespace-nowrap">
              EduCore SIM
            </span>
          </div>

          <nav className="flex-1 px-3 py-5 space-y-1">
            {menuItems.map((item) => {
              const Icon = ICON_MAP[item.iconName];
              const isActive =
                location.pathname === item.path ||
                (item.path !== '/dashboard/admin' &&
                  item.path !== '/dashboard/kepsek' &&
                  location.pathname.startsWith(`${item.path}/`));
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-indigo-50 text-indigo-700'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-indigo-600' : 'text-slate-400'
                    }`}
                  />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="p-4 border-t border-slate-200 text-xs text-slate-500">
            <p className="font-medium text-slate-700 truncate">{session.full_name}</p>
            <p className="mt-0.5 text-slate-500">{ROLE_LABELS[session.role]}</p>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="no-print fixed inset-0 z-40 flex lg:hidden">
            <div
              className="fixed inset-0 bg-slate-900/30"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative w-64 max-w-[80vw] bg-white border-r border-slate-200 flex flex-col z-50">
              <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
                <span className="font-semibold text-slate-900">EduCore SIM</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-2 text-slate-500 hover:text-slate-900"
                  aria-label="Tutup menu"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="flex-1 px-3 py-4 space-y-1">
                {menuItems.map((item) => {
                  const Icon = ICON_MAP[item.iconName];
                  const isActive = location.pathname === item.path;
                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      onClick={() => setMobileMenuOpen(false)}
                      className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                        isActive
                          ? 'bg-indigo-50 text-indigo-700'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
            </aside>
          </div>
        )}

        {/* Main Workspace */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* 3-Zone Top Bar */}
          <header className="no-print h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100"
                aria-label="Buka navigasi"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="flex items-center gap-2 text-sm min-w-0">
                <span className="text-slate-500 whitespace-nowrap hidden sm:inline">
                  {ROLE_LABELS[session.role]}
                </span>
                <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                  /
                </span>
                <h1 className="font-semibold text-slate-900 truncate">{title}</h1>
              </div>
            </div>

            <div className="flex items-center gap-4 shrink-0">
              <div className="hidden md:flex items-center gap-2 text-xs text-slate-600">
                <span className="font-medium text-slate-800">{session.full_name}</span>
                <span aria-hidden="true">·</span>
                <span>{ROLE_LABELS[session.role]}</span>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Keluar</span>
              </button>
            </div>
          </header>

          {/* Content Container */}
          <main className="flex-1 p-4 sm:p-8 max-w-[1200px] w-full mx-auto">
            {!session.isDemo && dataError && (
              <div className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 flex items-center justify-between gap-4">
                <span>Gagal memuat data Supabase: {dataError}</span>
                <button
                  type="button"
                  onClick={() => refreshLiveData()}
                  className="px-3 py-1 rounded-md bg-white border border-red-200 font-medium text-red-700 hover:bg-red-100 whitespace-nowrap"
                >
                  Muat Ulang
                </button>
              </div>
            )}
            {subtitle && (
              <p className="mb-6 text-sm text-slate-600">{subtitle}</p>
            )}
            {children}
          </main>
        </div>
      </div>

      {/* Non-blocking Toasts */}
      {toasts.length > 0 && (
        <div className="no-print fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm shadow-sm bg-white ${
                toast.tone === 'error'
                  ? 'border-red-200 text-red-800'
                  : toast.tone === 'success'
                    ? 'border-emerald-200 text-emerald-800'
                    : 'border-slate-200 text-slate-800'
              }`}
            >
              <span>{toast.message}</span>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="text-slate-400 hover:text-slate-600"
                aria-label="Tutup notifikasi"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
