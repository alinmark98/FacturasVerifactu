import { useState } from 'react'
import { Outlet } from 'react-router-dom'
import Sidebar from './Sidebar'
import { useAuthStore } from '../../store/authStore'
import { Icon } from '../ui/Icon'
import { authApi } from '../../api/auth'

function EmailVerificationBanner() {
  const user = useAuthStore((s) => s.user)
  const [dismissed, setDismissed] = useState(false)
  const [resent, setResent] = useState(false)
  const [sending, setSending] = useState(false)

  if (!user || user.emailConfirmed || dismissed) return null

  const handleResend = async () => {
    setSending(true)
    try {
      await authApi.resendVerification(user.email)
      setResent(true)
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="bg-amber-50 border-b border-amber-200 px-6 py-2.5 flex items-center justify-between gap-4 text-sm">
      <div className="flex items-center gap-2 text-amber-800">
        <Icon name="mail" size={16} className="shrink-0" />
        {resent ? (
          <span>Enlace enviado. Revisa tu bandeja de entrada (también spam).</span>
        ) : (
          <span>
            Confirma tu email para activar todas las funciones.{' '}
            <button
              onClick={handleResend}
              disabled={sending}
              className="font-semibold underline underline-offset-2 hover:text-amber-900 disabled:opacity-60"
            >
              {sending ? 'Enviando...' : 'Reenviar email'}
            </button>
          </span>
        )}
      </div>
      <button
        onClick={() => setDismissed(true)}
        className="text-amber-600 hover:text-amber-800 transition-colors shrink-0"
        aria-label="Cerrar aviso"
      >
        <Icon name="close" size={16} />
      </button>
    </div>
  )
}

export default function AppShell() {
  return (
    <div className="flex h-screen bg-background overflow-hidden">
      <Sidebar />
      <div className="flex-1 flex flex-col overflow-hidden">
        <EmailVerificationBanner />
        <main className="flex-1 overflow-y-auto">
          <div className="max-w-5xl mx-auto px-8 py-10">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
