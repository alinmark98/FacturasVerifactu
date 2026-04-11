import { NavLink, useNavigate } from 'react-router-dom'
import { clsx } from 'clsx'
import { LogOut } from 'lucide-react'
import { Icon } from '../ui/Icon'
import { useAuthStore } from '../../store/authStore'
import { authApi } from '../../api/auth'

const navItems = [
  { to: '/dashboard',      icon: 'home',          label: 'Inicio' },
  { to: '/invoices',       icon: 'description',   label: 'Facturas' },
  { to: '/quotes',         icon: 'request_quote', label: 'Presupuestos' },
  { to: '/counterparties', icon: 'group',         label: 'Clientes' },
  { to: '/products',       icon: 'inventory_2',   label: 'Productos' },
  { to: '/verifactu',      icon: 'verified_user', label: 'VeriFactu' },
]

export default function Sidebar() {
  const { user, logout } = useAuthStore()
  const navigate = useNavigate()

  const handleLogout = async () => {
    try { await authApi.logout() } catch { /* ignore network errors on logout */ }
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <aside className="h-screen w-[200px] flex-shrink-0 flex flex-col bg-slate-50 py-8 px-4 justify-between select-none">
      <div className="space-y-8">
        {/* Brand */}
        <div className="flex items-center gap-3 px-2">
          <div className="flex items-center justify-center bg-[#004ac6] rounded-xl p-2 text-white h-10 w-10">
            <Icon name="bolt" size={20} className="text-white" />
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-bold tracking-tight text-on-surface leading-tight">Facturas</span>
            <span className="text-[10px] text-on-surface-variant leading-none">Modern Finance</span>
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
                  {label}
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

        <div className="flex items-center justify-between px-2 pt-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-full bg-primary-fixed flex-shrink-0 flex items-center justify-center text-on-primary-fixed-variant text-xs font-bold">
              {user?.email?.[0]?.toUpperCase() ?? 'U'}
            </div>
            <div className="min-w-0">
              <p className="text-[12px] font-medium text-on-surface truncate leading-none">{user?.tenantName ?? 'Empresa'}</p>
              <p className="text-[10px] text-on-surface-variant truncate mt-0.5">{user?.email}</p>
            </div>
          </div>
          <button
            onClick={handleLogout}
            title="Cerrar sesión"
            className="h-7 w-7 flex items-center justify-center rounded-lg text-on-surface-variant/40 hover:text-on-surface-variant hover:bg-surface-container transition-colors flex-shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </aside>
  )
}
