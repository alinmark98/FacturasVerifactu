import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuthStore, isSuperAdmin } from './store/authStore'
import SessionInitializer from './components/auth/SessionInitializer'
import AppShell from './components/layout/AppShell'
import LoginPage from './pages/auth/LoginPage'
import RegisterPage from './pages/auth/RegisterPage'
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage'
import ResetPasswordPage from './pages/auth/ResetPasswordPage'
import CompleteRegistrationPage from './pages/auth/CompleteRegistrationPage'
import VerifyEmailPage from './pages/auth/VerifyEmailPage'
import AcceptInvitePage from './pages/auth/AcceptInvitePage'
import DashboardPage from './pages/dashboard/DashboardPage'
import InvoiceListPage from './pages/invoices/InvoiceListPage'
import InvoiceCreatePage from './pages/invoices/InvoiceCreatePage'
import InvoiceDetailPage from './pages/invoices/InvoiceDetailPage'
import CounterpartyListPage from './pages/counterparties/CounterpartyListPage'
import VeriFactuLedgerPage from './pages/verifactu/VeriFactuLedgerPage'
import TenantSettingsPage from './pages/settings/TenantSettingsPage'
import AnalyticsPage from './pages/analytics/AnalyticsPage'
import ProductsPage from './pages/products/ProductsPage'
import QuoteListPage from './pages/quotes/QuoteListPage'
import QuoteCreatePage from './pages/quotes/QuoteCreatePage'
import QuoteDetailPage from './pages/quotes/QuoteDetailPage'
import QuoteEditPage from './pages/quotes/QuoteEditPage'
import QuickInvoicePage from './pages/public/QuickInvoicePage'
import LandingPage from './pages/landing/LandingPage'
import TermsPage from './pages/legal/TermsPage'
import PrivacyPage from './pages/legal/PrivacyPage'
import CookiesPage from './pages/legal/CookiesPage'
import CookieBanner from './components/ui/CookieBanner'
import AdminLayout from './pages/admin/AdminLayout'
import AdminDashboardPage from './pages/admin/AdminDashboardPage'
import AdminIssuersPage from './pages/admin/AdminIssuersPage'
import AdminIssuerDetailPage from './pages/admin/AdminIssuerDetailPage'
import AdminAuditLogPage from './pages/admin/AdminAuditLogPage'
import AdminSecurityEventsPage from './pages/admin/AdminSecurityEventsPage'

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  return isAuthenticated ? <>{children}</> : <Navigate to="/login" replace />
}

/** Blocks regular tenants from the admin area. SuperAdmins cannot access the tenant UI. */
function AdminRoute({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user)
  if (!user) return <Navigate to="/login" replace />
  if (!isSuperAdmin(user)) return <Navigate to="/dashboard" replace />
  return <>{children}</>
}

/** Prevents SuperAdmins from accessing the regular tenant UI. */
function TenantRoute({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user)
  if (!user) return <Navigate to="/login" replace />
  if (isSuperAdmin(user)) return <Navigate to="/admin" replace />
  return <>{children}</>
}

/** Landing for unauthenticated users; dashboard redirect for authenticated ones. */
function HomeRoute() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const user            = useAuthStore((s) => s.user)
  if (!isAuthenticated) return <LandingPage />
  if (isSuperAdmin(user)) return <Navigate to="/admin" replace />
  return <Navigate to="/dashboard" replace />
}

export default function App() {
  return (
    <SessionInitializer>
    <CookieBanner />
    <Routes>
      {/* ── Home: landing (no auth) / dashboard (auth) ───────────── */}
      <Route path="/" element={<HomeRoute />} />

      {/* ── Public (no auth required) ─────────────────────────────── */}
      <Route path="/crear" element={<QuickInvoicePage />} />

      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/complete-registration" element={<CompleteRegistrationPage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route path="/accept-invite" element={<AcceptInvitePage />} />
      <Route path="/terms" element={<TermsPage />} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="/cookies" element={<CookiesPage />} />

      {/* ── Admin panel (SuperAdmin only) ─────────────────────────── */}
      <Route
        path="/admin"
        element={
          <AdminRoute>
            <AdminLayout />
          </AdminRoute>
        }
      >
        <Route index element={<AdminDashboardPage />} />
        <Route path="issuers" element={<AdminIssuersPage />} />
        <Route path="issuers/:id" element={<AdminIssuerDetailPage />} />
        <Route path="audit" element={<AdminAuditLogPage />} />
        <Route path="security" element={<AdminSecurityEventsPage />} />
      </Route>

      {/* ── Tenant app (regular users only) ──────────────────────── */}
      <Route
        element={
          <TenantRoute>
            <AppShell />
          </TenantRoute>
        }
      >
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="invoices" element={<InvoiceListPage />} />
        <Route path="invoices/new" element={<InvoiceCreatePage />} />
        <Route path="invoices/:id" element={<InvoiceDetailPage />} />
        <Route path="quotes" element={<QuoteListPage />} />
        <Route path="quotes/new" element={<QuoteCreatePage />} />
        <Route path="quotes/:id" element={<QuoteDetailPage />} />
        <Route path="quotes/:id/edit" element={<QuoteEditPage />} />
        <Route path="counterparties" element={<CounterpartyListPage />} />
        <Route path="products" element={<ProductsPage />} />
        <Route path="analytics" element={<AnalyticsPage />} />
        <Route path="verifactu" element={<VeriFactuLedgerPage />} />
        <Route path="settings" element={<TenantSettingsPage />} />
      </Route>
    </Routes>
    </SessionInitializer>
  )
}
