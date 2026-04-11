import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Icon } from '../../components/ui/Icon'
import { useAuthStore, isSuperAdmin } from '../../store/authStore'
import { authApi } from '../../api/auth'


const schema = z.object({
  email: z.string().email('Email no válido'),
  password: z.string().min(1, 'Obligatorio'),
})
type FormValues = z.infer<typeof schema>

export default function LoginPage() {
  const navigate = useNavigate()
  const login = useAuthStore((s) => s.login)
  const [apiError, setApiError] = useState<string | null>(null)
  const [showPassword, setShowPassword] = useState(false)

  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
  })

  const onSubmit = async (values: FormValues) => {
    setApiError(null)
    try {
      const res = await authApi.login(values)
      login(res.user, res.accessToken)
      navigate(isSuperAdmin(res.user) ? '/admin' : '/dashboard', { replace: true })
    } catch {
      setApiError('Email o contraseña incorrectos.')
    }
  }

  const loginDemo = async () => {
    setApiError(null)
    try {
      const res = await authApi.login({ email: 'demo@empresa.es', password: 'demo123' })
      login(res.user, res.accessToken)
      navigate(isSuperAdmin(res.user) ? '/admin' : '/dashboard', { replace: true })
    } catch {
      setApiError('No se pudo conectar con el servidor. Inténtalo de nuevo.')
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 antialiased text-on-surface relative overflow-hidden" style={{ backgroundColor: '#F5F5F7' }}>
      {/* Decorative Background */}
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
            <h1 className="text-[26px] font-semibold tracking-tight text-on-surface">Facturas</h1>
            <p className="text-on-surface-variant text-sm font-medium">Facturación para España, sin complicaciones</p>
          </div>
        </div>

        {/* Login Card */}
        <section className="w-full bg-surface-container-lowest rounded-2xl p-8 border border-outline-variant/10 shadow-[0_8px_32px_rgba(0,74,198,0.04)]">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
            {/* Email */}
            <div className="space-y-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant px-1" htmlFor="email">Email</label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="nombre@empresa.es"
                className="w-full px-4 py-3 bg-surface-container-lowest border border-outline-variant/30 rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all placeholder:text-outline/50 text-on-surface text-sm"
                {...register('email')}
              />
              {errors.email && <p className="text-[12px] text-error px-1">{errors.email.message}</p>}
            </div>

            {/* Password */}
            <div className="space-y-2">
              <div className="flex justify-between items-center px-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant" htmlFor="password">Contraseña</label>
                <Link to="/forgot-password" className="text-[11px] font-semibold text-primary hover:underline">
                  ¿Olvidaste la clave?
                </Link>
              </div>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="••••••••"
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

            {apiError && (
              <p className="text-[13px] text-error bg-error-container rounded-xl px-3.5 py-2.5">{apiError}</p>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full bg-primary hover:brightness-110 text-white font-semibold py-3.5 rounded-full transition-all duration-200 active:scale-[0.98] shadow-sm mt-2 text-sm disabled:opacity-60"
            >
              {isSubmitting ? 'Entrando...' : 'Entrar'}
            </button>
          </form>

          {/* Divider */}
          <div className="relative my-8 text-center">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-outline-variant/20" />
            </div>
            <span className="relative bg-surface-container-lowest px-4 text-xs font-medium text-on-surface-variant italic">o prueba sin cuenta</span>
          </div>

          {/* Demo button */}
          <button
            type="button"
            onClick={loginDemo}
            className="w-full border-2 border-dashed border-outline-variant/40 hover:border-primary/40 hover:bg-primary/5 text-on-surface-variant font-medium py-3.5 rounded-full transition-all duration-200 text-sm"
          >
            <span className="flex items-center justify-center gap-2">
              <Icon name="visibility" size={18} />
              Modo demo — sin registro
            </span>
          </button>
        </section>

        {/* Register link */}
        <p className="text-[13px] text-on-surface-variant">
          ¿No tienes cuenta?{' '}
          <Link to="/register" className="font-semibold text-primary hover:underline">
            Regístrate gratis
          </Link>
        </p>

        {/* Footer */}
        <footer className="text-center space-y-2">
          <p className="text-[11px] font-medium text-on-surface-variant/70 tracking-tight">
            Conforme al Real Decreto 1007/2023 · VeriFactu
          </p>
          <div className="flex justify-center gap-4 text-[11px] font-semibold text-on-surface-variant/50">
            <a className="hover:text-primary transition-colors" href="#">Términos</a>
            <a className="hover:text-primary transition-colors" href="#">Privacidad</a>
            <a className="hover:text-primary transition-colors" href="#">Ayuda</a>
          </div>
        </footer>
      </main>
    </div>
  )
}
