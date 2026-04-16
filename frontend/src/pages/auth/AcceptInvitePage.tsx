import { useState } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Icon } from '../../components/ui/Icon'
import { authApi } from '../../api/auth'
import { useAuthStore } from '../../store/authStore'

const schema = z.object({
  password: z
    .string()
    .min(12, 'Mínimo 12 caracteres')
    .regex(/[A-Z]/, 'Debe incluir al menos una mayúscula')
    .regex(/[0-9]/, 'Debe incluir al menos un número'),
  confirmPassword: z.string(),
}).refine((d) => d.password === d.confirmPassword, {
  message: 'Las contraseñas no coinciden',
  path: ['confirmPassword'],
})

type FormValues = z.infer<typeof schema>

export default function AcceptInvitePage() {
  const navigate        = useNavigate()
  const [searchParams]  = useSearchParams()
  const login           = useAuthStore((s) => s.login)
  const token           = searchParams.get('token') ?? ''

  const [apiError, setApiError]       = useState<string | null>(null)
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm]   = useState(false)

  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
  })

  if (!token) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 antialiased" style={{ backgroundColor: '#F5F5F7' }}>
        <div className="w-full max-w-[420px] bg-surface-container-lowest rounded-2xl p-8 border border-outline-variant/10 shadow-sm text-center space-y-4">
          <Icon name="error" size={40} className="text-error mx-auto" />
          <h1 className="text-base font-semibold text-on-surface">Enlace no válido</h1>
          <p className="text-sm text-on-surface-variant">
            Este enlace de invitación no es válido o ha expirado. Pide al propietario que te envíe una nueva invitación.
          </p>
          <Link to="/login" className="inline-block mt-2 bg-primary text-white font-semibold px-6 py-3 rounded-full text-sm hover:brightness-110 transition-all">
            Ir al inicio de sesión
          </Link>
        </div>
      </div>
    )
  }

  const onSubmit = async (values: FormValues) => {
    setApiError(null)
    try {
      const response = await authApi.acceptInvite(token, values.password, values.confirmPassword)
      login(response.user, response.accessToken)
      navigate('/dashboard', { replace: true })
    } catch (err: any) {
      const detail = err?.response?.data?.detail ?? err?.response?.data?.error
      setApiError(detail ?? 'El enlace de invitación no es válido o ha caducado.')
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
            <Icon name="group_add" size={28} className="text-white" />
          </div>
          <div className="space-y-1">
            <h1 className="text-[26px] font-semibold tracking-tight text-on-surface">Unirte al equipo</h1>
            <p className="text-on-surface-variant text-sm font-medium">
              Elige una contraseña para activar tu cuenta
            </p>
          </div>
        </div>

        <section className="w-full bg-surface-container-lowest rounded-2xl p-8 border border-outline-variant/10 shadow-[0_8px_32px_rgba(0,74,198,0.04)]">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">

            {/* Password */}
            <div className="space-y-2">
              <label htmlFor="password" className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant px-1">
                Contraseña
              </label>
              <div className="relative">
                <input
                  id="password"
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
                >
                  <Icon name={showPassword ? 'visibility_off' : 'visibility'} size={20} />
                </button>
              </div>
              {errors.password && (
                <p className="text-[12px] text-error px-1">{errors.password.message}</p>
              )}
            </div>

            {/* Confirm password */}
            <div className="space-y-2">
              <label htmlFor="confirmPassword" className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant px-1">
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
                >
                  <Icon name={showConfirm ? 'visibility_off' : 'visibility'} size={20} />
                </button>
              </div>
              {errors.confirmPassword && (
                <p className="text-[12px] text-error px-1">{errors.confirmPassword.message}</p>
              )}
            </div>

            <p className="text-[11px] text-on-surface-variant/70 px-1">
              Mínimo 12 caracteres, una mayúscula y un número.
            </p>

            {apiError && (
              <div className="text-[13px] text-error bg-error-container rounded-xl px-3.5 py-2.5">
                <p>{apiError}</p>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full bg-primary hover:brightness-110 text-white font-semibold py-3.5 rounded-full transition-all duration-200 active:scale-[0.98] shadow-sm mt-2 text-sm disabled:opacity-60"
            >
              {isSubmitting ? 'Activando cuenta...' : 'Activar mi cuenta'}
            </button>
          </form>
        </section>

        <p className="text-[12px] text-on-surface-variant text-center">
          ¿Ya tienes cuenta?{' '}
          <Link to="/login" className="text-primary font-semibold hover:underline">
            Iniciar sesión
          </Link>
        </p>
      </main>
    </div>
  )
}
