import React from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import { EduCoreProvider, useEduCore } from './context/EduCoreContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { isRouteAllowedForRole, ROLE_DASHBOARD_HOME } from './lib/rbac';
import { LoginPage } from './pages/LoginPage';
import {
  AdminAsetPage,
  AdminMasterDataPage,
} from './pages/admin/AdminMasterDataPage';
import {
  GuruPresensiPage,
  ReadOnlyPresensiPage,
} from './pages/attendance/PresensiPages';
import {
  AdminInvoiceVerifyPage,
  AdminKeuanganPage,
  PublicVerifyPage,
  WaliKuitansiPage,
  WaliTagihanPage,
} from './pages/finance/KeuanganPages';
import { GuruCbtPage, SiswaCbtPage } from './pages/cbt/CbtPages';
import {
  AdminTiketSarprasPage,
  BkTiketPage,
  SubmitTicketPage,
} from './pages/tickets/TicketPages';
import { KepsekDashboardPage } from './pages/kepsek/KepsekPages';

function RoleGuard({ children }: { children: React.ReactNode }) {
  const { session, authReady } = useEduCore();
  const location = useLocation();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
        Memuat sesi EduCore SIM...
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
  if (!authReady) return null;
  if (!session) return <Navigate to="/login" replace />;
  return <Navigate to={ROLE_DASHBOARD_HOME[session.role]} replace />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <EduCoreProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<RootRedirect />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/verify/:receipt_code" element={<PublicVerifyPage />} />

          {/* Super Admin / TU */}
          <Route
            path="/dashboard/admin"
            element={
              <RoleGuard>
                <AdminMasterDataPage />
              </RoleGuard>
            }
          />
          <Route
            path="/dashboard/admin/keuangan"
            element={
              <RoleGuard>
                <AdminKeuanganPage />
              </RoleGuard>
            }
          />
          <Route
            path="/dashboard/admin/keuangan/:invoiceId"
            element={
              <RoleGuard>
                <AdminInvoiceVerifyPage />
              </RoleGuard>
            }
          />
          <Route
            path="/dashboard/admin/tiket-sarpras"
            element={
              <RoleGuard>
                <AdminTiketSarprasPage />
              </RoleGuard>
            }
          />
          <Route
            path="/dashboard/admin/aset"
            element={
              <RoleGuard>
                <AdminAsetPage />
              </RoleGuard>
            }
          />

          {/* Guru */}
          <Route
            path="/dashboard/guru"
            element={<Navigate to="/dashboard/guru/presensi" replace />}
          />
          <Route
            path="/dashboard/guru/presensi"
            element={
              <RoleGuard>
                <GuruPresensiPage />
              </RoleGuard>
            }
          />
          <Route
            path="/dashboard/guru/cbt"
            element={
              <RoleGuard>
                <GuruCbtPage />
              </RoleGuard>
            }
          />
          <Route
            path="/dashboard/guru/tiket"
            element={
              <RoleGuard>
                <SubmitTicketPage />
              </RoleGuard>
            }
          />

          {/* Guru BK */}
          <Route
            path="/dashboard/bk"
            element={<Navigate to="/dashboard/bk/tiket" replace />}
          />
          <Route
            path="/dashboard/bk/tiket"
            element={
              <RoleGuard>
                <BkTiketPage />
              </RoleGuard>
            }
          />

          {/* Siswa */}
          <Route
            path="/dashboard/siswa"
            element={<Navigate to="/dashboard/siswa/presensi" replace />}
          />
          <Route
            path="/dashboard/siswa/presensi"
            element={
              <RoleGuard>
                <ReadOnlyPresensiPage mode="siswa" />
              </RoleGuard>
            }
          />
          <Route
            path="/dashboard/siswa/cbt"
            element={
              <RoleGuard>
                <SiswaCbtPage />
              </RoleGuard>
            }
          />
          <Route
            path="/dashboard/siswa/tiket"
            element={
              <RoleGuard>
                <SubmitTicketPage />
              </RoleGuard>
            }
          />

          {/* Wali Murid */}
          <Route
            path="/dashboard/wali"
            element={<Navigate to="/dashboard/wali/presensi" replace />}
          />
          <Route
            path="/dashboard/wali/presensi"
            element={
              <RoleGuard>
                <ReadOnlyPresensiPage mode="wali" />
              </RoleGuard>
            }
          />
          <Route
            path="/dashboard/wali/tagihan"
            element={
              <RoleGuard>
                <WaliTagihanPage />
              </RoleGuard>
            }
          />
          <Route
            path="/dashboard/wali/tagihan/:invoiceId/kuitansi"
            element={
              <RoleGuard>
                <WaliKuitansiPage />
              </RoleGuard>
            }
          />

          {/* Kepala Sekolah */}
          <Route
            path="/dashboard/kepsek"
            element={
              <RoleGuard>
                <KepsekDashboardPage />
              </RoleGuard>
            }
          />
          <Route
            path="/dashboard/kepsek/briefing"
            element={
              <RoleGuard>
                <KepsekDashboardPage />
              </RoleGuard>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </EduCoreProvider>
    </ErrorBoundary>
  );
}
