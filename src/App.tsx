import React, { Suspense } from 'react';
import { lazyWithRetry } from './lib/lazyWithRetry';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { EduCoreProvider, useEduCore } from './context/EduCoreContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { isRouteAllowedForRole, ROLE_DASHBOARD_HOME } from './lib/rbac';
import { DashboardLayout } from './components/DashboardLayout';
import { LandingPage } from './pages/LandingPage';

const LoginPage = lazyWithRetry(
  () => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })),
  'LoginPage'
);
const StatusPage = lazyWithRetry(
  () => import('./pages/StatusPage').then((m) => ({ default: m.StatusPage })),
  'StatusPage'
);
const PrivacyPolicyPage = lazyWithRetry(
  () => import('./pages/legal/LegalPages').then((m) => ({ default: m.PrivacyPolicyPage })),
  'PrivacyPolicyPage'
);
const TermsPage = lazyWithRetry(
  () => import('./pages/legal/LegalPages').then((m) => ({ default: m.TermsPage })),
  'TermsPage'
);

// Phase 3 Pages & Modules (lazy-loaded for < 500 kB main chunk)
const AdminDashboardOverview = lazyWithRetry(
  () => import('./pages/dashboard/RoleDashboards').then((m) => ({ default: m.AdminDashboardOverview })),
  'AdminDashboardOverview'
);
const GuruDashboardOverview = lazyWithRetry(
  () => import('./pages/dashboard/RoleDashboards').then((m) => ({ default: m.GuruDashboardOverview })),
  'GuruDashboardOverview'
);
const BkDashboardOverview = lazyWithRetry(
  () => import('./pages/dashboard/RoleDashboards').then((m) => ({ default: m.BkDashboardOverview })),
  'BkDashboardOverview'
);
const SiswaDashboardOverview = lazyWithRetry(
  () => import('./pages/dashboard/RoleDashboards').then((m) => ({ default: m.SiswaDashboardOverview })),
  'SiswaDashboardOverview'
);
const WaliDashboardOverview = lazyWithRetry(
  () => import('./pages/dashboard/RoleDashboards').then((m) => ({ default: m.WaliDashboardOverview })),
  'WaliDashboardOverview'
);
const PerpustakaanPage = lazyWithRetry(
  () => import('./pages/library/PerpustakaanPages').then((m) => ({ default: m.PerpustakaanPage })),
  'PerpustakaanPage'
);
const EkskulPage = lazyWithRetry(
  () => import('./pages/extracurricular/EkskulPages').then((m) => ({ default: m.EkskulPage })),
  'EkskulPage'
);
const AdminAsetPage = lazyWithRetry(
  () => import('./pages/assets/AsetPages').then((m) => ({ default: m.AdminAsetPage })),
  'AdminAsetPage'
);
const DisiplinPage = lazyWithRetry(
  () => import('./pages/discipline/DisiplinPages').then((m) => ({ default: m.DisiplinPage })),
  'DisiplinPage'
);
const DisiplinPrintPage = lazyWithRetry(
  () => import('./pages/discipline/DisiplinPages').then((m) => ({ default: m.DisiplinPrintPage })),
  'DisiplinPrintPage'
);
const KalenderPage = lazyWithRetry(
  () => import('./pages/calendar/KalenderPages').then((m) => ({ default: m.KalenderPage })),
  'KalenderPage'
);
const GuruKehadiranPage = lazyWithRetry(
  () => import('./pages/attendance/GuruAbsensiPages').then((m) => ({ default: m.GuruKehadiranPage })),
  'GuruKehadiranPage'
);
const AdminRekapGuruPage = lazyWithRetry(
  () => import('./pages/attendance/GuruAbsensiPages').then((m) => ({ default: m.AdminRekapGuruPage })),
  'AdminRekapGuruPage'
);
const LaporanTerpaduPage = lazyWithRetry(
  () => import('./pages/reports/LaporanPages').then((m) => ({ default: m.LaporanTerpaduPage })),
  'LaporanTerpaduPage'
);
const PengaturanSekolahPage = lazyWithRetry(
  () => import('./pages/admin/PengaturanSekolahPage').then((m) => ({ default: m.PengaturanSekolahPage })),
  'PengaturanSekolahPage'
);

