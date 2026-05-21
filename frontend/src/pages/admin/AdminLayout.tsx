import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { Icon } from '../../components/ui/Icon'
import { useAuthStore } from '../../store/authStore'
import { authApi } from '../../api/auth'

const navItems = [
  { to: '/admin',          label: 'Dashboard',  icon: 'dashboard',     end: true  },
  { to: '/admin/issuers',  label: 'Emisores',   icon: 'business',      end: false },
  { to: '/admin/audit',    label: 'Auditoría',  icon: 'manage_search', end: false },
  { to: '/admin/security', label: 'Seguridad',  icon: 'security',      end: false },
]

export default function AdminLayout() {
  const navigate    = useNavigate()
  const { user, logout } = useAuthStore()

  const handleLogout = async () => {
    try { await authApi.logout() } catch { /* ignore */ }
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="flex h-screen bg-[#F5F5F7] overflow-hidden">

      {/* Desktop sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-shrink-0 flex-col bg-[#1C1C1E] text-white">
        {/* Logo */}
        <div className="px-6 py-5 border-b border-white/10 flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-primary flex items-center justify-center">
            <Icon name="shield" size={18} className="text-white" />
          </div>
          <div>
            <p className="text-[13px] font-bold text-white leading-none">FacturasApp</p>
            <p className="text-[10px] font-semibold text-white/40 uppercase tracking-widest mt-0.5">Admin</p>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium transition-all duration-150 ${
                  isActive ? 'bg-white/10 text-white' : 'text-white/50 hover:bg-white/5 hover:text-white/80'
                }`
              }
            >
              <Icon name={item.icon} size={18} />
              {item.label}
            </NavLink>
          ))}
        </nav>

        {/* User */}
        <div className="px-4 py-4 border-t border-white/10">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center flex-shrink-0">
              <Icon name="admin_panel_settings" size={16} className="text-primary" />
            </div>
            <div className="min-w-0">
              <p className="text-[12px] font-semibold text-white truncate">{user?.tenantName}</p>
              <p className="text-[10px] text-white/40 truncate">{user?.email}</p>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-[12px] text-white/40 hover:bg-white/5 hover:text-white/70 transition-colors"
          >
            <Icon name="logout" size={15} />
            Cerrar sesión
          </button>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        {/* Mobile top bar */}
        <div className="md:hidden flex items-center gap-2.5 px-4 h-12 bg-[#1C1C1E] flex-shrink-0 border-b border-white/10">
          <div className="w-6 h-6 rounded-lg bg-primary flex items-center justify-center">
            <Icon name="shield" size={14} className="text-white" />
          </div>
          <span className="text-[14px] font-bold text-white">Admin</span>
        </div>

        <main className="flex-1 overflow-y-auto">
          <div className="max-w-7xl mx-auto px-4 sm:px-8 py-6 sm:py-8 pb-24 md:pb-8">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Mobile bottom tab bar */}
      <nav
        className="md:hidden fixed inset-x-0 bottom-0 z-40 bg-[#1C1C1E] border-t border-white/10 flex"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              `flex-1 flex flex-col items-center justify-center gap-1 py-2.5 text-[10px] font-semibold transition-colors ${
                isActive ? 'text-white' : 'text-white/40'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon name={item.icon} size={22} fill={isActive} />
                {item.label}
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
