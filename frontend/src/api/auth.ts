import { apiClient } from './client'
import type { AuthUser } from '../store/authStore'

export interface LoginRequest {
  email: string
  password: string
}

export interface RegisterRequest {
  email: string
  password: string
  taxId: string
  name: string
  tradeName?: string
  phone?: string
  address?: string
  postalCode?: string
  city?: string
  provinceCode?: string
  /** RGPD Art. 7 — consentimiento explícito. Debe ser true para registrarse. */
  acceptsPrivacyPolicy: boolean
}

export interface AuthResponse {
  accessToken: string
  user: AuthUser
}

export const authApi = {
  login: async (payload: LoginRequest): Promise<AuthResponse> => {
    const { data } = await apiClient.post<AuthResponse>('/auth/login', payload)
    return data
  },

  register: async (payload: RegisterRequest): Promise<AuthResponse> => {
    const { data } = await apiClient.post<AuthResponse>('/auth/register', payload)
    return data
  },

  // Silent refresh — sends the HttpOnly cookie automatically.
  // Returns the new access token, or throws if the session has expired.
  refresh: async (): Promise<AuthResponse> => {
    const { data } = await apiClient.post<AuthResponse>('/auth/refresh')
    return data
  },

  // Invalidates the refresh token on the server and clears the cookie.
  logout: async (): Promise<void> => {
    await apiClient.post('/auth/logout')
  },

  // Requests a password-reset email. Always resolves (server never reveals if email exists).
  forgotPassword: async (email: string): Promise<void> => {
    await apiClient.post('/auth/forgot-password', { email })
  },

  // Validates the one-time token and sets the new password.
  resetPassword: async (
    token: string,
    newPassword: string,
    confirmPassword: string,
  ): Promise<void> => {
    await apiClient.post('/auth/reset-password', { token, newPassword, confirmPassword })
  },
}
