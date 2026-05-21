import { useEffect, useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Icon } from '../../components/ui/Icon'
import { useAuthStore } from '../../store/authStore'
import { authApi } from '../../api/auth'
import { taxIdSchema, optionalPostalCodeSchema, optionalPhoneSchema } from '../../utils/validators'

const schema = z.object({
  taxId:        taxIdSchema,
  name:         z.string().min(1, 'Obligatorio').max(200, 'Máximo 200 caracteres'),
  tradeName:    z.string().optional(),
  phone:        optionalPhoneSchema,
  address:      z.string().optional(),
  postalCode:   optionalPostalCodeSchema,
  city:         z.string().optional(),
  provinceCode: z.string().optional(),
  // RGPD Art. 7 — consentimiento explícito obligatorio
  acceptsPrivacyPolicy: z.literal(true, {
    errorMap: () => ({ message: 'Debes aceptar la política de privacidad para continuar.' }),
  }),
})

type FormValues = z.infer<typeof schema>

/**
 * Shown after a first-time Google sign-in.
 * The pending token (short-lived, 15 min) and pre-filled name/email come from
 * sessionStorage — set by GoogleSignInButton before navigating here.
 * We clear sessionStorage immediately on mount to avoid stale data.
 */
export default function CompleteRegistrationPage() {
  const navigate = useNavigate()
  const login    = useAuthStore((s) => s.login)
  const [apiError, setApiError] = useState<string | null>(null)

  // ── Read + clear pending data from sessionStorage ─────────────────────────
  const [pendingToken] = useState(() => {
    const t = sessionStorage.getItem('google_pending_token') ?? ''
    sessionStorage.removeItem('google_pending_token')
    return t
  })
  const [prefillEmail] = useState(() => {
    const e = sessionStorage.getItem('google_pending_email') ?? ''
    sessionStorage.removeItem('google_pending_email')
    return e
  })
  const [prefillName] = useState(() => {
    const n = sessionStorage.getItem('google_pending_name') ?? ''
    sessionStorage.removeItem('google_pending_name')
    return n
  })

  // If someone navigates here directly (no pending token), send them to register
  useEffect(() => {
    if (!pendingToken) navigate('/register', { replace: true })
  }, [pendingToken, navigate])

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: prefillName || undefined,
    },
  })

  const onSubmit = async (values: FormValues) => {
    setApiError(null)
    try {
      const res = await authApi.completeGoogleRegistration({
        pendingToken,
        taxId:               values.taxId,
        name:                values.name,
        tradeName:           values.tradeName    || undefined,
        phone:               values.phone        || undefined,
        address:             values.address      || undefined,
        postalCode:          values.postalCode   || undefined,
        city:                values.city         || undefined,
        provinceCode:        values.provinceCode || undefined,
        acceptsPrivacyPolicy: true,
      })
      login(res.user, res.accessToken)
      navigate('/dashboard', { replace: true })
    } catch (err: any) {
      const msg = err?.response?.data?.error

      // Expired pending token — send back to sign-in
      if (err?.response?.status === 400 && msg?.includes('expirado')) {
        setApiError(msg)
        setTimeout(() => navigate('/login', { replace: true }), 3000)
        return
      }

      setApiError(msg ?? 'Error al crear la cuenta. Inténtalo de nuevo.')
    }
  }

  if (!pendingToken) return null  // redirecting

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

      <main className="w-full max-w-[460px] flex flex-col items-center space-y-8">
        {/* Branding */}
        <div className="flex flex-col items-center text-center space-y-4">
          <div className="w-[52px] h-[52px] bg-primary rounded-xl flex items-center justify-center shadow-[0_10px_25px_-5px_rgba(0,74,198,0.3)]">
            <Icon name="bolt" size={30} className="text-white" />
          </div>
          <div className="space-y-1">
            <h1 className="text-[26px] font-semibold tracking-tight text-on-surface">Datos de empresa</h1>
            <p className="text-on-surface-variant text-sm font-medium">
              Un último paso para activar tu cuenta
            </p>
          </div>
        </div>

        {/* Google identity banner */}
        <div className="w-full flex items-center gap-3 px-4 py-3 rounded-xl bg-surface-container border border-outline-variant/10">
          <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
            {/* Google logo */}
            <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden>
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
            </svg>
          </div>
          <div className="min-w-0">
            <p className="text-[12px] font-semibold text-on-surface truncate">
              Cuenta de Google verificada
            </p>
            <p className="text-[11px] text-on-surface-variant truncate">{prefillEmail}</p>
          </div>
          <Icon name="verified" size={18} className="text-primary ml-auto flex-shrink-0" />
        </div>

        {/* Card */}
        <section className="w-full bg-surface-container-lowest rounded-2xl p-8 border border-outline-variant/10 shadow-[0_8px_32px_rgba(0,74,198,0.04)]">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant px-1">
                  NIF / CIF <span className="text-error">*</span>
                </label>
                <input
                  placeholder="B12345678"
                  className="w-full px-3.5 py-2.5 bg-surface-container-lowest border border-outline-variant/30 rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all placeholder:text-outline/50 text-on-surface text-sm"
                  {...register('taxId')}
                />
                {errors.taxId && <p className="text-[12px] text-error px-1">{errors.taxId.message}</p>}
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant px-1">Teléfono</label>
                <input
                  type="tel"
                  placeholder="+34 900 000 000"
                  className="w-full px-3.5 py-2.5 bg-surface-container-lowest border border-outline-variant/30 rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all placeholder:text-outline/50 text-on-surface text-sm"
                  {...register('phone')}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant px-1">
                Razón social <span className="text-error">*</span>
              </label>
              <input
                placeholder="Mi Empresa S.L."
                className="w-full px-3.5 py-2.5 bg-surface-container-lowest border border-outline-variant/30 rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all placeholder:text-outline/50 text-on-surface text-sm"
                {...register('name')}
              />
              {errors.name && <p className="text-[12px] text-error px-1">{errors.name.message}</p>}
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant px-1">Nombre comercial</label>
              <input
                placeholder="Mi Empresa (opcional)"
                className="w-full px-3.5 py-2.5 bg-surface-container-lowest border border-outline-variant/30 rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all placeholder:text-outline/50 text-on-surface text-sm"
                {...register('tradeName')}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant px-1">Dirección fiscal</label>
              <input
                placeholder="Calle Mayor, 1"
                className="w-full px-3.5 py-2.5 bg-surface-container-lowest border border-outline-variant/30 rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all placeholder:text-outline/50 text-on-surface text-sm"
                {...register('address')}
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant px-1">CP</label>
                <input
                  placeholder="28001"
                  className="w-full px-3.5 py-2.5 bg-surface-container-lowest border border-outline-variant/30 rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all placeholder:text-outline/50 text-on-surface text-sm"
                  {...register('postalCode')}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant px-1">Ciudad</label>
                <input
                  placeholder="Madrid"
                  className="w-full px-3.5 py-2.5 bg-surface-container-lowest border border-outline-variant/30 rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all placeholder:text-outline/50 text-on-surface text-sm"
                  {...register('city')}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant px-1">Provincia</label>
                <input
                  placeholder="MA"
                  className="w-full px-3.5 py-2.5 bg-surface-container-lowest border border-outline-variant/30 rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all placeholder:text-outline/50 text-on-surface text-sm"
                  {...register('provinceCode')}
                />
              </div>
            </div>

            {/* RGPD Art. 7 — Consentimiento explícito */}
            <div className="flex items-start gap-3 pt-1">
              <input
                type="checkbox"
                id="acceptsPrivacyPolicy"
                className="mt-0.5 h-4 w-4 rounded border-outline-variant/40 text-primary focus:ring-primary/30 cursor-pointer"
                {...register('acceptsPrivacyPolicy')}
              />
              <label htmlFor="acceptsPrivacyPolicy" className="text-[12px] text-on-surface-variant leading-relaxed cursor-pointer">
                He leído y acepto la{' '}
                <a href="/privacy" target="_blank" rel="noopener noreferrer" className="text-primary font-semibold hover:underline">
                  política de privacidad
                </a>
                {' '}y los{' '}
                <a href="/terms" target="_blank" rel="noopener noreferrer" className="text-primary font-semibold hover:underline">
                  términos de uso
                </a>
                . (RGPD Art. 7 — consentimiento)
              </label>
            </div>
            {errors.acceptsPrivacyPolicy && (
              <p className="text-[12px] text-error px-1">{errors.acceptsPrivacyPolicy.message}</p>
            )}

            {apiError && (
              <p className="text-[13px] text-error bg-error-container rounded-xl px-3.5 py-2.5">{apiError}</p>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full bg-primary hover:brightness-110 text-white font-semibold py-3.5 rounded-full transition-all duration-200 active:scale-[0.98] shadow-sm mt-2 text-sm disabled:opacity-60"
            >
              {isSubmitting ? 'Creando cuenta...' : 'Activar cuenta'}
            </button>
          </form>
        </section>

        <p className="text-[13px] text-on-surface-variant">
          ¿Prefieres usar email y contraseña?{' '}
          <Link to="/register" className="font-semibold text-primary hover:underline">
            Registro clásico
          </Link>
        </p>

        <footer className="text-center">
          <p className="text-[11px] font-medium text-on-surface-variant/70 tracking-tight">
            Conforme al Real Decreto 1007/2023 · VeriFactu
          </p>
        </footer>
      </main>
    </div>
  )
}
