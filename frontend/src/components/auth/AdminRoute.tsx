import { Navigate } from 'react-router-dom'
import { useAuthStore, isSuperAdmin } from '../../store/authStore'

/**
 * Route guard that allows access only to authenticated SuperAdmin users.
 * - Unauthenticated → /login
 * - Authenticated but not SuperAdmin → /dashboard (silent redirect, no 403 page exposed)
 */
export default function AdminRoute({ children }: { children: React.ReactNode }) {
  const user            = useAuthStore((s) => s.user)
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)

  if (!isAuthenticated) return <Navigate to="/login" replace />
  if (!isSuperAdmin(user)) return <Navigate to="/dashboard" replace />

  return <>{children}</>
}