const AdminMasterDataPage = lazyWithRetry(
  () => import('./pages/admin/AdminMasterDataPage').then((m) => ({ default: m.AdminMasterDataPage })),
  'AdminMasterDataPage'
);
const GuruPresensiPage = lazyWithRetry(
  () => import('./pages/attendance/PresensiPages').then((m) => ({ default: m.GuruPresensiPage })),
  'GuruPresensiPage'
);
const ReadOnlyPresensiPage = lazyWithRetry(
  () => import('./pages/attendance/PresensiPages').then((m) => ({ default: m.ReadOnlyPresensiPage })),
  'ReadOnlyPresensiPage'
);
const AdminInvoiceVerifyPage = lazyWithRetry(
  () => import('./pages/finance/KeuanganPages').then((m) => ({ default: m.AdminInvoiceVerifyPage })),
  'AdminInvoiceVerifyPage'
);
const AdminKeuanganPage = lazyWithRetry(
  () => import('./pages/finance/KeuanganPages').then((m) => ({ default: m.AdminKeuanganPage })),
  'AdminKeuanganPage'
);
const PublicVerifyPage = lazyWithRetry(
  () => import('./pages/finance/KeuanganPages').then((m) => ({ default: m.PublicVerifyPage })),
  'PublicVerifyPage'
);
const WaliKuitansiPage = lazyWithRetry(
  () => import('./pages/finance/KeuanganPages').then((m) => ({ default: m.WaliKuitansiPage })),
  'WaliKuitansiPage'
);
const WaliTagihanPage = lazyWithRetry(
  () => import('./pages/finance/KeuanganPages').then((m) => ({ default: m.WaliTagihanPage })),
  'WaliTagihanPage'
);
const GuruCbtHasilPage = lazyWithRetry(
  () => import('./pages/cbt/CbtPages').then((m) => ({ default: m.GuruCbtHasilPage })),
  'GuruCbtHasilPage'
);
const GuruCbtPage = lazyWithRetry(
  () => import('./pages/cbt/CbtPages').then((m) => ({ default: m.GuruCbtPage })),
  'GuruCbtPage'
);
const SiswaCbtPage = lazyWithRetry(
  () => import('./pages/cbt/CbtPages').then((m) => ({ default: m.SiswaCbtPage })),
  'SiswaCbtPage'
);
const GuruNilaiPage = lazyWithRetry(
  () => import('./pages/grades/NilaiPages').then((m) => ({ default: m.GuruNilaiPage })),
  'GuruNilaiPage'
);
const RaporPrintPage = lazyWithRetry(
  () => import('./pages/grades/NilaiPages').then((m) => ({ default: m.RaporPrintPage })),
  'RaporPrintPage'
);
const RaporSementaraPage = lazyWithRetry(
  () => import('./pages/grades/NilaiPages').then((m) => ({ default: m.RaporSementaraPage })),
  'RaporSementaraPage'
);
const AdminTiketSarprasPage = lazyWithRetry(
  () => import('./pages/tickets/TicketPages').then((m) => ({ default: m.AdminTiketSarprasPage })),
  'AdminTiketSarprasPage'
);
const BkTiketPage = lazyWithRetry(
  () => import('./pages/tickets/TicketPages').then((m) => ({ default: m.BkTiketPage })),
  'BkTiketPage'
);
const SubmitTicketPage = lazyWithRetry(
  () => import('./pages/tickets/TicketPages').then((m) => ({ default: m.SubmitTicketPage })),
  'SubmitTicketPage'
);
const KepsekBriefingPrintPage = lazyWithRetry(
  () => import('./pages/kepsek/KepsekPages').then((m) => ({ default: m.KepsekBriefingPrintPage })),
  'KepsekBriefingPrintPage'
);
const KepsekDashboardPage = lazyWithRetry(
  () => import('./pages/kepsek/KepsekPages').then((m) => ({ default: m.KepsekDashboardPage })),
  'KepsekDashboardPage'
);
const AdminJadwalPage = lazyWithRetry(
  () => import('./pages/schedule/JadwalPages').then((m) => ({ default: m.AdminJadwalPage })),
  'AdminJadwalPage'
);
const GuruJadwalPage = lazyWithRetry(
  () => import('./pages/schedule/JadwalPages').then((m) => ({ default: m.GuruJadwalPage })),
  'GuruJadwalPage'
);
const ReadOnlyJadwalPage = lazyWithRetry(
  () => import('./pages/schedule/JadwalPages').then((m) => ({ default: m.ReadOnlyJadwalPage })),
  'ReadOnlyJadwalPage'
);
const GuruMateriPage = lazyWithRetry(
  () => import('./pages/materials/MateriPages').then((m) => ({ default: m.GuruMateriPage })),
  'GuruMateriPage'
);
const GuruTugasPage = lazyWithRetry(
  () => import('./pages/materials/MateriPages').then((m) => ({ default: m.GuruTugasPage })),
  'GuruTugasPage'
);
const StudentMateriPage = lazyWithRetry(
  () => import('./pages/materials/MateriPages').then((m) => ({ default: m.StudentMateriPage })),
  'StudentMateriPage'
);
const AllPengumumanPage = lazyWithRetry(
  () => import('./pages/announcements/PengumumanPages').then((m) => ({ default: m.AllPengumumanPage })),
  'AllPengumumanPage'
);
const ManagePengumumanPage = lazyWithRetry(
  () => import('./pages/announcements/PengumumanPages').then((m) => ({ default: m.ManagePengumumanPage })),
  'ManagePengumumanPage'
);
const SearchPage = lazyWithRetry(
  () => import('./pages/search/SearchPage').then((m) => ({ default: m.SearchPage })),
  'SearchPage'
);
const AdminApiKeysPage = lazyWithRetry(
  () => import('./pages/admin/AdminApiKeysPage').then((m) => ({ default: m.AdminApiKeysPage })),
  'AdminApiKeysPage'
);
const AdminWebhooksPage = lazyWithRetry(
  () => import('./pages/admin/AdminWebhooksPage').then((m) => ({ default: m.AdminWebhooksPage })),
  'AdminWebhooksPage'
);
const AdminBackupPage = lazyWithRetry(
  () => import('./pages/admin/AdminBackupPage').then((m) => ({ default: m.AdminBackupPage })),
  'AdminBackupPage'
);
const AdminHealthPage = lazyWithRetry(
  () => import('./pages/admin/AdminHealthPage').then((m) => ({ default: m.AdminHealthPage })),
  'AdminHealthPage'
);
const DevelopersPage = lazyWithRetry(
  () => import('./pages/DevelopersPage').then((m) => ({ default: m.DevelopersPage })),
  'DevelopersPage'
);
const AdminGamifikasiPage = lazyWithRetry(
  () => import('./pages/gamification/GamificationPages').then((m) => ({ default: m.AdminGamifikasiPage })),
  'AdminGamifikasiPage'
);
const SiswaGamifikasiPage = lazyWithRetry(
  () => import('./pages/gamification/GamificationPages').then((m) => ({ default: m.SiswaGamifikasiPage })),
  'SiswaGamifikasiPage'
);
const WaliGamifikasiPage = lazyWithRetry(
  () => import('./pages/gamification/GamificationPages').then((m) => ({ default: m.WaliGamifikasiPage })),
  'WaliGamifikasiPage'
);
const BkWellbeingPage = lazyWithRetry(
  () => import('./pages/wellbeing/WellbeingPages').then((m) => ({ default: m.BkWellbeingPage })),
  'BkWellbeingPage'
);
const KepsekWellbeingPage = lazyWithRetry(
  () => import('./pages/wellbeing/WellbeingPages').then((m) => ({ default: m.KepsekWellbeingPage })),
  'KepsekWellbeingPage'
);
const SiswaWellbeingPage = lazyWithRetry(
  () => import('./pages/wellbeing/WellbeingPages').then((m) => ({ default: m.SiswaWellbeingPage })),
  'SiswaWellbeingPage'
);
const KartuPelajarPage = lazyWithRetry(
  () => import('./pages/siswa/KartuPelajarPage').then((m) => ({ default: m.KartuPelajarPage })),
  'KartuPelajarPage'
);
const AdminAnggaranPage = lazyWithRetry(
  () => import('./pages/budget/BudgetPages').then((m) => ({ default: m.AdminAnggaranPage })),
  'AdminAnggaranPage'
);
const KepsekAnggaranPage = lazyWithRetry(
  () => import('./pages/budget/BudgetPages').then((m) => ({ default: m.KepsekAnggaranPage })),
  'KepsekAnggaranPage'
);
const CollabDocsPage = lazyWithRetry(
  () => import('./pages/collab/CollabDocsPages').then((m) => ({ default: m.CollabDocsPage })),
  'CollabDocsPage'
);
const AdminRiskAlertsPage = lazyWithRetry(
  () => import('./pages/risk/RiskAlertsPages').then((m) => ({ default: m.AdminRiskAlertsPage })),
  'AdminRiskAlertsPage'
);
const BkRiskAlertsPage = lazyWithRetry(
  () => import('./pages/risk/RiskAlertsPages').then((m) => ({ default: m.BkRiskAlertsPage })),
  'BkRiskAlertsPage'
);
const KepsekRiskAlertsPage = lazyWithRetry(
  () => import('./pages/risk/RiskAlertsPages').then((m) => ({ default: m.KepsekRiskAlertsPage })),
  'KepsekRiskAlertsPage'
);
const WaliRiskAlertsPage = lazyWithRetry(
  () => import('./pages/risk/RiskAlertsPages').then((m) => ({ default: m.WaliRiskAlertsPage })),
  'WaliRiskAlertsPage'
);
const AdminCompliancePage = lazyWithRetry(
  () => import('./pages/compliance/CompliancePage').then((m) => ({ default: m.AdminCompliancePage })),
  'AdminCompliancePage'
);
const AdminCertificationsPage = lazyWithRetry(
  () => import('./pages/certifications/CertificationsPages').then((m) => ({ default: m.AdminCertificationsPage })),
  'AdminCertificationsPage'
);
const GuruPdPage = lazyWithRetry(
  () => import('./pages/certifications/CertificationsPages').then((m) => ({ default: m.GuruPdPage })),
  'GuruPdPage'
);
const KepsekTeacherDevPage = lazyWithRetry(
  () => import('./pages/certifications/CertificationsPages').then((m) => ({ default: m.KepsekTeacherDevPage })),
  'KepsekTeacherDevPage'
);

