import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios'
import { useAuthStore } from '../store/authStore'

export const apiClient = axios.create({
  baseURL:         import.meta.env.VITE_API_URL ?? 'https://localhost:49266/api/v1',
  timeout:         30_000,
  headers:         { 'Content-Type': 'application/json' },
  // Required for the HttpOnly refresh-token cookie to be sent on cross-origin requests
  withCredentials: true,
})

// ── Request interceptor: inject access token ─────────────────────────────────
apiClient.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

// ── Response interceptor: transparent token refresh ──────────────────────────
//
// When a 401 is received:
//   1. If a refresh is not already in progress → call /auth/refresh
//   2. If a refresh IS in progress → queue the failed request; it will be
//      retried automatically once the refresh completes
//   3. If the refresh fails → logout and redirect to /login
//
// This pattern ensures that N simultaneous expired-token failures result in
// exactly ONE refresh call, not N.

let isRefreshing = false
let pendingQueue: Array<{
  resolve: (token: string) => void
  reject:  (err: unknown) => void
}> = []

function processPendingQueue(error: unknown, token: string | null) {
  pendingQueue.forEach((p) => (error ? p.reject(error) : p.resolve(token!)))
  pendingQueue = []
}

apiClient.interceptors.response.use(
  (response) => response,

  async (error: AxiosError) => {
    const original = error.config as InternalAxiosRequestConfig & { _retry?: boolean }

    // Only intercept 401 responses that haven't already been retried.
    // Exclude /auth/refresh itself to prevent infinite loops.
    const isRefreshEndpoint = original?.url?.includes('/auth/refresh')
    if (error.response?.status !== 401 || original?._retry || isRefreshEndpoint) {
      return Promise.reject(error)
    }

    // --- Another refresh is already in progress: queue this request ---
    if (isRefreshing) {
      return new Promise<string>((resolve, reject) => {
        pendingQueue.push({ resolve, reject })
      }).then((newToken) => {
        original.headers.Authorization = `Bearer ${newToken}`
        return apiClient(original)
      })
    }

    // --- Start a refresh ---
    original._retry = true
    isRefreshing    = true

    try {
      // Dynamic import to avoid circular dependency (client ← auth ← client)
      const { authApi }       = await import('./auth')
      const { accessToken, user } = await authApi.refresh()

      useAuthStore.getState().login(user, accessToken)
      processPendingQueue(null, accessToken)

      original.headers.Authorization = `Bearer ${accessToken}`
      return apiClient(original)
    } catch (refreshError) {
      processPendingQueue(refreshError, null)
      useAuthStore.getState().logout()
      window.location.replace('/login')
      return Promise.reject(refreshError)
    } finally {
      isRefreshing = false
    }
  }
)
