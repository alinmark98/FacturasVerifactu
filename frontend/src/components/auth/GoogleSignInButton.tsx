import { useState } from 'react'
import { GoogleLogin, type CredentialResponse } from '@react-oauth/google'
import { authApi } from '../../api/auth'
import { useAuthStore, isSuperAdmin } from '../../store/authStore'
import { useNavigate } from 'react-router-dom'

interface Props {
  onLinked?: () => void        // called when Google was auto-linked to existing account
  onError?: (msg: string) => void
}

/**
 * Drop-in "Continuar con Google" block.
 *
 * Handles the full sign-in / auto-link / pending-registration flow:
 *  - Renders Google's official One Tap / Sign-in button (iframe, trusted UX)
 *  - On success, calls POST /auth/google
 *  - If status=OK → stores tokens and navigates to dashboard
 *  - If status=OK + linked → also fires onLinked() so the parent can show a toast
 *  - If status=REGISTRATION_REQUIRED → stashes the pendingToken in sessionStorage
 *    and navigates to /complete-registration
 */
export default function GoogleSignInButton({ onLinked, onError }: Props) {
  const navigate  = useNavigate()
  const login     = useAuthStore((s) => s.login)
  const [loading, setLoading] = useState(false)

  const handleSuccess = async (credentialResponse: CredentialResponse) => {
    const idToken = credentialResponse.credential
    if (!idToken) {
      onError?.('No se pudo obtener el token de Google.')
      return
    }

    setLoading(true)
    try {
      const res = await authApi.googleSignIn(idToken)

      if (res.status === 'OK') {
        login(res.user!, res.accessToken!)
        if (res.linked) onLinked?.()
        navigate(isSuperAdmin(res.user!) ? '/admin' : '/dashboard', { replace: true })
        return
      }

      if (res.status === 'REGISTRATION_REQUIRED') {
        // Stash the pending token in sessionStorage (not URL — it's a short-lived secret).
        // CompleteRegistrationPage reads it on mount and clears it immediately.
        sessionStorage.setItem('google_pending_token', res.pendingToken!)
        sessionStorage.setItem('google_pending_email', res.email!)
        sessionStorage.setItem('google_pending_name',  res.name ?? '')
        navigate('/complete-registration', { replace: true })
        return
      }

      onError?.('Respuesta inesperada del servidor.')
    } catch (err: any) {
      const msg = err?.response?.data?.error ?? 'Error al iniciar sesión con Google.'
      onError?.(msg)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      className={`transition-opacity ${loading ? 'opacity-50 pointer-events-none' : ''}`}
      aria-busy={loading}
    >
      <GoogleLogin
        onSuccess={handleSuccess}
        onError={() => onError?.('No se pudo completar el inicio de sesión con Google.')}
        width="368"
        text="continue_with"
        shape="rectangular"
        size="large"
        logo_alignment="center"
      />
    </div>
  )
}
