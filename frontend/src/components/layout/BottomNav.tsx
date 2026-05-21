import { useState } from 'react'
import { NavLink, useNavigate, useLocation } from 'react-router-dom'
import { clsx } from 'clsx'
import { AnimatePresence, motion } from 'framer-motion'
import { Icon } from '../ui/Icon'
import ConfirmDialog from '../ui/ConfirmDialog'
import { useAuthStore } from '../../store/authStore'
import { authApi } from '../../api/auth'
import { useInvoices } from '../../hooks/useInvoices'

const PRIMARY_NAV = [
  { to: '/dashboard',      icon: 'home',          label: 'Inicio' },
  { to: '/invoices',       icon: 'description',   label: 'Facturas' },
  { to: '/quotes',         icon: 'request_quote', label: 'Presupuestos' },
  { to: '/counterparties', icon: 'group',         label: 'Clientes' },
]

const MORE_NAV = [
  { to: '/products',  icon: 'inventory_2',   label: 'Productos' },
  { to: '/analytics', icon: 'insights',      label: 'Analíticas' },
  { to: '/verifactu', icon: 'verified_user', label: 'Registro' },
  { to: '/settings',  icon: 'settings',      label: 'Ajustes' },
]

const MORE_PATHS = MORE_NAV.map((n) => n.to)

export default function BottomNav() {
  const [moreOpen, setMoreOpen]       = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const navigate  = useNavigate()
  const location  = useLocation()
  const { logout } = useAuthStore()

  const { data: rejectedData } = useInvoices({ status: 'Rejected', pageSize: 1 })
  const rejectedCount = rejectedData?.totalCount ?? 0

  const moreIsActive = MORE_PATHS.some((p) => location.pathname.startsWith(p))

  const handleLogout = async () => {
    setConfirmOpen(false)
    setMoreOpen(false)
    try { await authApi.logout() } catch { /* ignore */ }
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <>
      {/* Sheet backdrop */}
      <AnimatePresence>
        {moreOpen && (
          <motion.div
            key="backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-40 bg-black/20 backdrop-blur-sm md:hidden"
            onClick={() => setMoreOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* "Más" bottom sheet */}
      <AnimatePresence>
        {moreOpen && (
          <motion.div
            key="sheet"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 500, damping: 42 }}
            className="fixed inset-x-0 bottom-0 z-50 bg-white rounded-t-3xl shadow-2xl md:hidden"
          >
            <div className="flex justify-center pt-3 pb-1">
              <div className="w-10 h-1 bg-slate-200 rounded-full" />
            </div>
            <div className="px-4 pt-2" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 5rem)' }}>
              <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400 px-4 mb-2">
                Más secciones
              </p>
              {MORE_NAV.map(({ to, icon, label }) => (
                <NavLink
                  key={to}
                  to={to}
                  onClick={() => setMoreOpen(false)}
                  className={({ isActive }) =>
                    clsx(
                      'flex items-center gap-4 px-4 py-3.5 rounded-2xl transition-colors text-[15px] font-medium w-full',
                      isActive ? 'bg-blue-50 text-primary' : 'text-slate-700 active:bg-slate-100'
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        name={icon}
                        size={22}
                        fill={isActive}
                        className={isActive ? 'text-primary' : 'text-slate-400'}
                      />
                      {label}
                    </>
                  )}
                </NavLink>
              ))}
              <div className="border-t border-slate-100 mt-2 pt-2">
                <button
                  onClick={() => setConfirmOpen(true)}
                  className="w-full flex items-center gap-4 px-4 py-3.5 rounded-2xl text-[15px] font-medium text-red-500 active:bg-red-50 transition-colors"
                >
                  <Icon name="logout" size={22} className="text-red-400" />
                  Cerrar sesión
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={confirmOpen}
        title="¿Cerrar sesión?"
        message="Se cerrará tu sesión actual. Tendrás que volver a iniciar sesión para acceder a la aplicación."
        confirmLabel="Cerrar sesión"
        variant="danger"
        onConfirm={handleLogout}
        onCancel={() => setConfirmOpen(false)}
      />

      {/* Bottom navigation bar */}
      <nav
        className="fixed inset-x-0 bottom-0 z-40 bg-white/90 backdrop-blur-xl border-t border-slate-200/60 md:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <div className="flex items-center justify-around h-16">
          {PRIMARY_NAV.map(({ to, icon, label }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                clsx(
                  'flex flex-col items-center justify-center gap-0.5 flex-1 h-full',
                  isActive ? 'text-primary' : 'text-slate-400'
                )
              }
            >
              {({ isActive }) => (
                <>
                  <div className="relative">
                    <Icon
                      name={icon}
                      size={24}
                      fill={isActive}
                      className={isActive ? 'text-primary' : 'text-slate-400'}
                    />
                    {to === '/invoices' && rejectedCount > 0 && (
                      <span className="absolute -top-1 -right-1.5 h-3.5 w-3.5 flex items-center justify-center rounded-full bg-red-500 text-white text-[8px] font-bold leading-none">
                        {rejectedCount > 9 ? '9+' : rejectedCount}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] font-semibold leading-none mt-0.5">
                    {label}
                  </span>
                </>
              )}
            </NavLink>
          ))}

          <button
            onClick={() => setMoreOpen((v) => !v)}
            className={clsx(
              'flex flex-col items-center justify-center gap-0.5 flex-1 h-full transition-colors',
              moreOpen || moreIsActive ? 'text-primary' : 'text-slate-400'
            )}
          >
            <Icon
              name="grid_view"
              size={24}
              fill={moreOpen || moreIsActive}
              className={moreOpen || moreIsActive ? 'text-primary' : 'text-slate-400'}
            />
            <span className="text-[10px] font-semibold leading-none mt-0.5">Más</span>
          </button>
        </div>
      </nav>
    </>
  )
}
