import { useState } from 'react'
import { Outlet } from 'react-router-dom'
import Sidebar from './Sidebar'
import BottomNav from './BottomNav'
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
    <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 flex items-center justify-between gap-4 text-sm flex-shrink-0">
      <div className="flex items-center gap-2 text-amber-800 min-w-0">
        <Icon name="mail" size={16} className="shrink-0" />
        {resent ? (
          <span className="text-[13px]">Enlace enviado. Revisa tu bandeja de entrada.</span>
        ) : (
          <span className="text-[13px]">
            Confirma tu email para activar todas las funciones.{' '}
            <button
              onClick={handleResend}
              disabled={sending}
              className="font-semibold underline underline-offset-2 hover:text-amber-900 disabled:opacity-60"
            >
              {sending ? 'Enviando...' : 'Reenviar'}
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
      {/* Desktop sidebar — hidden on mobile, bottom nav takes over */}
      <Sidebar />

      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        {/* Mobile top bar */}
        <div className="md:hidden flex items-center px-4 h-12 bg-white/80 backdrop-blur-sm border-b border-slate-200/60 flex-shrink-0">
          <span className="text-[16px] font-bold text-on-surface tracking-tight">
            Facturas<span className="text-on-surface-variant font-normal text-[13px]">.app</span>
          </span>
        </div>

        <EmailVerificationBanner />

        <main className="flex-1 overflow-y-auto">
          <div className="max-w-5xl mx-auto px-4 md:px-8 pt-6 md:pt-10 pb-28 md:pb-10">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Mobile bottom navigation */}
      <BottomNav />
    </div>
  )
}
