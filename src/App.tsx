import React from 'react';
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
import { LoginPage } from './pages/LoginPage';
import { StatusPage } from './pages/StatusPage';
import { PrivacyPolicyPage, TermsPage } from './pages/legal/LegalPages';

// Phase 3 Pages & Modules
import { AdminDashboardOverview, GuruDashboardOverview, BkDashboardOverview, SiswaDashboardOverview, WaliDashboardOverview } from './pages/dashboard/RoleDashboards';
import { PerpustakaanPage } from './pages/library/PerpustakaanPages';
import { EkskulPage } from './pages/extracurricular/EkskulPages';
import { AdminAsetPage } from './pages/assets/AsetPages';
import { DisiplinPage, DisiplinPrintPage } from './pages/discipline/DisiplinPages';
import { KalenderPage } from './pages/calendar/KalenderPages';
import { GuruKehadiranPage, AdminRekapGuruPage } from './pages/attendance/GuruAbsensiPages';
import { LaporanTerpaduPage } from './pages/reports/LaporanPages';
import { PengaturanSekolahPage } from './pages/admin/PengaturanSekolahPage';

import { AdminMasterDataPage } from './pages/admin/AdminMasterDataPage';
import { GuruPresensiPage, ReadOnlyPresensiPage } from './pages/attendance/PresensiPages';
import { AdminInvoiceVerifyPage, AdminKeuanganPage, PublicVerifyPage, WaliKuitansiPage, WaliTagihanPage } from './pages/finance/KeuanganPages';
import { GuruCbtHasilPage, GuruCbtPage, SiswaCbtPage } from './pages/cbt/CbtPages';
import { GuruNilaiPage, RaporPrintPage, RaporSementaraPage } from './pages/grades/NilaiPages';
import { AdminTiketSarprasPage, BkTiketPage, SubmitTicketPage } from './pages/tickets/TicketPages';
import { KepsekBriefingPrintPage, KepsekDashboardPage } from './pages/kepsek/KepsekPages';
import { AdminJadwalPage, GuruJadwalPage, ReadOnlyJadwalPage } from './pages/schedule/JadwalPages';
import { GuruMateriPage, GuruTugasPage, StudentMateriPage } from './pages/materials/MateriPages';
import { AllPengumumanPage, ManagePengumumanPage } from './pages/announcements/PengumumanPages';
import { SearchPage } from './pages/search/SearchPage';
import { AdminApiKeysPage } from './pages/admin/AdminApiKeysPage';
import { AdminWebhooksPage } from './pages/admin/AdminWebhooksPage';
import { AdminBackupPage } from './pages/admin/AdminBackupPage';
import { AdminHealthPage } from './pages/admin/AdminHealthPage';
import { DevelopersPage } from './pages/DevelopersPage';
import {
  AdminGamifikasiPage,
  SiswaGamifikasiPage,
  WaliGamifikasiPage,
} from './pages/gamification/GamificationPages';
import {
  BkWellbeingPage,
  KepsekWellbeingPage,
  SiswaWellbeingPage,
} from './pages/wellbeing/WellbeingPages';
import { AdminAnggaranPage, KepsekAnggaranPage } from './pages/budget/BudgetPages';
import { CollabDocsPage } from './pages/collab/CollabDocsPages';
import {
  AdminRiskAlertsPage,
  BkRiskAlertsPage,
  KepsekRiskAlertsPage,
  WaliRiskAlertsPage,
} from './pages/risk/RiskAlertsPages';
import { AdminCompliancePage } from './pages/compliance/CompliancePage';
import {
  AdminCertificationsPage,
  GuruPdPage,
  KepsekTeacherDevPage,
} from './pages/certifications/CertificationsPages';

function RoleGuard({ children }: { children: React.ReactNode }) {
  const { session, authReady } = useEduCore();
  const location = useLocation();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-surface-bg flex items-center justify-center text-sm text-neutral-500">
        Memuat sesi NexusCampus SIM...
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
      <div className="min-h-screen bg-surface-bg flex items-center justify-center text-sm text-neutral-500">
        Memuat NexusCampus SIM...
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

                {/* Wali Murid Dashboards & Phase 3 */}
                <Route path="/dashboard/wali" element={<RoleGuard><WaliDashboardOverview /></RoleGuard>} />
                <Route path="/dashboard/wali/jadwal" element={<RoleGuard><ReadOnlyJadwalPage mode="wali" /></RoleGuard>} />
                <Route path="/dashboard/wali/presensi" element={<RoleGuard><ReadOnlyPresensiPage mode="wali" /></RoleGuard>} />
                <Route path="/dashboard/wali/materi" element={<RoleGuard><StudentMateriPage mode="wali" /></RoleGuard>} />
                <Route path="/dashboard/wali/rapor" element={<RoleGuard><RaporSementaraPage mode="wali" /></RoleGuard>} />
                <Route path="/dashboard/wali/rapor/print" element={<RoleGuard><RaporPrintPage mode="wali" /></RoleGuard>} />
                <Route path="/dashboard/wali/disiplin" element={<RoleGuard><DisiplinPage /></RoleGuard>} />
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
            </BrowserRouter>
          </EduCoreProvider>
        </ToastProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
