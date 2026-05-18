import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Icon } from '../../components/ui/Icon'
import { useInvoices } from '../../hooks/useInvoices'
import { formatEuro, formatDate } from '../../utils/formatters'
import { useAuthStore } from '../../store/authStore'
import type { InvoiceStatus } from '../../types/invoice.types'

function getGreeting() {
  const h = new Date().getHours()
  if (h < 13) return 'Buenos días'
  if (h < 21) return 'Buenas tardes'
  return 'Buenas noches'
}

const statusConfig: Record<InvoiceStatus, { label: string; bg: string; text: string }> = {
  Draft:     { label: 'Borrador',   bg: 'bg-surface-container-high',  text: 'text-on-surface-variant' },
  Proforma:  { label: 'Proforma',   bg: 'bg-secondary-fixed',          text: 'text-on-secondary-fixed-variant' },
  Issued:    { label: 'Emitida',    bg: 'bg-tertiary-fixed',           text: 'text-on-tertiary-fixed-variant' },
  Submitted: { label: 'Enviada',     bg: 'bg-secondary-fixed',          text: 'text-on-secondary-fixed-variant' },
  Accepted:  { label: 'Confirmada',  bg: 'bg-primary-fixed',            text: 'text-on-primary-fixed-variant' },
  Rejected:  { label: 'Rechazada',  bg: 'bg-error-container',          text: 'text-on-error-container' },
  Cancelled: { label: 'Anulada',    bg: 'bg-error-container',          text: 'text-on-error-container' },
  Voided:    { label: 'Descartada', bg: 'bg-surface-container-high',   text: 'text-on-surface-variant' },
  Rectified: { label: 'Rectificada',bg: 'bg-surface-container-high',   text: 'text-on-surface-variant' },
}

const container = { hidden: {}, show: { transition: { staggerChildren: 0.06 } } }
const item      = { hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0, transition: { duration: 0.25 } } }

