import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuthStore } from './store/authStore'
import AppShell from './components/layout/AppShell'
import LoginPage from './pages/auth/LoginPage'
import DashboardPage from './pages/dashboard/DashboardPage'
import InvoiceListPage from './pages/invoices/InvoiceListPage'
import InvoiceCreatePage from './pages/invoices/InvoiceCreatePage'
import InvoiceDetailPage from './pages/invoices/InvoiceDetailPage'
import CounterpartyListPage from './pages/counterparties/CounterpartyListPage'
import VeriFactuLedgerPage from './pages/verifactu/VeriFactuLedgerPage'
import TenantSettingsPage from './pages/settings/TenantSettingsPage'

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  return isAuthenticated ? <>{children}</> : <Navigate to="/login" replace />
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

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
        <Route path="counterparties" element={<CounterpartyListPage />} />
        <Route path="verifactu" element={<VeriFactuLedgerPage />} />
        <Route path="settings" element={<TenantSettingsPage />} />
      </Route>
    </Routes>
  )
}
