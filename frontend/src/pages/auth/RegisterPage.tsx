import { useState } from 'react'
import { useNavigate, Link, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Icon } from '../../components/ui/Icon'
import { useAuthStore } from '../../store/authStore'
import { authApi } from '../../api/auth'
import GoogleSignInButton from '../../components/auth/GoogleSignInButton'

const schema = z.object({
  email:        z.string().email('Email no válido'),
  password:     z.string().min(12, 'Mínimo 12 caracteres'),
  confirmPassword: z.string(),
  taxId:        z.string().length(9, 'El NIF/CIF debe tener 9 caracteres'),
  name:         z.string().min(1, 'Obligatorio'),
  tradeName:    z.string().optional(),
  phone:        z.string().optional(),
  address:      z.string().optional(),
  postalCode:   z.string().optional(),
  city:         z.string().optional(),
  provinceCode: z.string().optional(),
  // RGPD Art. 7 — consentimiento explícito obligatorio
  acceptsPrivacyPolicy: z.literal(true, {
    errorMap: () => ({ message: 'Debes aceptar la política de privacidad para continuar.' })
  }),
}).refine((d) => d.password === d.confirmPassword, {
  message: 'Las contraseñas no coinciden',
  path: ['confirmPassword'],
})

type FormValues = z.infer<typeof schema>

