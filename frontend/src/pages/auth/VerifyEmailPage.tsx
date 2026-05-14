import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams, useLocation, Link } from 'react-router-dom'
import { Icon } from '../../components/ui/Icon'
import { authApi } from '../../api/auth'
import { useAuthStore } from '../../store/authStore'

type State = 'verifying' | 'success' | 'error' | 'no-token' | 'check-inbox'

export default function VerifyEmailPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const token = searchParams.get('token') ?? ''

  const routerState = location.state as { justRegistered?: boolean; email?: string } | null
  const justRegistered = routerState?.justRegistered === true
  const registeredEmail = routerState?.email ?? ''

  const [state, setState] = useState<State>(
    token ? 'verifying' : justRegistered ? 'check-inbox' : 'no-token'
  )
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  // Update the in-memory user so the banner disappears immediately after verification
  const user = useAuthStore((s) => s.user)
  const login = useAuthStore((s) => s.login)
  const accessToken = useAuthStore((s) => s.accessToken)

  useEffect(() => {
    if (!token) return

    authApi
      .verifyEmail(token)
      .then(() => {
        // Patch the stored user so the "unverified" banner disappears without a full re-login
        if (user && accessToken) {
          login({ ...user, emailConfirmed: true }, accessToken)
        }
        setState('success')
        setTimeout(() => navigate('/dashboard', { replace: true }), 3000)
      })
      .catch((err: any) => {
        const msg = err?.response?.data?.error
        setErrorMsg(msg ?? 'El enlace de verificación no es válido o ha expirado.')
        setState('error')
      })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center p-6 antialiased text-on-surface relative overflow-hidden"
      style={{ backgroundColor: '#F5F5F7' }}
    >
      {/* Decorative background */}
      <div className="fixed inset-0 -z-10 overflow-hidden pointer-events-none">
        <div className="absolute -top-[10%] -right-[10%] w-[40%] h-[40%] rounded-full bg-[#004ac6]/5 blur-[120px]" />
        <div className="absolute -bottom-[10%] -left-[10%] w-[40%] h-[40%] rounded-full bg-secondary-container/10 blur-[120px]" />
      </div>

      <main className="w-full max-w-[420px] flex flex-col items-center space-y-8">
        {/* Branding */}
        <div className="flex flex-col items-center text-center space-y-4">
          <div className="w-[52px] h-[52px] bg-primary rounded-xl flex items-center justify-center shadow-[0_10px_25px_-5px_rgba(0,74,198,0.3)]">
            <Icon name="bolt" size={30} className="text-white" />
          </div>
        </div>

        <section className="w-full bg-surface-container-lowest rounded-2xl p-8 border border-outline-variant/10 shadow-[0_8px_32px_rgba(0,74,198,0.04)]">

          {/* ── Verifying (loading) ───────────────────────────────────── */}
          {state === 'verifying' && (
            <div className="flex flex-col items-center text-center space-y-5">
              <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center">
                <span className="w-7 h-7 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              </div>
              <div className="space-y-1">
                <h1 className="text-base font-semibold text-on-surface">Verificando tu email...</h1>
                <p className="text-sm text-on-surface-variant">Un momento, por favor.</p>
              </div>
            </div>
          )}

          {/* ── Success ───────────────────────────────────────────────── */}
          {state === 'success' && (
            <div className="flex flex-col items-center text-center space-y-5">
              <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center">
                <Icon name="check_circle" size={28} className="text-primary" />
              </div>
              <div className="space-y-2">
                <h1 className="text-base font-semibold text-on-surface">Email verificado</h1>
                <p className="text-sm text-on-surface-variant leading-relaxed">
                  Tu dirección de email ha sido confirmada correctamente.
                  Serás redirigido al panel en unos segundos...
                </p>
              </div>
              <Link
                to="/dashboard"
                className="w-full text-center bg-primary hover:brightness-110 text-white font-semibold py-3.5 rounded-full transition-all duration-200 text-sm"
              >
                Ir al panel
              </Link>
            </div>
          )}

          {/* ── Invalid / expired token ───────────────────────────────── */}
          {state === 'error' && (
            <div className="flex flex-col items-center text-center space-y-5">
              <div className="w-14 h-14 rounded-full bg-error/10 flex items-center justify-center">
                <Icon name="error" size={28} className="text-error" />
              </div>
              <div className="space-y-2">
                <h1 className="text-base font-semibold text-on-surface">Enlace no válido</h1>
                <p className="text-sm text-on-surface-variant leading-relaxed">
                  {errorMsg ?? 'El enlace de verificación no es válido o ha expirado.'}
                </p>
              </div>
              <ResendVerificationInline />
            </div>
          )}

          {/* ── Just registered — check your inbox ───────────────────── */}
          {state === 'check-inbox' && (
            <div className="flex flex-col items-center text-center space-y-5">
              <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center">
                <Icon name="mark_email_unread" size={28} className="text-primary" />
              </div>
              <div className="space-y-2">
                <h1 className="text-base font-semibold text-on-surface">Revisa tu bandeja de entrada</h1>
                <p className="text-sm text-on-surface-variant leading-relaxed">
                  Te hemos enviado un enlace de confirmación a{' '}
                  {registeredEmail
                    ? <span className="font-medium text-on-surface">{registeredEmail}</span>
                    : 'tu email'}.
                  {' '}Haz clic en él para activar tu cuenta.
                </p>
                <p className="text-xs text-on-surface-variant">
                  ¿No lo ves? Revisa la carpeta de spam.
                </p>
              </div>
              <button
                onClick={() => navigate('/dashboard', { replace: true })}
                className="w-full bg-primary hover:brightness-110 text-white font-semibold py-3.5 rounded-full transition-all duration-200 text-sm"
              >
                Ir al panel
              </button>
              <ResendVerificationInline initialEmail={registeredEmail} />
            </div>
          )}

          {/* ── No token in URL ───────────────────────────────────────── */}
          {state === 'no-token' && (
            <div className="flex flex-col items-center text-center space-y-5">
              <div className="w-14 h-14 rounded-full bg-error/10 flex items-center justify-center">
                <Icon name="link_off" size={28} className="text-error" />
              </div>
              <div className="space-y-2">
                <h1 className="text-base font-semibold text-on-surface">Enlace incompleto</h1>
                <p className="text-sm text-on-surface-variant leading-relaxed">
                  Este enlace no contiene un token de verificación.
                  Usa el enlace del email que te enviamos al registrarte.
                </p>
              </div>
              <ResendVerificationInline />
            </div>
          )}

        </section>
      </main>
    </div>
  )
}

