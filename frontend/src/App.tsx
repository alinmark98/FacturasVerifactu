import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuthStore } from './store/authStore'
import SessionInitializer from './components/auth/SessionInitializer'
import AppShell from './components/layout/AppShell'
import LoginPage from './pages/auth/LoginPage'
import RegisterPage from './pages/auth/RegisterPage'
import DashboardPage from './pages/dashboard/DashboardPage'
import InvoiceListPage from './pages/invoices/InvoiceListPage'
import InvoiceCreatePage from './pages/invoices/InvoiceCreatePage'
import InvoiceDetailPage from './pages/invoices/InvoiceDetailPage'
import CounterpartyListPage from './pages/counterparties/CounterpartyListPage'
import VeriFactuLedgerPage from './pages/verifactu/VeriFactuLedgerPage'
import TenantSettingsPage from './pages/settings/TenantSettingsPage'
import QuoteListPage from './pages/quotes/QuoteListPage'
import QuoteCreatePage from './pages/quotes/QuoteCreatePage'
import QuoteDetailPage from './pages/quotes/QuoteDetailPage'
import QuoteEditPage from './pages/quotes/QuoteEditPage'

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  return isAuthenticated ? <>{children}</> : <Navigate to="/login" replace />
}

export default function App() {
  return (
    <SessionInitializer>
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      <Route
        path="/"
        element={
          <ProtectedRoute>
            <AppShell />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="invoices" element={<InvoiceListPage />} />
        <Route path="invoices/new" element={<InvoiceCreatePage />} />
        <Route path="invoices/:id" element={<InvoiceDetailPage />} />
        <Route path="quotes" element={<QuoteListPage />} />
        <Route path="quotes/new" element={<QuoteCreatePage />} />
        <Route path="quotes/:id" element={<QuoteDetailPage />} />
        <Route path="quotes/:id/edit" element={<QuoteEditPage />} />
        <Route path="counterparties" element={<CounterpartyListPage />} />
        <Route path="verifactu" element={<VeriFactuLedgerPage />} />
        <Route path="settings" element={<TenantSettingsPage />} />
      </Route>
    </Routes>
    </SessionInitializer>
  )
}
