import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { clearLogoCache } from '../utils/logoCache'

export interface AuthUser {
  id: string
  email: string
  tenantId: string
  tenantName: string
  roles: string[]
  emailConfirmed: boolean
  mfaEnabled?: boolean
}

export const isSuperAdmin = (user: AuthUser | null): boolean =>
  user?.roles?.includes('SuperAdmin') ?? false

interface AuthState {
  // Persisted (localStorage) — not sensitive
  user: AuthUser | null

  // In-memory only — never hits localStorage
  accessToken: string | null

  // True once the session restore attempt has completed (success or failure)
  isInitialized: boolean

  isAuthenticated: boolean

  login:          (user: AuthUser, token: string) => void
  logout:         () => void
  setToken:       (token: string) => void
  setInitialized: () => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user:            null,
      accessToken:     null,
      isInitialized:   false,
      isAuthenticated: false,

      login: (user, accessToken) =>
        set({ user, accessToken, isAuthenticated: true }),

      logout: () => {
        const issuerId = get().user?.tenantId
        if (issuerId) clearLogoCache(issuerId)
        set({ user: null, accessToken: null, isAuthenticated: false })
      },

      setToken: (accessToken) =>
        set({ accessToken, isAuthenticated: true }),

      setInitialized: () =>
        set({ isInitialized: true }),
    }),
    {
      name: 'facturas-auth',
      // Only persist user info (display name, tenant) — never the access token
      partialize: (s) => ({ user: s.user }),
    }
  )
)
