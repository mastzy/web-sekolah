import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Award,
  Banknote,
  BarChart3,
  BookOpen,
  Calendar,
  CalendarDays,
  ChevronDown,
  ClipboardCheck,
  Database,
  FileCheck2,
  FileEdit,
  FileSpreadsheet,
  Flag,
  GraduationCap,
  HardDriveDownload,
  HeartPulse,
  Home,
  KeyRound,
  Library,
  LogOut,
  Medal,
  Megaphone,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Scale,
  Search,
  Settings,
  ShieldAlert,
  Siren,
  Sparkles,
  Ticket,
  Trophy,
  User,
  UserCheck,
  Wallet,
  Webhook,
  Wrench,
  X,
} from 'lucide-react';
import { useEduCore } from '../context/EduCoreContext';
import {
  ROLE_DASHBOARD_HOME,
  ROLE_LABELS,
  ROLE_MENUS,
  type NavIconName,
  type RoleNavItem,
} from '../lib/rbac';
import { AnnouncementBanner } from '../pages/announcements/PengumumanPages';
import { CommandPalette } from './CommandPalette';
import { ConnectionStatusBadge } from './ConnectionStatusBadge';
import { NotificationBell } from './NotificationBell';
import { Avatar, BackButton, Breadcrumbs, Dropdown, LocaleToggle, Modal, ThemeToggle } from './ui';

const ICON_MAP: Record<NavIconName, React.ComponentType<{ className?: string }>> = {
  Home,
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
  Award,
  Calendar,
  BookOpen,
  Megaphone,
  Library,
  Trophy,
  CalendarDays,
  Settings,
  UserCheck,
  FileSpreadsheet,
  Flag,
  KeyRound,
  Webhook,
  HardDriveDownload,
  Activity,
  Medal,
  HeartPulse,
  Banknote,
  FileEdit,
  Siren,
  Scale,
  GraduationCap,
};

interface DashboardLayoutProps {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
  backTo?: string;
  backLabel?: string;
}