export default function RegisterPage() {
  const navigate       = useNavigate()
  const login          = useAuthStore((s) => s.login)
  const [searchParams] = useSearchParams()
  const [apiError, setApiError]     = useState<string | null>(null)
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm]   = useState(false)

  // Pre-fill from guest funnel: /register?name=...&taxId=...&email=...
  const fromFunnel = {
    name:  searchParams.get('name')  ?? '',
    taxId: searchParams.get('taxId') ?? '',
    email: searchParams.get('email') ?? '',
  }
  const hasFunnelData = !!(fromFunnel.name || fromFunnel.taxId || fromFunnel.email)

  // Start on step 2 if company data already arrived from funnel
  const [step, setStep] = useState<1 | 2>(hasFunnelData ? 2 : 1)

  const {
    register,
    handleSubmit,
    trigger,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name:  fromFunnel.name,
      taxId: fromFunnel.taxId,
      email: fromFunnel.email,
    },
  })

  const goToStep2 = async () => {
    const ok = await trigger(['email', 'password', 'confirmPassword', 'acceptsPrivacyPolicy'])
    if (ok) setStep(2)
  }

  const onSubmit = async (values: FormValues) => {
    setApiError(null)
    try {
      const res = await authApi.register({
        email:               values.email,
        password:            values.password,
        taxId:               values.taxId,
        name:                values.name,
        tradeName:           values.tradeName || undefined,
        phone:               values.phone     || undefined,
        address:             values.address   || undefined,
        postalCode:          values.postalCode || undefined,
        city:                values.city      || undefined,
        provinceCode:        values.provinceCode || undefined,
        acceptsPrivacyPolicy: true,
      })
      login(res.user, res.accessToken)
      navigate('/verify-email', { replace: true, state: { justRegistered: true, email: values.email } })
    } catch (err: any) {
      const msg = err?.response?.data?.error
      setApiError(msg ?? 'Error al crear la cuenta. Inténtalo de nuevo.')
    }
  }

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
            <h1 className="text-[26px] font-semibold tracking-tight text-on-surface">Crear cuenta</h1>
            <p className="text-on-surface-variant text-sm font-medium">
              {hasFunnelData ? 'Tus datos de emisor están pre-rellenados' : 'Empieza a facturar en minutos'}
            </p>
          </div>
        </div>

        {/* Step indicator */}
        <div className="flex items-center gap-3">
          {[1, 2].map((s) => (
            <div key={s} className="flex items-center gap-3">
              <div className={`flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold transition-colors ${
                step === s ? 'bg-primary text-white' : step > s ? 'bg-primary/20 text-primary' : 'bg-outline-variant/20 text-on-surface-variant'
              }`}>
                {step > s ? <Icon name="check" size={14} /> : s}
              </div>
              <span className={`text-xs font-medium ${step === s ? 'text-on-surface' : 'text-on-surface-variant'}`}>
                {s === 1 ? 'Acceso' : 'Empresa'}
              </span>
              {s < 2 && <div className="w-8 h-px bg-outline-variant/30" />}
            </div>
          ))}
        </div>

        {/* Card */}
        <section className="w-full bg-surface-container-lowest rounded-2xl p-8 border border-outline-variant/10 shadow-[0_8px_32px_rgba(0,74,198,0.04)]">
          <form onSubmit={handleSubmit(onSubmit)}>

            {/* ── Step 1: Credentials ────────────────────────────────────── */}
            {step === 1 && (
              <div className="space-y-5">
                {/* Google register — skip the credentials step entirely */}
                <div className="space-y-3">
                  <div className="flex justify-center">
                    <GoogleSignInButton
                      onError={(msg) => setApiError(msg)}
                    />
                  </div>
                  <div className="relative text-center">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t border-outline-variant/20" />
                    </div>
                    <span className="relative bg-surface-container-lowest px-4 text-xs font-medium text-on-surface-variant">o regístrate con email</span>
                  </div>
                </div>

                {apiError && (
                  <p className="text-[13px] text-error bg-error-container rounded-xl px-3.5 py-2.5">{apiError}</p>
                )}

                <div className="space-y-2">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant px-1">Email</label>
                  <input
                    type="email"
                    autoComplete="email"
                    placeholder="nombre@empresa.es"
                    className="w-full px-4 py-3 bg-surface-container-lowest border border-outline-variant/30 rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all placeholder:text-outline/50 text-on-surface text-sm"
                    {...register('email')}
                  />
                  {errors.email && <p className="text-[12px] text-error px-1">{errors.email.message}</p>}
                </div>

                <div className="space-y-2">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant px-1">Contraseña</label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="Mínimo 12 caracteres"
                      className="w-full px-4 py-3 pr-11 bg-surface-container-lowest border border-outline-variant/30 rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all placeholder:text-outline/50 text-on-surface text-sm"
                      {...register('password')}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-primary transition-colors"
                      tabIndex={-1}
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    >
                      <Icon name={showPassword ? 'visibility_off' : 'visibility'} size={20} />
                    </button>
                  </div>
                  {errors.password && <p className="text-[12px] text-error px-1">{errors.password.message}</p>}
                </div>

                <div className="space-y-2">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant px-1">Repetir contraseña</label>
                  <div className="relative">
                    <input
                      type={showConfirm ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="••••••••"
                      className="w-full px-4 py-3 pr-11 bg-surface-container-lowest border border-outline-variant/30 rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all placeholder:text-outline/50 text-on-surface text-sm"
                      {...register('confirmPassword')}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-primary transition-colors"
                      tabIndex={-1}
                      aria-label={showConfirm ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    >
                      <Icon name={showConfirm ? 'visibility_off' : 'visibility'} size={20} />
                    </button>
                  </div>
                  {errors.confirmPassword && <p className="text-[12px] text-error px-1">{errors.confirmPassword.message}</p>}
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
                    <a
                      href="/privacy"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary font-semibold hover:underline"
                    >
                      política de privacidad
                    </a>
                    {' '}y los{' '}
                    <a
                      href="/terms"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary font-semibold hover:underline"
                    >
                      términos de uso
                    </a>
                    . (RGPD Art. 7 — consentimiento)
                  </label>
                </div>
                {errors.acceptsPrivacyPolicy && (
                  <p className="text-[12px] text-error px-1">{errors.acceptsPrivacyPolicy.message}</p>
                )}

                <button
                  type="button"
                  onClick={goToStep2}
                  className="w-full bg-primary hover:brightness-110 text-white font-semibold py-3.5 rounded-full transition-all duration-200 active:scale-[0.98] shadow-sm mt-2 text-sm"
                >
                  Continuar
                </button>
              </div>
            )}

            {/* ── Step 2: Company data ───────────────────────────────────── */}
            {step === 2 && (
              <div className="space-y-4">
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

                {apiError && (
                  <p className="text-[13px] text-error bg-error-container rounded-xl px-3.5 py-2.5">{apiError}</p>
                )}

                <div className="flex gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="flex-1 border border-outline-variant/30 text-on-surface-variant font-semibold py-3.5 rounded-full transition-all duration-200 text-sm hover:bg-surface-container"
                  >
                    Atrás
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="flex-2 flex-1 bg-primary hover:brightness-110 text-white font-semibold py-3.5 rounded-full transition-all duration-200 active:scale-[0.98] shadow-sm text-sm disabled:opacity-60"
                  >
                    {isSubmitting ? 'Creando cuenta...' : 'Crear cuenta'}
                  </button>
                </div>
              </div>
            )}
          </form>
        </section>

        {/* Link to login */}
        <p className="text-[13px] text-on-surface-variant">
          ¿Ya tienes cuenta?{' '}
          <Link to="/login" className="font-semibold text-primary hover:underline">
            Inicia sesión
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
