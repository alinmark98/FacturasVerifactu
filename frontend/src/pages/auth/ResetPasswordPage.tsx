import { useState } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Icon } from '../../components/ui/Icon'
import { authApi } from '../../api/auth'

const schema = z.object({
  newPassword: z
    .string()
    .min(8, 'Mínimo 8 caracteres')
    .regex(/[A-Z]/, 'Debe incluir al menos una mayúscula')
    .regex(/[0-9]/, 'Debe incluir al menos un número'),
  confirmPassword: z.string(),
}).refine((d) => d.newPassword === d.confirmPassword, {
  message: 'Las contraseñas no coinciden',
  path: ['confirmPassword'],
})
type FormValues = z.infer<typeof schema>

export default function ResetPasswordPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') ?? ''

  const [success, setSuccess] = useState(false)
  const [apiError, setApiError] = useState<string | null>(null)
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)

  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
  })

  // Guard: if there's no token in the URL, show an error immediately.
  if (!token) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center p-6 antialiased"
        style={{ backgroundColor: '#F5F5F7' }}
      >
        <div className="w-full max-w-[420px] bg-surface-container-lowest rounded-2xl p-8 border border-outline-variant/10 shadow-sm text-center space-y-4">
          <Icon name="error" size={40} className="text-error mx-auto" />
          <h1 className="text-base font-semibold text-on-surface">Enlace no válido</h1>
          <p className="text-sm text-on-surface-variant">
            Este enlace de recuperación no es válido o ha expirado. Solicita uno nuevo.
          </p>
          <Link
            to="/forgot-password"
            className="inline-block mt-2 bg-primary text-white font-semibold px-6 py-3 rounded-full text-sm hover:brightness-110 transition-all"
          >
            Solicitar nuevo enlace
          </Link>
        </div>
      </div>
    )
  }

  const onSubmit = async (values: FormValues) => {
    setApiError(null)
    try {
      await authApi.resetPassword(token, values.newPassword, values.confirmPassword)
      setSuccess(true)
      // Redirect to login after a short delay so the user reads the success message.
      setTimeout(() => navigate('/login', { replace: true }), 3000)
    } catch (err: any) {
      const msg = err?.response?.data?.error
      setApiError(msg ?? 'El enlace de recuperación no es válido o ha expirado.')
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

      <main className="w-full max-w-[420px] flex flex-col items-center space-y-8">
        {/* Branding */}
        <div className="flex flex-col items-center text-center space-y-4">
          <div className="w-[52px] h-[52px] bg-primary rounded-xl flex items-center justify-center shadow-[0_10px_25px_-5px_rgba(0,74,198,0.3)]">
            <Icon name="bolt" size={30} className="text-white" />
          </div>
          <div className="space-y-1">
            <h1 className="text-[26px] font-semibold tracking-tight text-on-surface">Nueva contraseña</h1>
            <p className="text-on-surface-variant text-sm font-medium">
              Elige una contraseña segura para tu cuenta
            </p>
          </div>
        </div>

        <section className="w-full bg-surface-container-lowest rounded-2xl p-8 border border-outline-variant/10 shadow-[0_8px_32px_rgba(0,74,198,0.04)]">

          {success ? (
            /* ── Success state ───────────────────────────────────────── */
            <div className="flex flex-col items-center text-center space-y-5">
              <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center">
                <Icon name="check_circle" size={28} className="text-primary" />
              </div>
              <div className="space-y-2">
                <h2 className="text-base font-semibold text-on-surface">Contraseña actualizada</h2>
                <p className="text-sm text-on-surface-variant leading-relaxed">
                  Tu contraseña ha sido cambiada correctamente. Se han cerrado todas tus sesiones activas.
                  Serás redirigido al inicio de sesión en unos segundos...
                </p>
              </div>
              <Link
                to="/login"
                className="w-full text-center bg-primary hover:brightness-110 text-white font-semibold py-3.5 rounded-full transition-all duration-200 text-sm"
              >
                Iniciar sesión
              </Link>
            </div>
          ) : (
            /* ── Form ────────────────────────────────────────────────── */
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">

              {/* New password */}
              <div className="space-y-2">
                <label
                  htmlFor="newPassword"
                  className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant px-1"
                >
                  Nueva contraseña
                </label>
                <div className="relative">
                  <input
                    id="newPassword"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Mínimo 8 caracteres"
                    className="w-full px-4 py-3 pr-11 bg-surface-container-lowest border border-outline-variant/30 rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all placeholder:text-outline/50 text-on-surface text-sm"
                    {...register('newPassword')}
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
                {errors.newPassword && (
                  <p className="text-[12px] text-error px-1">{errors.newPassword.message}</p>
                )}
              </div>

              {/* Confirm password */}
              <div className="space-y-2">
                <label
                  htmlFor="confirmPassword"
                  className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant px-1"
                >
                  Repetir contraseña
                </label>
                <div className="relative">
                  <input
                    id="confirmPassword"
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
                {errors.confirmPassword && (
                  <p className="text-[12px] text-error px-1">{errors.confirmPassword.message}</p>
                )}
              </div>

              {/* Password rules hint */}
              <p className="text-[11px] text-on-surface-variant/70 px-1">
                Mínimo 8 caracteres, una mayúscula y un número.
              </p>

              {apiError && (
                <div className="text-[13px] text-error bg-error-container rounded-xl px-3.5 py-2.5 space-y-1">
                  <p>{apiError}</p>
                  <Link to="/forgot-password" className="font-semibold underline">
                    Solicitar nuevo enlace
                  </Link>
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full bg-primary hover:brightness-110 text-white font-semibold py-3.5 rounded-full transition-all duration-200 active:scale-[0.98] shadow-sm mt-2 text-sm disabled:opacity-60"
              >
                {isSubmitting ? 'Guardando...' : 'Establecer nueva contraseña'}
              </button>
            </form>
          )}
        </section>
      </main>
    </div>
  )
}
