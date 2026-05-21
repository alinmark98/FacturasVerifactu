import { useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { clsx } from 'clsx'
import { Icon } from '../ui/Icon'
import ConfirmDialog from '../ui/ConfirmDialog'
import { useAuthStore } from '../../store/authStore'
import { authApi } from '../../api/auth'
import { useInvoices } from '../../hooks/useInvoices'

const navItems = [
  { to: '/dashboard',      icon: 'home',          label: 'Inicio' },
  { to: '/invoices',       icon: 'description',   label: 'Facturas' },
  { to: '/quotes',         icon: 'request_quote', label: 'Presupuestos' },
  { to: '/counterparties', icon: 'group',         label: 'Clientes' },
  { to: '/products',       icon: 'inventory_2',   label: 'Productos' },
  { to: '/analytics',      icon: 'insights',      label: 'Analíticas' },
  { to: '/verifactu',      icon: 'verified_user', label: 'Registro' },
]

export default function Sidebar() {
  const { logout } = useAuthStore()
  const navigate   = useNavigate()
  const [confirmOpen, setConfirmOpen] = useState(false)

  const { data: rejectedData } = useInvoices({ status: 'Rejected', pageSize: 1 })
  const rejectedCount = rejectedData?.totalCount ?? 0

  const handleLogout = async () => {
    setConfirmOpen(false)
    try { await authApi.logout() } catch { /* ignore */ }
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <aside className="hidden md:flex h-screen w-[200px] flex-shrink-0 flex-col bg-slate-50 py-8 px-4 justify-between select-none">
      <div className="space-y-8">
        {/* Brand */}
        <div className="px-2">
          <div className="flex items-center gap-3">
            <div className="flex items-center justify-center bg-[#004ac6] rounded-xl p-2 text-white h-10 w-10">
              <Icon name="bolt" size={20} className="text-white" />
            </div>
            <div className="flex flex-col">
              <span className="text-sm font-bold tracking-tight text-on-surface leading-tight">Facturas</span>
              <span className="text-[10px] text-on-surface-variant leading-none">Modern Finance</span>
            </div>
          </div>
        </div>

        {/* Main nav */}
        <nav className="space-y-1">
          {navItems.map(({ to, icon, label }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                clsx(
                  'flex items-center gap-3 px-4 py-2 rounded-full transition-all duration-200 text-sm font-medium tracking-tight',
                  isActive
                    ? 'bg-[#004ac6] text-white shadow-sm'
                    : 'text-slate-500 hover:bg-slate-200'
                )
              }
            >
              {({ isActive }) => (
                <>
                  <Icon name={icon} size={20} className={isActive ? 'text-white' : 'text-slate-400'} />
                  <span className="flex-1">{label}</span>
                  {to === '/invoices' && rejectedCount > 0 && (
                    <span className={clsx(
                      'text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[18px] text-center leading-none',
                      isActive ? 'bg-white/25 text-white' : 'bg-red-100 text-red-600'
                    )}>
                      {rejectedCount > 99 ? '99+' : rejectedCount}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          ))}
        </nav>
      </div>

      {/* Bottom section */}
      <div className="space-y-1 pt-6 border-t border-outline-variant/10">
        <NavLink
          to="/settings"
          className={({ isActive }) =>
            clsx(
              'flex items-center gap-3 px-4 py-2 rounded-full transition-all duration-200 text-sm font-medium tracking-tight',
              isActive ? 'bg-[#004ac6] text-white shadow-sm' : 'text-slate-500 hover:bg-slate-200'
            )
          }
        >
          {({ isActive }) => (
            <>
              <Icon name="settings" size={20} className={isActive ? 'text-white' : 'text-slate-400'} />
              Ajustes
            </>
          )}
        </NavLink>

        <button
          onClick={() => setConfirmOpen(true)}
          className="w-full flex items-center gap-2 px-4 py-2 rounded-full text-[13px] font-medium text-slate-500 hover:bg-slate-200 transition-colors"
        >
          <Icon name="logout" size={18} className="text-slate-400" />
          Cerrar sesión
        </button>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="¿Cerrar sesión?"
        message="Se cerrará tu sesión actual. Tendrás que volver a iniciar sesión para acceder a la aplicación."
        confirmLabel="Cerrar sesión"
        variant="danger"
        onConfirm={handleLogout}
        onCancel={() => setConfirmOpen(false)}
      />
    </aside>
  )
}
