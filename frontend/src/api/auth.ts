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

// ── Google OAuth types ────────────────────────────────────────────────────────

/** Discriminated union — discriminate on `status`. */
export type GoogleSignInResponse =
  | {
      status: 'OK'
      accessToken: string
      user: AuthUser
      /** true when Google was auto-linked to an existing email/password account */
      linked: boolean
      pendingToken: null
      email: null
      name: null
    }
  | {
      status: 'REGISTRATION_REQUIRED'
      accessToken: null
      user: null
      linked: false
      /** Short-lived signed token (15 min) — send to POST /auth/google/complete */
      pendingToken: string
      email: string
      name: string
    }

export interface CompleteGoogleRegistrationRequest {
  pendingToken: string
  taxId: string
  name: string
  tradeName?: string
  phone?: string
  address?: string
  postalCode?: string
  city?: string
  provinceCode?: string
  /** RGPD Art. 7 */
  acceptsPrivacyPolicy: boolean
}

// ── API client ────────────────────────────────────────────────────────────────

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

  // ── Google OAuth ──────────────────────────────────────────────────────────

  /**
   * Verifies the Google ID token on the backend.
   * Returns either a full session (status="OK") or a pending registration
   * token (status="REGISTRATION_REQUIRED") for new users.
   */
  googleSignIn: async (idToken: string): Promise<GoogleSignInResponse> => {
    const { data } = await apiClient.post<GoogleSignInResponse>('/auth/google', { idToken })
    return data
  },

  /**
   * Completes the Google registration flow for brand-new users.
   * Requires the pendingToken from googleSignIn() plus company fiscal data.
   */
  completeGoogleRegistration: async (
    payload: CompleteGoogleRegistrationRequest,
  ): Promise<AuthResponse> => {
    const { data } = await apiClient.post<AuthResponse>(
      '/auth/google/complete',
      payload,
    )
    return data
  },

  // ── Email verification ────────────────────────────────────────────────────

  /** Confirms the user's email with the single-use token from the verification email. */
  verifyEmail: async (token: string): Promise<{ message: string }> => {
    const { data } = await apiClient.post<{ message: string }>('/auth/verify-email', { token })
    return data
  },

  /**
   * Requests a new verification email if the account is not yet confirmed.
   * Always resolves — server never reveals if the email exists (anti-enumeration).
   */
  resendVerification: async (email: string): Promise<{ message: string }> => {
    const { data } = await apiClient.post<{ message: string }>('/auth/resend-verification', { email })
    return data
  },

  /**
   * Accepts a team invitation, sets the user's password, and returns full auth tokens.
   * The token comes from the invite link (/accept-invite?token=...).
   */
  acceptInvite: async (
    token: string,
    password: string,
    confirmPassword: string,
  ): Promise<AuthResponse> => {
    const { data } = await apiClient.post<AuthResponse>('/auth/accept-invite', {
      token,
      password,
      confirmPassword,
    })
    return data
  },

  // ── MFA / TOTP ────────────────────────────────────────────────────────────

  mfaSetup: async (): Promise<{ secret: string; otpauthUri: string }> => {
    const { data } = await apiClient.post('/auth/mfa/setup')
    return data
  },

  mfaVerifySetup: async (code: string): Promise<void> => {
    await apiClient.post('/auth/mfa/verify-setup', { code })
  },

  mfaDisable: async (code: string): Promise<void> => {
    await apiClient.post('/auth/mfa/disable', { code })
  },
}
