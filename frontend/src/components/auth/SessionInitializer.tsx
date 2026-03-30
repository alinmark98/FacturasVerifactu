import { useEffect } from 'react'
import { authApi } from '../../api/auth'
import { useAuthStore } from '../../store/authStore'

/**
 * Silently restores the session on app startup by calling /auth/refresh.
 * The refresh-token HttpOnly cookie is sent automatically by the browser.
 *
 * Renders nothing — it's a side-effect-only component mounted at the root.
 * Sets `isInitialized = true` once the attempt is complete (success or failure)
 * so the rest of the app knows whether to show the login page or the shell.
 */
export default function SessionInitializer({ children }: { children: React.ReactNode }) {
  const { user, login, logout, setInitialized, isInitialized } = useAuthStore()

  useEffect(() => {
    // If we have no stored user info there's nothing to restore
    if (!user) {
      setInitialized()
      return
    }

    authApi
      .refresh()
      .then(({ accessToken, user: freshUser }) => {
        // Update user info in case it changed (name, tenantName, etc.)
        login(freshUser, accessToken)
      })
      .catch(() => {
        // Refresh failed (cookie expired / revoked) — clear stored user info
        logout()
      })
      .finally(() => {
        setInitialized()
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []) // run once on mount

  // Show nothing until the session restore attempt is finished.
  // This prevents a flash of the login page for users that are still authenticated.
  if (!isInitialized) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="flex flex-col items-center gap-3 text-gray-400">
          <svg className="animate-spin h-7 w-7" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          <span className="text-[13px]">Restaurando sesión…</span>
        </div>
      </div>
    )
  }

  return <>{children}</>
}