export function DashboardLayout({
  title,
  subtitle,
  children,
  actions,
  backTo,
  backLabel,
}: DashboardLayoutProps) {
  const { session, dataError, refreshLiveData, logout, schoolSettings } = useEduCore();
  const location = useLocation();
  const navigate = useNavigate();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const menuItems = useMemo(
    () => (session ? ROLE_MENUS[session.role] || [] : []),
    [session]
  );

  const groupedMenus = useMemo(() => {
    const groups: Array<{ name: string; items: RoleNavItem[] }> = [];
    for (const item of menuItems) {
      const groupName = item.group || 'Menu';
      let bucket = groups.find((g) => g.name === groupName);
      if (!bucket) {
        bucket = { name: groupName, items: [] };
        groups.push(bucket);
      }
      bucket.items.push(item);
    }
    return groups;
  }, [menuItems]);

  if (!session) return null;

  const homePath = ROLE_DASHBOARD_HOME[session.role];

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const checkItemActive = (item: RoleNavItem) => {
    if (location.pathname === item.path) return true;
    if (item.path === homePath) return false;
    if (item.path === '/dashboard/siswa/rapor' && location.pathname.startsWith('/dashboard/siswa/nilai')) {
      return true;
    }
    if (item.path === '/dashboard/wali/rapor' && location.pathname.startsWith('/dashboard/wali/nilai')) {
      return true;
    }
    return location.pathname.startsWith(`${item.path}/`);
  };

  const renderNavGroups = (collapsed: boolean, onNavigate?: () => void) => (
    <div className="space-y-4">
      {groupedMenus.map((group) => (
        <div key={group.name}>
          {!collapsed && (
            <p className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">
              {group.name}
            </p>
          )}
          <div className="space-y-0.5">
            {group.items.map((item) => {
              const Icon = ICON_MAP[item.iconName];
              const isActive = checkItemActive(item);
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={onNavigate}
                  title={collapsed ? item.label : undefined}
                  className={`flex items-center gap-3 px-3 py-2 rounded-xl text-[13px] font-medium transition-colors whitespace-nowrap ${
                    collapsed ? 'justify-center px-2' : ''
                  } ${
                    isActive
                      ? 'bg-primary-50 text-primary-700 dark:bg-primary-500/15 dark:text-primary-400'
                      : 'text-neutral-600 dark:text-neutral-300 hover:bg-surface-subtle hover:text-neutral-900 dark:hover:text-neutral-50'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-primary-600 dark:text-primary-400' : 'text-neutral-400'
                    }`}
                  />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );

  const dropdownItems = [
    {
      label: 'Profil Akun',
      icon: User,
      onClick: () => setProfileOpen(true),
    },
    ...(session.role === 'super_admin'
      ? [
          {
            label: 'Pengaturan Profil Sekolah',
            icon: Settings,
            onClick: () => navigate('/dashboard/admin/pengaturan'),
          },
        ]
      : []),
    {
      label: 'Status Sistem',
      icon: Activity,
      onClick: () => navigate('/status'),
    },
    {
      label: 'Keluar',
      icon: LogOut,
      danger: true,
      onClick: () => {
        void handleLogout();
      },
    },
  ];

  return (
    <div className="min-h-screen bg-surface-bg text-neutral-900 dark:text-neutral-100 flex flex-col">
      {session.isDemo && (
        <div className="no-print bg-warning-50 dark:bg-warning-500/10 border-b border-warning-200 dark:border-warning-700/40 px-4 py-1.5 text-center text-xs font-medium text-warning-800 dark:text-warning-500">
          <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-center gap-x-3 gap-y-1.5">
            <span>
              Mode Demo Aktif — perubahan hanya disimpan sementara di browser Anda
            </span>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 rounded-md border border-warning-300 dark:border-warning-600/60 bg-surface-card/80 px-2.5 py-1 text-[11px] font-semibold text-warning-900 dark:text-warning-200 hover:bg-warning-100 dark:hover:bg-warning-500/20 transition-colors whitespace-nowrap"
            >
              <LogOut className="h-3 w-3" aria-hidden="true" />
              <span>Keluar dari Mode Demo &amp; Login Live</span>
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-1 min-h-0">
        {/* Desktop & Tablet Sidebar */}
        <aside
          className={`no-print hidden md:flex md:flex-col border-r border-border-subtle bg-surface-card shrink-0 transition-all duration-200 ${
            sidebarCollapsed ? 'md:w-[72px]' : 'md:w-[260px]'
          }`}
        >
          <div
            className={`h-16 flex items-center border-b border-border-subtle ${
              sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4'
            }`}
          >
            {!sidebarCollapsed && (
              <Link to={homePath} className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary-600 text-white shrink-0 shadow-xs">
                  <GraduationCap className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <span
                    className="block font-display font-semibold tracking-tight text-sm text-neutral-900 dark:text-neutral-50 truncate"
                    title={`${schoolSettings.school_name || 'SakuSekolah'} — Satu Pintu Informasi & Layanan Sekolah`}
                  >
                    {schoolSettings.school_name || 'SakuSekolah'}
                  </span>
                  <span className="block text-[10px] text-neutral-500 dark:text-neutral-400 truncate">
                    SakuSekolah · TA {schoolSettings.active_academic_year || '2026/2027'}
                  </span>
                </div>
              </Link>
            )}
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              className="p-1.5 rounded-lg text-neutral-400 hover:bg-surface-subtle hover:text-neutral-700 dark:hover:text-neutral-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring-focus"
              aria-label={sidebarCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
              title={sidebarCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto px-2.5 py-4">
            {renderNavGroups(sidebarCollapsed)}
          </nav>

          {!sidebarCollapsed && (
            <div className="p-3.5 border-t border-border-subtle space-y-2.5">
              <ConnectionStatusBadge />
              <div className="text-xs">
                <p className="font-semibold text-neutral-800 dark:text-neutral-100 truncate" title={session.full_name}>
                  {session.full_name}
                </p>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  {ROLE_LABELS[session.role]}
                </p>
              </div>
            </div>
          )}
        </aside>

        {/* Mobile Drawer (< 768px) */}
        {mobileMenuOpen && (
          <div className="no-print fixed inset-0 z-50 flex md:hidden">
            <div
              className="fixed inset-0 bg-neutral-950/45 backdrop-blur-xs"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative w-72 max-w-[82vw] bg-surface-card border-r border-border-subtle flex flex-col z-50">
              <div className="h-16 px-4 flex items-center justify-between border-b border-border-subtle">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary-600 text-white shrink-0">
                    <GraduationCap className="h-4 w-4" />
                  </div>
                  <span className="font-display font-semibold text-sm text-neutral-900 dark:text-neutral-50 truncate">
                    {schoolSettings.school_name || 'SakuSekolah'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-2 rounded-lg text-neutral-500 dark:text-neutral-400 hover:bg-surface-subtle hover:text-neutral-900 dark:hover:text-neutral-100"
                  aria-label="Tutup menu"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="flex-1 overflow-y-auto px-3 py-4">
                {renderNavGroups(false, () => setMobileMenuOpen(false))}
              </nav>
              <div className="p-4 border-t border-border-subtle space-y-2">
                <ConnectionStatusBadge />
                <div className="text-xs">
                  <p className="font-medium text-neutral-800 dark:text-neutral-100 truncate">
                    {session.full_name}
                  </p>
                  <p className="text-neutral-500 dark:text-neutral-400">
                    {ROLE_LABELS[session.role]}
                  </p>
                </div>
              </div>
            </aside>
          </div>
        )}

        {/* Main Workspace */}
        <div className="flex-1 flex flex-col min-w-0">
          <header className="no-print sticky top-0 z-30 h-16 bg-surface-card/90 backdrop-blur-md border-b border-border-subtle px-4 sm:px-8 flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="md:hidden p-2 -ml-2 rounded-xl text-neutral-600 dark:text-neutral-300 hover:bg-surface-subtle"
                aria-label="Buka navigasi"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <Breadcrumbs
                  items={[
                    { label: ROLE_LABELS[session.role], to: homePath },
                    { label: title },
                  ]}
                />
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-border-subtle bg-surface-subtle hover:border-border-strong text-xs text-neutral-500 dark:text-neutral-300 transition-colors"
                title="Pencarian Cepat (Cmd/Ctrl + K)"
              >
                <Search className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Cari cepat...</span>
                <kbd className="hidden md:inline-block rounded border border-border-subtle bg-surface-card px-1.5 py-0.5 text-[10px] font-mono text-neutral-400">
                  ⌘K
                </kbd>
              </button>

              <LocaleToggle compact />
              <ThemeToggle />
              <NotificationBell />

              <Dropdown
                items={dropdownItems}
                trigger={
                  <span className="inline-flex items-center gap-2 rounded-xl border border-border-subtle bg-surface-card px-2 py-1 hover:bg-surface-subtle transition-colors">
                    <Avatar name={session.full_name} size="sm" />
                    <span className="hidden lg:block text-left max-w-[130px]">
                      <span className="block text-xs font-semibold text-neutral-800 dark:text-neutral-100 truncate" title={session.full_name}>
                        {session.full_name}
                      </span>
                    </span>
                    <ChevronDown className="h-3.5 w-3.5 text-neutral-400 hidden sm:block" />
                  </span>
                }
              />
            </div>
          </header>

          {/* Content Container */}
          <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1280px] w-full mx-auto">
            {!session.isDemo && dataError && (
              <div className="mb-5 rounded-xl border border-danger-200 dark:border-danger-700/50 bg-danger-50 dark:bg-danger-500/10 px-4 py-3 text-xs text-danger-800 dark:text-danger-200 flex items-center justify-between gap-4">
                <span>Gagal memuat data Supabase: {dataError}</span>
                <button
                  type="button"
                  onClick={() => refreshLiveData()}
                  className="px-3 py-1 rounded-lg bg-surface-card border border-danger-200 dark:border-danger-700/50 font-medium text-danger-700 dark:text-danger-300 hover:bg-danger-100 whitespace-nowrap"
                >
                  Muat Ulang
                </button>
              </div>
            )}

            <AnnouncementBanner />

            {backTo && (
              <div className="mb-2">
                <BackButton to={backTo} label={backLabel} />
              </div>
            )}

            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
                  {title}
                </h1>
                {subtitle && (
                  <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400 max-w-3xl">
                    {subtitle}
                  </p>
                )}
              </div>
              {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
            </div>

            <div className="space-y-6 animate-in">{children}</div>
          </main>
        </div>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />

      <Modal
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        title="Profil Akun SakuSekolah"
        description="Informasi akun aktif dan status lingkungan sesi saat ini."
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <div className="flex items-center gap-3.5">
            <Avatar name={session.full_name} size="lg" />
            <div>
              <p className="font-semibold text-neutral-900 dark:text-neutral-50">
                {session.full_name}
              </p>
              <p className="text-xs text-primary-600 dark:text-primary-400 font-medium">
                {ROLE_LABELS[session.role]}
              </p>
            </div>
          </div>
          <dl className="rounded-xl border border-border-subtle bg-surface-subtle p-3.5 space-y-2 text-xs">
            <div className="flex justify-between gap-4">
              <dt className="text-neutral-500 dark:text-neutral-400">Mode Sesi</dt>
              <dd className="font-semibold text-neutral-900 dark:text-neutral-100">
                {session.isDemo ? 'Mode Demo 1-Klik' : 'Live Supabase Auth'}
              </dd>
            </div>
            {session.nisn && (
              <div className="flex justify-between gap-4">
                <dt className="text-neutral-500 dark:text-neutral-400">NISN</dt>
                <dd className="font-mono tabular-nums">{session.nisn}</dd>
              </div>
            )}
            {session.nip && (
              <div className="flex justify-between gap-4">
                <dt className="text-neutral-500 dark:text-neutral-400">NIP</dt>
                <dd className="font-mono tabular-nums">{session.nip}</dd>
              </div>
            )}
            <div className="flex justify-between gap-4">
              <dt className="text-neutral-500 dark:text-neutral-400">Sekolah</dt>
              <dd className="font-medium text-right">{schoolSettings.school_name || 'SakuSekolah'}</dd>
            </div>
          </dl>
        </div>
      </Modal>
    </div>
  );
}
