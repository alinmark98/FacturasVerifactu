import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Icon } from '../../components/ui/Icon'
import { authApi } from '../../api/auth'

const schema = z.object({
  email: z.string().email('Introduce un email válido'),
})
type FormValues = z.infer<typeof schema>

export default function ForgotPasswordPage() {
  const [submitted, setSubmitted] = useState(false)
  const [apiError, setApiError] = useState<string | null>(null)

  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
  })

  const onSubmit = async (values: FormValues) => {
    setApiError(null)
    try {
      await authApi.forgotPassword(values.email)
      // Always show the success state — the API never reveals if the email exists.
      setSubmitted(true)
    } catch {
      setApiError('No se pudo conectar con el servidor. Inténtalo de nuevo.')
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
            <h1 className="text-[26px] font-semibold tracking-tight text-on-surface">Recuperar acceso</h1>
            <p className="text-on-surface-variant text-sm font-medium">
              Te enviaremos un enlace a tu correo
            </p>
          </div>
        </div>

        <section className="w-full bg-surface-container-lowest rounded-2xl p-8 border border-outline-variant/10 shadow-[0_8px_32px_rgba(0,74,198,0.04)]">

          {submitted ? (
            /* ── Success state ───────────────────────────────────────── */
            <div className="flex flex-col items-center text-center space-y-5">
              <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center">
                <Icon name="mark_email_read" size={28} className="text-primary" />
              </div>
              <div className="space-y-2">
                <h2 className="text-base font-semibold text-on-surface">Revisa tu bandeja de entrada</h2>
                <p className="text-sm text-on-surface-variant leading-relaxed">
                  Si existe una cuenta con ese email, recibirás el enlace en los próximos minutos.
                  Revisa también la carpeta de spam.
                </p>
              </div>
              <p className="text-[12px] text-on-surface-variant/70 bg-surface-container px-4 py-2.5 rounded-xl">
                El enlace caduca en <strong>30&nbsp;minutos</strong> y solo puede usarse una vez.
              </p>
              <Link
                to="/login"
                className="w-full text-center bg-primary hover:brightness-110 text-white font-semibold py-3.5 rounded-full transition-all duration-200 text-sm"
              >
                Volver al inicio de sesión
              </Link>
            </div>
          ) : (
            /* ── Form ────────────────────────────────────────────────── */
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
              <div className="space-y-2">
                <label
                  htmlFor="email"
                  className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant px-1"
                >
                  Email de la cuenta
                </label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="nombre@empresa.es"
                  className="w-full px-4 py-3 bg-surface-container-lowest border border-outline-variant/30 rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all placeholder:text-outline/50 text-on-surface text-sm"
                  {...register('email')}
                />
                {errors.email && (
                  <p className="text-[12px] text-error px-1">{errors.email.message}</p>
                )}
              </div>

              {apiError && (
                <p className="text-[13px] text-error bg-error-container rounded-xl px-3.5 py-2.5">
                  {apiError}
                </p>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full bg-primary hover:brightness-110 text-white font-semibold py-3.5 rounded-full transition-all duration-200 active:scale-[0.98] shadow-sm mt-2 text-sm disabled:opacity-60"
              >
                {isSubmitting ? 'Enviando...' : 'Enviar enlace de recuperación'}
              </button>
            </form>
          )}
        </section>

        <p className="text-[13px] text-on-surface-variant">
          <Link to="/login" className="font-semibold text-primary hover:underline flex items-center gap-1">
            <Icon name="arrow_back" size={15} />
            Volver al inicio de sesión
          </Link>
        </p>
      </main>
    </div>
  )
}