function RoleGuard({ children }: { children: React.ReactNode }) {
  const { session, authReady } = useEduCore();
  const location = useLocation();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-surface-bg flex items-center justify-center text-sm text-neutral-500 dark:text-neutral-400">
        Memuat sesi SakuSekolah...
      </div>
    );
  }

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  if (!isRouteAllowedForRole(location.pathname, session.role)) {
    return <Navigate to={ROLE_DASHBOARD_HOME[session.role]} replace />;
  }

  return <>{children}</>;
}

function RootRedirect() {
  const { session, authReady } = useEduCore();
  if (!authReady) {
    return (
      <div className="min-h-screen bg-surface-bg flex items-center justify-center text-sm text-neutral-500 dark:text-neutral-400">
        Memuat SakuSekolah...
      </div>
    );
  }
  if (!session) return <LandingPage />;
  return <Navigate to={ROLE_DASHBOARD_HOME[session.role]} replace />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          <EduCoreProvider>
            <BrowserRouter>
              <Suspense
                fallback={
                  <div className="min-h-screen bg-surface-bg flex items-center justify-center text-sm text-neutral-500 dark:text-neutral-400">
                    Memuat halaman SakuSekolah...
                  </div>
                }
              >
              <Routes>
                <Route path="/" element={<RootRedirect />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/status" element={<StatusPage />} />
                <Route path="/verify/:receipt_code" element={<PublicVerifyPage />} />
                <Route path="/developers" element={<DevelopersPage />} />
                <Route path="/privasi" element={<PrivacyPolicyPage />} />
                <Route path="/syarat" element={<TermsPage />} />
                <Route
                  path="/search"
                  element={
                    <RoleGuard>
                      <SearchPage />
                    </RoleGuard>
                  }
                />
                <Route
                  path="/pengumuman"
                  element={
                    <RoleGuard>
                      <AllPengumumanPage />
                    </RoleGuard>
                  }
                />

                {/* Super Admin / TU Dashboards & Phase 3 */}
                <Route path="/dashboard/admin" element={<RoleGuard><AdminDashboardOverview /></RoleGuard>} />
                <Route path="/dashboard/admin/master" element={<RoleGuard><AdminMasterDataPage /></RoleGuard>} />
                <Route path="/dashboard/admin/jadwal" element={<RoleGuard><AdminJadwalPage /></RoleGuard>} />
                <Route path="/dashboard/admin/kalender" element={<RoleGuard><KalenderPage /></RoleGuard>} />
                <Route path="/dashboard/admin/perpustakaan" element={<RoleGuard><PerpustakaanPage /></RoleGuard>} />
                <Route path="/dashboard/admin/ekstrakurikuler" element={<RoleGuard><EkskulPage /></RoleGuard>} />
                <Route path="/dashboard/admin/disiplin" element={<RoleGuard><DisiplinPage /></RoleGuard>} />
                <Route path="/dashboard/admin/disiplin/:studentId/print" element={<RoleGuard><DisiplinPrintPage /></RoleGuard>} />
                <Route path="/dashboard/admin/keuangan" element={<RoleGuard><AdminKeuanganPage /></RoleGuard>} />
                <Route path="/dashboard/admin/keuangan/:invoiceId" element={<RoleGuard><AdminInvoiceVerifyPage /></RoleGuard>} />
                <Route path="/dashboard/admin/kehadiran-guru" element={<RoleGuard><AdminRekapGuruPage /></RoleGuard>} />
                <Route path="/dashboard/admin/tiket-sarpras" element={<RoleGuard><AdminTiketSarprasPage /></RoleGuard>} />
                <Route path="/dashboard/admin/aset" element={<RoleGuard><AdminAsetPage /></RoleGuard>} />
                <Route path="/dashboard/admin/laporan" element={<RoleGuard><LaporanTerpaduPage /></RoleGuard>} />
                <Route path="/dashboard/admin/pengumuman" element={<RoleGuard><ManagePengumumanPage /></RoleGuard>} />
                <Route path="/dashboard/admin/api-keys" element={<RoleGuard><AdminApiKeysPage /></RoleGuard>} />
                <Route path="/dashboard/admin/webhooks" element={<RoleGuard><AdminWebhooksPage /></RoleGuard>} />
                <Route path="/dashboard/admin/backup" element={<RoleGuard><AdminBackupPage /></RoleGuard>} />
                <Route path="/dashboard/admin/health" element={<RoleGuard><AdminHealthPage /></RoleGuard>} />
                <Route path="/dashboard/admin/pengaturan" element={<RoleGuard><PengaturanSekolahPage /></RoleGuard>} />
                <Route path="/dashboard/admin/gamifikasi" element={<RoleGuard><AdminGamifikasiPage /></RoleGuard>} />
                <Route path="/dashboard/admin/anggaran" element={<RoleGuard><AdminAnggaranPage /></RoleGuard>} />
                <Route path="/dashboard/admin/dokumen" element={<RoleGuard><CollabDocsPage /></RoleGuard>} />
                <Route path="/dashboard/admin/risk" element={<RoleGuard><AdminRiskAlertsPage /></RoleGuard>} />
                <Route path="/dashboard/admin/compliance" element={<RoleGuard><AdminCompliancePage /></RoleGuard>} />
                <Route path="/dashboard/admin/certifications" element={<RoleGuard><AdminCertificationsPage /></RoleGuard>} />

                {/* Guru Dashboards & Phase 3 */}
                <Route path="/dashboard/guru" element={<RoleGuard><GuruDashboardOverview /></RoleGuard>} />
                <Route path="/dashboard/guru/kehadiran" element={<RoleGuard><GuruKehadiranPage /></RoleGuard>} />
                <Route path="/dashboard/guru/jadwal" element={<RoleGuard><GuruJadwalPage /></RoleGuard>} />
                <Route path="/dashboard/guru/presensi" element={<RoleGuard><GuruPresensiPage /></RoleGuard>} />
                <Route path="/dashboard/guru/materi" element={<RoleGuard><GuruMateriPage /></RoleGuard>} />
                <Route path="/dashboard/guru/materi/:materialId/tugas" element={<RoleGuard><GuruTugasPage /></RoleGuard>} />
                <Route path="/dashboard/guru/nilai" element={<RoleGuard><GuruNilaiPage /></RoleGuard>} />
                <Route path="/dashboard/guru/cbt" element={<RoleGuard><GuruCbtPage /></RoleGuard>} />
                <Route path="/dashboard/guru/cbt/:examId/hasil" element={<RoleGuard><GuruCbtHasilPage /></RoleGuard>} />
                <Route path="/dashboard/guru/ekstrakurikuler" element={<RoleGuard><EkskulPage /></RoleGuard>} />
                <Route path="/dashboard/guru/perpustakaan" element={<RoleGuard><PerpustakaanPage /></RoleGuard>} />
                <Route path="/dashboard/guru/kalender" element={<RoleGuard><KalenderPage /></RoleGuard>} />
                <Route path="/dashboard/guru/tiket" element={<RoleGuard><SubmitTicketPage /></RoleGuard>} />
                <Route path="/dashboard/guru/dokumen" element={<RoleGuard><CollabDocsPage /></RoleGuard>} />
                <Route path="/dashboard/guru/pd" element={<RoleGuard><GuruPdPage /></RoleGuard>} />

                {/* Guru BK Dashboards & Phase 3 */}
                <Route path="/dashboard/bk" element={<RoleGuard><BkDashboardOverview /></RoleGuard>} />
                <Route path="/dashboard/bk/tiket" element={<RoleGuard><BkTiketPage /></RoleGuard>} />
                <Route path="/dashboard/bk/risk" element={<RoleGuard><BkRiskAlertsPage /></RoleGuard>} />
                <Route path="/dashboard/bk/disiplin" element={<RoleGuard><DisiplinPage /></RoleGuard>} />
                <Route path="/dashboard/bk/disiplin/:studentId/print" element={<RoleGuard><DisiplinPrintPage /></RoleGuard>} />
                <Route path="/dashboard/bk/kalender" element={<RoleGuard><KalenderPage /></RoleGuard>} />
                <Route path="/dashboard/bk/wellbeing" element={<RoleGuard><BkWellbeingPage /></RoleGuard>} />
                <Route path="/dashboard/bk/dokumen" element={<RoleGuard><CollabDocsPage /></RoleGuard>} />
                <Route path="/dashboard/bk/pd" element={<RoleGuard><GuruPdPage /></RoleGuard>} />

                {/* Siswa Dashboards & Phase 3 */}
                <Route path="/dashboard/siswa" element={<RoleGuard><SiswaDashboardOverview /></RoleGuard>} />
                <Route path="/dashboard/siswa/jadwal" element={<RoleGuard><ReadOnlyJadwalPage mode="siswa" /></RoleGuard>} />
                <Route path="/dashboard/siswa/presensi" element={<RoleGuard><ReadOnlyPresensiPage mode="siswa" /></RoleGuard>} />
                <Route path="/dashboard/siswa/materi" element={<RoleGuard><StudentMateriPage mode="siswa" /></RoleGuard>} />
                <Route path="/dashboard/siswa/rapor" element={<RoleGuard><RaporSementaraPage mode="siswa" /></RoleGuard>} />
                <Route path="/dashboard/siswa/rapor/print" element={<RoleGuard><RaporPrintPage mode="siswa" /></RoleGuard>} />
                <Route path="/dashboard/siswa/cbt" element={<RoleGuard><SiswaCbtPage /></RoleGuard>} />
                <Route path="/dashboard/siswa/perpustakaan" element={<RoleGuard><PerpustakaanPage /></RoleGuard>} />
                <Route path="/dashboard/siswa/ekstrakurikuler" element={<RoleGuard><EkskulPage /></RoleGuard>} />
                <Route path="/dashboard/siswa/disiplin" element={<RoleGuard><DisiplinPage /></RoleGuard>} />
                <Route path="/dashboard/siswa/kalender" element={<RoleGuard><KalenderPage /></RoleGuard>} />
                <Route path="/dashboard/siswa/tiket" element={<RoleGuard><SubmitTicketPage /></RoleGuard>} />
                <Route path="/dashboard/siswa/gamifikasi" element={<RoleGuard><SiswaGamifikasiPage /></RoleGuard>} />
                <Route path="/dashboard/siswa/wellbeing" element={<RoleGuard><SiswaWellbeingPage /></RoleGuard>} />
                <Route path="/dashboard/siswa/kartu-pelajar" element={<RoleGuard><KartuPelajarPage /></RoleGuard>} />

                {/* Wali Murid Dashboards & Phase 3 */}
                <Route path="/dashboard/wali" element={<RoleGuard><WaliDashboardOverview /></RoleGuard>} />
                <Route path="/dashboard/wali/jadwal" element={<RoleGuard><ReadOnlyJadwalPage mode="wali" /></RoleGuard>} />
                <Route path="/dashboard/wali/presensi" element={<RoleGuard><ReadOnlyPresensiPage mode="wali" /></RoleGuard>} />
                <Route path="/dashboard/wali/materi" element={<RoleGuard><StudentMateriPage mode="wali" /></RoleGuard>} />
                <Route path="/dashboard/wali/rapor" element={<RoleGuard><RaporSementaraPage mode="wali" /></RoleGuard>} />
                <Route path="/dashboard/wali/rapor/print" element={<RoleGuard><RaporPrintPage mode="wali" /></RoleGuard>} />
                <Route path="/dashboard/wali/disiplin" element={<RoleGuard><DisiplinPage /></RoleGuard>} />
                <Route path="/dashboard/wali/tiket" element={<RoleGuard><SubmitTicketPage /></RoleGuard>} />
                <Route path="/dashboard/wali/tagihan" element={<RoleGuard><WaliTagihanPage /></RoleGuard>} />
                <Route path="/dashboard/wali/tagihan/:invoiceId/kuitansi" element={<RoleGuard><WaliKuitansiPage /></RoleGuard>} />
                <Route path="/dashboard/wali/perpustakaan" element={<RoleGuard><PerpustakaanPage /></RoleGuard>} />
                <Route path="/dashboard/wali/kalender" element={<RoleGuard><KalenderPage /></RoleGuard>} />
                <Route path="/dashboard/wali/gamifikasi" element={<RoleGuard><WaliGamifikasiPage /></RoleGuard>} />
                <Route path="/dashboard/wali/risk" element={<RoleGuard><WaliRiskAlertsPage /></RoleGuard>} />

                {/* Kepala Sekolah Dashboards & Phase 3 */}
                <Route path="/dashboard/kepsek" element={<RoleGuard><KepsekDashboardPage /></RoleGuard>} />
                <Route path="/dashboard/kepsek/briefing" element={<RoleGuard><KepsekDashboardPage /></RoleGuard>} />
                <Route path="/dashboard/kepsek/briefing/:briefingId/print" element={<RoleGuard><KepsekBriefingPrintPage /></RoleGuard>} />
                <Route path="/dashboard/kepsek/laporan" element={<RoleGuard><LaporanTerpaduPage /></RoleGuard>} />
                <Route path="/dashboard/kepsek/kehadiran-guru" element={<RoleGuard><AdminRekapGuruPage /></RoleGuard>} />
                <Route path="/dashboard/kepsek/disiplin" element={<RoleGuard><DisiplinPage /></RoleGuard>} />
                <Route path="/dashboard/kepsek/kalender" element={<RoleGuard><KalenderPage /></RoleGuard>} />
                <Route path="/dashboard/kepsek/pengumuman" element={<RoleGuard><ManagePengumumanPage /></RoleGuard>} />
                <Route path="/dashboard/kepsek/wellbeing" element={<RoleGuard><KepsekWellbeingPage /></RoleGuard>} />
                <Route path="/dashboard/kepsek/anggaran" element={<RoleGuard><KepsekAnggaranPage /></RoleGuard>} />
                <Route path="/dashboard/kepsek/dokumen" element={<RoleGuard><CollabDocsPage /></RoleGuard>} />
                <Route path="/dashboard/kepsek/risk" element={<RoleGuard><KepsekRiskAlertsPage /></RoleGuard>} />
                <Route path="/dashboard/kepsek/teacher-development" element={<RoleGuard><KepsekTeacherDevPage /></RoleGuard>} />

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
              </Suspense>
            </BrowserRouter>
          </EduCoreProvider>
        </ToastProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