export default function DashboardPage() {
  const navigate          = useNavigate()
  const user              = useAuthStore((s) => s.user)
  const { data, isLoading } = useInvoices({ pageSize: 6 })

  const stats = {
    totalAmount:  data?.stats?.totalAmountThisMonth  ?? 0,
    totalIssued:  data?.stats?.totalIssuedThisMonth  ?? 0,
    pending:      data?.stats?.pendingInvoices        ?? 0,
    accepted:     data?.stats?.acceptedByAeat         ?? 0,
  }

  const recentInvoices = data?.items?.slice(0, 6) ?? []

  return (
    <motion.div variants={container} initial="hidden" animate="show">
      {/* Greeting */}
      <motion.div variants={item} className="flex items-start justify-between mb-10">
        <div>
          <h1 className="text-[2.75rem] font-semibold tracking-[-0.04em] leading-none text-on-surface">
            {getGreeting()}{user?.tenantName ? `, ${user.tenantName.split(' ')[0]}` : ''}
          </h1>
          <p className="text-[15px] text-on-surface-variant mt-2">Resumen del mes en curso</p>
        </div>
        <button
          onClick={() => navigate('/invoices/new')}
          className="flex items-center gap-2 bg-primary text-white font-semibold px-5 py-2.5 rounded-full shadow-sm hover:brightness-110 transition-all duration-200 text-sm"
        >
          <Icon name="add" size={18} className="text-white" />
          Nueva factura
        </button>
      </motion.div>

      {/* KPIs */}
      <motion.div variants={item} className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {isLoading ? (
          <>
            {[...Array(4)].map((_, i) => (
              <div key={i} className="bg-surface-container-lowest p-6 rounded-[24px] border border-outline-variant/5 animate-pulse">
                <div className="h-2.5 bg-surface-container rounded-full w-28 mb-5" />
                <div className="h-8 bg-surface-container rounded-full w-20" />
              </div>
            ))}
          </>
        ) : (
          <>
            <KpiCard icon="trending_up"  label="Facturado este mes"   value={formatEuro(stats.totalAmount)} />
            <KpiCard icon="description"  label="Facturas emitidas"    value={String(stats.totalIssued)} />
            <KpiCard icon="schedule"     label="Pendientes de envío"  value={String(stats.pending)} />
            <KpiCard icon="verified"     label="Confirmadas"           value={String(stats.accepted)} />
          </>
        )}
      </motion.div>

      {/* Recent invoices */}
      <motion.div
        variants={item}
        className="bg-surface-container-lowest rounded-[32px] border border-outline-variant/5 shadow-[0_8px_40px_rgba(0,0,0,0.02)] overflow-hidden"
      >
        <div className="flex items-center justify-between px-8 pt-7 pb-5">
          <h2 className="text-[15px] font-bold text-on-surface tracking-tight">Últimas facturas</h2>
          <button
            onClick={() => navigate('/invoices')}
            className="flex items-center gap-1 text-[13px] text-primary hover:text-primary/80 font-semibold transition-colors"
          >
            Ver todas
            <Icon name="arrow_forward" size={16} className="text-primary" />
          </button>
        </div>

        {isLoading ? (
          <div>
            {[...Array(6)].map((_, i) => (
              <div key={i} className="grid grid-cols-[auto_1fr_1fr_auto_auto] gap-4 items-center px-8 py-4 border-b border-outline-variant/5 last:border-0 animate-pulse">
                <div className="h-8 w-8 rounded-full bg-surface-container flex-shrink-0" />
                <div className="h-3 bg-surface-container rounded-full w-36" />
                <div className="h-3 bg-surface-container rounded-full w-24" />
                <div className="h-6 bg-surface-container rounded-full w-20" />
                <div className="h-3 bg-surface-container rounded-full w-16 ml-auto" />
              </div>
            ))}
          </div>
        ) : !recentInvoices.length ? (
          <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
            <div className="h-12 w-12 rounded-2xl bg-surface-container flex items-center justify-center mb-4">
              <Icon name="description" size={24} className="text-outline-variant" />
            </div>
            <p className="text-[14px] font-medium text-on-surface mb-1">Todavía sin facturas</p>
            <p className="text-[13px] text-on-surface-variant mb-5">Crea tu primera en menos de 10 segundos.</p>
            <button
              onClick={() => navigate('/invoices/new')}
              className="flex items-center gap-2 bg-primary text-white font-semibold px-4 py-2 rounded-full text-sm hover:brightness-110 transition-all"
            >
              <Icon name="add" size={16} className="text-white" />
              Crear factura
            </button>
          </div>
        ) : (
          <div>
            <div className="grid grid-cols-[auto_1fr_1fr_auto_auto] gap-4 px-8 py-3 border-b border-outline-variant/10">
              {['', 'Cliente', 'Número · Fecha', 'Estado', 'Total'].map((h) => (
                <span key={h} className="text-[0.6875rem] font-semibold uppercase tracking-wider text-on-surface-variant">
                  {h}
                </span>
              ))}
            </div>
            {recentInvoices.map((inv, i) => {
              const initials = (inv.customerName || '?').charAt(0).toUpperCase()
              const cfg      = statusConfig[inv.status]
              const fullNum  = inv.invoiceNumber
                ? `${inv.seriesCode}-${inv.invoiceNumber}`
                : '—'
              return (
                <motion.div
                  key={inv.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: i * 0.04 }}
                  onClick={() => navigate(`/invoices/${inv.id}`)}
                  className="grid grid-cols-[auto_1fr_1fr_auto_auto] gap-4 items-center px-8 py-4 hover:bg-surface-container-low cursor-pointer transition-colors border-b border-outline-variant/5 last:border-0"
                >
                  <div className="h-8 w-8 rounded-full bg-primary-fixed flex items-center justify-center text-on-primary-fixed-variant text-xs font-bold flex-shrink-0">
                    {initials}
                  </div>
                  <p className="text-[13.5px] font-medium text-on-surface truncate">{inv.customerName}</p>
                  <p className="text-[12px] text-on-surface-variant">{fullNum} · {formatDate(inv.issueDate)}</p>
                  <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold ${cfg.bg} ${cfg.text}`}>
                    {cfg.label}
                  </span>
                  <span className="text-[14px] font-semibold text-on-surface tabular-nums w-24 text-right">
                    {formatEuro(inv.totalAmount)}
                  </span>
                </motion.div>
              )
            })}
          </div>
        )}
      </motion.div>

      {/* Bento bottom section */}
      <motion.div variants={item} className="grid grid-cols-1 lg:grid-cols-3 gap-6 mt-6">
        <div className="lg:col-span-2 bg-gradient-to-br from-primary-container to-primary p-8 rounded-[32px] text-white flex flex-col justify-between overflow-hidden relative">
          <div className="relative z-10">
            <h4 className="text-2xl font-bold mb-2">Previsión Fiscal</h4>
            <p className="text-white/80 max-w-md text-sm">
              Tu IVA estimado del trimestre en curso es de{' '}
              <span className="text-white font-bold">
                {formatEuro(stats.totalAmount * 0.21)}
              </span>.
              Basado en tu facturación actual.
            </p>
          </div>
          <div className="relative z-10 mt-8">
            <button
              onClick={() => navigate('/verifactu')}
              className="bg-surface-container-lowest text-primary px-6 py-2.5 rounded-full font-bold text-sm"
            >
              Ver registro de facturas
            </button>
          </div>
          <div className="absolute -right-10 -bottom-10 w-64 h-64 bg-white/10 rounded-full blur-3xl" />
        </div>
        <div className="bg-surface-container-lowest p-8 rounded-[32px] border border-outline-variant/5 shadow-[0_8px_40px_rgba(0,0,0,0.02)]">
          <h4 className="text-lg font-bold mb-6 text-on-surface">Estado de la Red</h4>
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Icon name="cloud_done" className="text-green-500" />
                <span className="text-sm font-medium text-on-surface">Sede Electrónica AEAT</span>
              </div>
              <span className="text-[10px] text-green-600 font-bold uppercase tracking-widest">Online</span>
            </div>
            <div className="flex items-center justify-between opacity-60">
              <div className="flex items-center gap-3">
                <Icon name="sync" className="text-blue-500" />
                <span className="text-sm font-medium text-on-surface">API Backend</span>
              </div>
              <span className="text-[10px] text-on-surface-variant font-bold uppercase tracking-widest">Activo</span>
            </div>
          </div>
        </div>
      </motion.div>
    </motion.div>
  )
}

function KpiCard({ icon, label, value }: { icon: string; label: string; value: string }) {
  return (
    <div className="bg-surface-container-lowest p-6 rounded-[24px] border border-outline-variant/5 shadow-[0_4px_20px_rgba(0,0,0,0.02)]">
      <p className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant mb-4">{label}</p>
      <h3 className="text-3xl font-semibold text-on-surface tracking-tight">{value}</h3>
    </div>
  )
}
