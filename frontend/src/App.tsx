import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuthStore, isSuperAdmin } from './store/authStore'
import SessionInitializer from './components/auth/SessionInitializer'
import AppShell from './components/layout/AppShell'
import { ErrorBoundary } from './components/ui/ErrorBoundary'
import { ToastProvider } from './components/ui/Toast'
import CookieBanner from './components/ui/CookieBanner'

// ── Eagerly loaded (tiny, on the critical path) ───────────────────────────────
import LoginPage from './pages/auth/LoginPage'
import RegisterPage from './pages/auth/RegisterPage'
import LandingPage from './pages/landing/LandingPage'

// ── Lazily loaded pages ───────────────────────────────────────────────────────
const ForgotPasswordPage         = lazy(() => import('./pages/auth/ForgotPasswordPage'))
const ResetPasswordPage          = lazy(() => import('./pages/auth/ResetPasswordPage'))
const CompleteRegistrationPage   = lazy(() => import('./pages/auth/CompleteRegistrationPage'))
const VerifyEmailPage            = lazy(() => import('./pages/auth/VerifyEmailPage'))
const AcceptInvitePage           = lazy(() => import('./pages/auth/AcceptInvitePage'))
const DashboardPage              = lazy(() => import('./pages/dashboard/DashboardPage'))
const InvoiceListPage            = lazy(() => import('./pages/invoices/InvoiceListPage'))
const InvoiceCreatePage          = lazy(() => import('./pages/invoices/InvoiceCreatePage'))
const InvoiceDetailPage          = lazy(() => import('./pages/invoices/InvoiceDetailPage'))
const CounterpartyListPage       = lazy(() => import('./pages/counterparties/CounterpartyListPage'))
const VeriFactuLedgerPage        = lazy(() => import('./pages/verifactu/VeriFactuLedgerPage'))
const TenantSettingsPage         = lazy(() => import('./pages/settings/TenantSettingsPage'))
const AnalyticsPage              = lazy(() => import('./pages/analytics/AnalyticsPage'))
const ProductsPage               = lazy(() => import('./pages/products/ProductsPage'))
const QuoteListPage              = lazy(() => import('./pages/quotes/QuoteListPage'))
const QuoteCreatePage            = lazy(() => import('./pages/quotes/QuoteCreatePage'))
const QuoteDetailPage            = lazy(() => import('./pages/quotes/QuoteDetailPage'))
const QuoteEditPage              = lazy(() => import('./pages/quotes/QuoteEditPage'))
const QuickInvoicePage           = lazy(() => import('./pages/public/QuickInvoicePage'))
const QuickQuotePage             = lazy(() => import('./pages/public/QuickQuotePage'))
const TermsPage                  = lazy(() => import('./pages/legal/TermsPage'))
const PrivacyPage                = lazy(() => import('./pages/legal/PrivacyPage'))
const CookiesPage                = lazy(() => import('./pages/legal/CookiesPage'))
const AdminLayout                = lazy(() => import('./pages/admin/AdminLayout'))
const AdminDashboardPage         = lazy(() => import('./pages/admin/AdminDashboardPage'))
const AdminIssuersPage           = lazy(() => import('./pages/admin/AdminIssuersPage'))
const AdminIssuerDetailPage      = lazy(() => import('./pages/admin/AdminIssuerDetailPage'))
const AdminAuditLogPage          = lazy(() => import('./pages/admin/AdminAuditLogPage'))
const AdminSecurityEventsPage    = lazy(() => import('./pages/admin/AdminSecurityEventsPage'))

function PageLoader() {
  return (
    <div className="flex items-center justify-center min-h-[50vh]">
      <div className="h-5 w-5 rounded-full border-2 border-primary border-t-transparent animate-spin" />
    </div>
  )
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  return isAuthenticated ? <>{children}</> : <Navigate to="/login" replace />
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user)
  if (!user) return <Navigate to="/login" replace />
  if (!isSuperAdmin(user)) return <Navigate to="/dashboard" replace />
  return <>{children}</>
}

function TenantRoute({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user)
  if (!user) return <Navigate to="/login" replace />
  if (isSuperAdmin(user)) return <Navigate to="/admin" replace />
  return <>{children}</>
}

function HomeRoute() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const user            = useAuthStore((s) => s.user)
  if (!isAuthenticated) return <LandingPage />
  if (isSuperAdmin(user)) return <Navigate to="/admin" replace />
  return <Navigate to="/dashboard" replace />
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <SessionInitializer>
          <CookieBanner />
          <Suspense fallback={<PageLoader />}>
            <Routes>
              {/* ── Home ─────────────────────────────────────────────────────── */}
              <Route path="/" element={<HomeRoute />} />

              {/* ── Public (no auth required) ──────────────────────────────── */}
              <Route path="/factura"    element={<QuickInvoicePage />} />
              <Route path="/presupuesto" element={<QuickQuotePage />} />
              <Route path="/crear"      element={<Navigate to="/factura" replace />} />

              <Route path="/login"                  element={<LoginPage />} />
              <Route path="/register"               element={<RegisterPage />} />
              <Route path="/forgot-password"        element={<ForgotPasswordPage />} />
              <Route path="/reset-password"         element={<ResetPasswordPage />} />
              <Route path="/complete-registration"  element={<CompleteRegistrationPage />} />
              <Route path="/verify-email"           element={<VerifyEmailPage />} />
              <Route path="/accept-invite"          element={<AcceptInvitePage />} />
              <Route path="/terms"                  element={<TermsPage />} />
              <Route path="/privacy"                element={<PrivacyPage />} />
              <Route path="/cookies"                element={<CookiesPage />} />

              {/* ── Admin panel (SuperAdmin only) ──────────────────────────── */}
              <Route
                path="/admin"
                element={
                  <AdminRoute>
                    <AdminLayout />
                  </AdminRoute>
                }
              >
                <Route index            element={<AdminDashboardPage />} />
                <Route path="issuers"   element={<AdminIssuersPage />} />
                <Route path="issuers/:id" element={<AdminIssuerDetailPage />} />
                <Route path="audit"     element={<AdminAuditLogPage />} />
                <Route path="security"  element={<AdminSecurityEventsPage />} />
              </Route>

              {/* ── Tenant app (regular users only) ────────────────────────── */}
              <Route
                element={
                  <TenantRoute>
                    <AppShell />
                  </TenantRoute>
                }
              >
                <Route path="dashboard"      element={<DashboardPage />} />
                <Route path="invoices"       element={<InvoiceListPage />} />
                <Route path="invoices/new"   element={<InvoiceCreatePage />} />
                <Route path="invoices/:id"   element={<InvoiceDetailPage />} />
                <Route path="quotes"         element={<QuoteListPage />} />
                <Route path="quotes/new"     element={<QuoteCreatePage />} />
                <Route path="quotes/:id"     element={<QuoteDetailPage />} />
                <Route path="quotes/:id/edit" element={<QuoteEditPage />} />
                <Route path="counterparties" element={<CounterpartyListPage />} />
                <Route path="products"       element={<ProductsPage />} />
                <Route path="analytics"      element={<AnalyticsPage />} />
                <Route path="verifactu"      element={<VeriFactuLedgerPage />} />
                <Route path="settings"       element={<TenantSettingsPage />} />
              </Route>
            </Routes>
          </Suspense>
        </SessionInitializer>
      </ToastProvider>
    </ErrorBoundary>
  )
}