// ── Inline resend form ────────────────────────────────────────────────────────

function ResendVerificationInline({ initialEmail = '' }: { initialEmail?: string }) {
  const [email, setEmail] = useState(initialEmail)
  const [sent, setSent] = useState(false)
  const [sending, setSending] = useState(false)

  const handleResend = async () => {
    if (!email.trim()) return
    setSending(true)
    try {
      await authApi.resendVerification(email.trim())
      setSent(true)
    } finally {
      setSending(false)
    }
  }

  if (sent) {
    return (
      <p className="text-sm text-on-surface-variant bg-surface-container rounded-xl px-4 py-3 w-full text-center">
        Si tu cuenta existe y no está verificada, recibirás un nuevo enlace en los próximos minutos.
        Revisa también la carpeta de spam.
      </p>
    )
  }

  return (
    <div className="w-full space-y-3">
      <p className="text-xs text-on-surface-variant text-center">
        ¿Quieres recibir un nuevo enlace?
      </p>
      <input
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="tu@email.com"
        className="w-full px-4 py-3 bg-surface-container-lowest border border-outline-variant/30 rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all placeholder:text-outline/50 text-on-surface text-sm"
      />
      <button
        onClick={handleResend}
        disabled={sending || !email.trim()}
        className="w-full bg-primary hover:brightness-110 text-white font-semibold py-3 rounded-full transition-all duration-200 text-sm disabled:opacity-60"
      >
        {sending ? 'Enviando...' : 'Reenviar enlace de verificación'}
      </button>
    </div>
  )
}
