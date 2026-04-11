import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Icon } from '../../components/ui/Icon'
import { adminApi, type PlatformStats } from '../../api/admin'

const container = { hidden: {}, show: { transition: { staggerChildren: 0.06 } } }
const item      = { hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0, transition: { duration: 0.25 } } }

export default function AdminDashboardPage() {
  const navigate              = useNavigate()
  const [stats, setStats]     = useState<PlatformStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState<string | null>(null)

  useEffect(() => {
    adminApi.getStats()
      .then(setStats)
      .catch(() => setError('No se pudieron cargar las estadísticas.'))
      .finally(() => setLoading(false))
  }, [])

  if (loading) return <LoadingState />
  if (error)   return <ErrorState message={error} />

  const retentionWarning =
    (stats!.expiredRecords + stats!.expiredInvoices + stats!.expiredAuditLogs) > 0

  return (
    <motion.div variants={container} initial="hidden" animate="show" className="space-y-8">
      {/* Header */}
      <motion.div variants={item}>
        <h1 className="text-[2rem] font-semibold tracking-tight text-on-surface">Panel de administración</h1>
        <p className="text-sm text-on-surface-variant mt-1">Vista global de la plataforma</p>
      </motion.div>

      {/* Retention warning */}
      {retentionWarning && (
        <motion.div variants={item} className="flex items-start gap-3 bg-yellow-50 border border-yellow-200 rounded-2xl px-5 py-4">
          <Icon name="warning" size={20} className="text-yellow-600 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-yellow-800">Registros fuera del período de retención</p>
            <p className="text-xs text-yellow-700 mt-0.5">
              {stats!.expiredRecords} registros VeriFactu · {stats!.expiredInvoices} facturas · {stats!.expiredAuditLogs} logs de auditoría
              superan su fecha RetainUntil. Revisar política de archivado.
            </p>
          </div>
        </motion.div>
      )}

      {/* Issuers KPIs */}
      <motion.div variants={item}>
        <h2 className="text-xs font-bold uppercase tracking-widest text-on-surface-variant mb-3">Emisores</h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard icon="business"        label="Total emisores"    value={stats!.totalIssuers}    />
          <StatCard icon="check_circle"    label="Activos"           value={stats!.activeIssuers}   color="text-green-600" />
          <StatCard icon="block"           label="Inactivos"         value={stats!.inactiveIssuers} color={stats!.inactiveIssuers > 0 ? 'text-red-500' : undefined} />
          <StatCard icon="key"             label="Con certificado"   value={stats!.issuersWithCert} />
        </div>
      </motion.div>

      {/* Sessions */}
      <motion.div variants={item}>
        <h2 className="text-xs font-bold uppercase tracking-widest text-on-surface-variant mb-3">Sesiones activas</h2>
        <div
          onClick={() => navigate('/admin/security')}
          className="flex items-center justify-between bg-surface-container-lowest rounded-2xl border border-outline-variant/10 px-6 py-5 cursor-pointer hover:bg-surface-container transition-colors"
        >
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center">
              <Icon name="devices" size={20} className="text-blue-600" />
            </div>
            <div>
              <p className="text-[13px] font-semibold text-on-surface">
                {stats!.activeSessions} sesión{stats!.activeSessions !== 1 ? 'es' : ''} activa{stats!.activeSessions !== 1 ? 's' : ''}
              </p>
              <p className="text-[12px] text-on-surface-variant">Refresh tokens válidos en este momento</p>
            </div>
          </div>
          <Icon name="arrow_forward" size={16} className="text-on-surface-variant" />
        </div>
      </motion.div>

      {/* Invoices KPIs */}
      <motion.div variants={item}>
        <h2 className="text-xs font-bold uppercase tracking-widest text-on-surface-variant mb-3">Facturación</h2>
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <StatCard icon="receipt_long"  label="Total facturas"   value={stats!.totalInvoices}     />
          <StatCard icon="description"   label="Emitidas"         value={stats!.issuedInvoices}    />
          <StatCard icon="verified"      label="Aceptadas AEAT"   value={stats!.acceptedByAeat}    color="text-green-600" />
          <StatCard icon="cancel"        label="Rechazadas AEAT"  value={stats!.rejectedByAeat}    color={stats!.rejectedByAeat > 0 ? 'text-red-500' : undefined} />
          <StatCard icon="schedule"      label="Pendientes AEAT"  value={stats!.pendingSubmission} color={stats!.pendingSubmission > 0 ? 'text-yellow-600' : undefined} />
        </div>
      </motion.div>

      {/* Quick actions */}
      <motion.div variants={item}>
        <h2 className="text-xs font-bold uppercase tracking-widest text-on-surface-variant mb-3">Acciones rápidas</h2>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <ActionCard
            icon="business"
            title="Gestionar emisores"
            description="Ver, bloquear o desbloquear cuentas de emisores"
            onClick={() => navigate('/admin/issuers')}
          />
          <ActionCard
            icon="manage_search"
            title="Registro de auditoría"
            description="Consultar el historial de acciones de todos los emisores"
            onClick={() => navigate('/admin/audit')}
          />
          <ActionCard
            icon="security"
            title="Seguridad y brechas"
            description="Eventos de seguridad y acciones de respuesta a incidentes"
            onClick={() => navigate('/admin/security')}
          />
        </div>
      </motion.div>
    </motion.div>
  )
}

function StatCard({
  icon, label, value, color,
}: {
  icon: string; label: string; value: number; color?: string
}) {
  return (
    <div className="bg-surface-container-lowest rounded-[24px] border border-outline-variant/5 p-5 shadow-[0_4px_20px_rgba(0,0,0,0.02)]">
      <p className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant mb-3">{label}</p>
      <div className="flex items-end gap-2">
        <Icon name={icon} size={18} className={color ?? 'text-on-surface-variant'} />
        <span className={`text-3xl font-semibold tracking-tight ${color ?? 'text-on-surface'}`}>
          {value.toLocaleString('es-ES')}
        </span>
      </div>
    </div>
  )
}

function ActionCard({
  icon, title, description, onClick,
}: {
  icon: string; title: string; description: string; onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      className="text-left bg-surface-container-lowest rounded-[24px] border border-outline-variant/5 p-6 hover:bg-surface-container transition-colors shadow-[0_4px_20px_rgba(0,0,0,0.02)]"
    >
      <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center mb-4">
        <Icon name={icon} size={20} className="text-primary" />
      </div>
      <p className="text-[13px] font-semibold text-on-surface mb-1">{title}</p>
      <p className="text-[12px] text-on-surface-variant leading-relaxed">{description}</p>
    </button>
  )
}

function LoadingState() {
  return (
    <div className="flex items-center justify-center h-64">
      <Icon name="progress_activity" size={28} className="text-primary animate-spin" />
    </div>
  )
}

function ErrorState({ message }: { message: string }) {
  return (
    <div className="flex items-center gap-3 bg-error-container rounded-2xl px-5 py-4">
      <Icon name="error" size={20} className="text-on-error-container" />
      <p className="text-sm text-on-error-container">{message}</p>
    </div>
  )
}
