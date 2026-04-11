import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Icon } from '../../components/ui/Icon'
import { adminApi, type AdminIssuerDetail } from '../../api/admin'

export default function AdminIssuerDetailPage() {
  const { id }     = useParams<{ id: string }>()
  const navigate   = useNavigate()

  const [issuer, setIssuer]   = useState<AdminIssuerDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState<string | null>(null)
  const [busy, setBusy]       = useState(false)
  const [confirm, setConfirm] = useState<'lock' | 'revoke' | null>(null)

  const load = async () => {
    if (!id) return
    setLoading(true)
    try {
      setIssuer(await adminApi.getIssuer(id))
    } catch {
      setError('No se pudo cargar el emisor.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [id])

  const handleLock = async () => {
    if (!id || !issuer) return
    setBusy(true)
    try {
      if (issuer.isActive) {
        await adminApi.lockIssuer(id)
      } else {
        await adminApi.unlockIssuer(id)
      }
      await load()
    } catch { /* handled by load */ }
    finally { setBusy(false); setConfirm(null) }
  }

  const handleRevoke = async () => {
    if (!id) return
    setBusy(true)
    try {
      await adminApi.revokeIssuerSessions(id)
      await load()
    } catch { /* handled */ }
    finally { setBusy(false); setConfirm(null) }
  }

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <Icon name="progress_activity" size={28} className="text-primary animate-spin" />
    </div>
  )

  if (error || !issuer) return (
    <div className="flex items-center gap-3 bg-error-container rounded-2xl px-5 py-4">
      <Icon name="error" size={20} className="text-on-error-container" />
      <p className="text-sm text-on-error-container">{error ?? 'Emisor no encontrado'}</p>
    </div>
  )

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="space-y-6"
    >
      {/* Back + header */}
      <div className="flex items-start justify-between">
        <div>
          <button
            onClick={() => navigate('/admin/issuers')}
            className="flex items-center gap-1 text-sm text-primary hover:underline mb-3"
          >
            <Icon name="arrow_back" size={16} />
            Volver a emisores
          </button>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight text-on-surface">{issuer.name}</h1>
            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
              issuer.isActive ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'
            }`}>
              <span className={`w-1.5 h-1.5 rounded-full ${issuer.isActive ? 'bg-green-500' : 'bg-red-400'}`} />
              {issuer.isActive ? 'Activo' : 'Bloqueado'}
            </span>
          </div>
          <p className="text-sm text-on-surface-variant font-mono mt-0.5">{issuer.taxId}</p>
        </div>

        {/* Action buttons */}
        <div className="flex gap-2">
          <button
            disabled={busy || !issuer.hasActiveSession}
            onClick={() => setConfirm('revoke')}
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium bg-surface-container border border-outline-variant/20 text-on-surface disabled:opacity-40 hover:bg-surface-container-high transition-colors"
          >
            <Icon name="logout" size={15} />
            Revocar sesión
          </button>
          <button
            disabled={busy}
            onClick={() => setConfirm('lock')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-colors ${
              issuer.isActive
                ? 'bg-red-50 text-red-600 border border-red-200 hover:bg-red-100'
                : 'bg-green-50 text-green-700 border border-green-200 hover:bg-green-100'
            }`}
          >
            <Icon name={issuer.isActive ? 'lock' : 'lock_open'} size={15} />
            {issuer.isActive ? 'Bloquear cuenta' : 'Desbloquear'}
          </button>
        </div>
      </div>

      {/* Confirm dialog */}
      {confirm && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl shadow-xl p-6 w-96 space-y-4">
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                confirm === 'lock' ? 'bg-red-50' : 'bg-orange-50'
              }`}>
                <Icon name={confirm === 'lock' ? 'lock' : 'logout'} size={20}
                  className={confirm === 'lock' ? 'text-red-500' : 'text-orange-500'} />
              </div>
              <h3 className="text-[15px] font-semibold text-on-surface">
                {confirm === 'lock'
                  ? (issuer.isActive ? 'Bloquear cuenta' : 'Desbloquear cuenta')
                  : 'Revocar sesión activa'}
              </h3>
            </div>
            <p className="text-sm text-on-surface-variant">
              {confirm === 'lock'
                ? issuer.isActive
                  ? `Esto desactivará la cuenta de ${issuer.email} e invalidará su sesión activa. El emisor no podrá acceder hasta que se reactive.`
                  : `Esto reactivará la cuenta de ${issuer.email}. El emisor podrá volver a iniciar sesión.`
                : `Esto invalidará el refresh token de ${issuer.email}. El usuario tendrá que iniciar sesión de nuevo.`}
            </p>
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setConfirm(null)}
                className="px-4 py-2 rounded-xl text-sm font-medium text-on-surface-variant hover:bg-surface-container transition-colors"
              >
                Cancelar
              </button>
              <button
                disabled={busy}
                onClick={confirm === 'lock' ? handleLock : handleRevoke}
                className={`px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${
                  confirm === 'lock' && issuer.isActive
                    ? 'bg-red-500 text-white hover:bg-red-600'
                    : 'bg-primary text-white hover:brightness-110'
                }`}
              >
                {busy ? 'Procesando…' : 'Confirmar'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Data */}
        <div className="lg:col-span-2 space-y-4">
          {/* Stats */}
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            <MiniStat icon="receipt_long"  label="Facturas"        value={issuer.invoiceCount} />
            <MiniStat icon="group"         label="Clientes"        value={issuer.customerCount} />
            <MiniStat icon="verified"      label="Aceptadas AEAT"  value={issuer.acceptedByAeat} color="text-green-600" />
            <MiniStat icon="cancel"        label="Rechazadas AEAT" value={issuer.rejectedByAeat} color={issuer.rejectedByAeat > 0 ? 'text-red-500' : undefined} />
            <MiniStat icon="schedule"      label="Pendientes AEAT" value={issuer.pendingAeat}    color={issuer.pendingAeat > 0 ? 'text-yellow-600' : undefined} />
          </div>

          {/* Fiscal data */}
          <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/5 p-5 space-y-3">
            <h3 className="text-[12px] font-bold uppercase tracking-widest text-on-surface-variant">Datos fiscales</h3>
            <DataRow label="Razón Social"  value={issuer.name} />
            {issuer.tradeName && <DataRow label="Nombre comercial" value={issuer.tradeName} />}
            <DataRow label="NIF/CIF"       value={issuer.taxId} mono />
            <DataRow label="Email"         value={issuer.email} />
            {issuer.phone && <DataRow label="Teléfono" value={issuer.phone} />}
            <DataRow label="Dirección"     value={`${issuer.address}, ${issuer.postalCode} ${issuer.city} (${issuer.provinceCode})`} />
            <DataRow label="País"          value={issuer.countryCode} />
            <DataRow label="Alta"          value={new Date(issuer.createdAt).toLocaleDateString('es-ES', { year: 'numeric', month: 'long', day: 'numeric' })} />
          </div>

          {/* Certificate */}
          <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/5 p-5 space-y-3">
            <h3 className="text-[12px] font-bold uppercase tracking-widest text-on-surface-variant">Certificado FNMT</h3>
            <div className="flex items-center gap-3">
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                issuer.hasCertificate ? 'bg-green-50' : 'bg-surface-container'
              }`}>
                <Icon name={issuer.hasCertificate ? 'verified_user' : 'no_encryption'} size={16}
                  className={issuer.hasCertificate ? 'text-green-600' : 'text-on-surface-variant'} />
              </div>
              <div>
                <p className="text-[13px] font-medium text-on-surface">
                  {issuer.hasCertificate ? 'Certificado configurado' : 'Sin certificado'}
                </p>
                {issuer.certThumbprint && (
                  <p className="text-[11px] text-on-surface-variant font-mono truncate max-w-xs">
                    {issuer.certThumbprint}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Session */}
          <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/5 p-5 space-y-3">
            <h3 className="text-[12px] font-bold uppercase tracking-widest text-on-surface-variant">Sesión activa</h3>
            {issuer.hasActiveSession ? (
              <div className="flex items-center gap-3">
                <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                <p className="text-[13px] text-on-surface">
                  Sesión activa · expira{' '}
                  {issuer.sessionExpiresAt
                    ? new Date(issuer.sessionExpiresAt).toLocaleString('es-ES')
                    : '—'}
                </p>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <div className="w-2 h-2 rounded-full bg-outline-variant" />
                <p className="text-[13px] text-on-surface-variant">Sin sesión activa</p>
              </div>
            )}
          </div>
        </div>

        {/* Right: Audit trail */}
        <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/5 p-5">
          <h3 className="text-[12px] font-bold uppercase tracking-widest text-on-surface-variant mb-4">
            Últimas acciones
          </h3>
          {issuer.recentAuditLogs.length === 0 ? (
            <p className="text-[12px] text-on-surface-variant">Sin registros de auditoría</p>
          ) : (
            <div className="space-y-3">
              {issuer.recentAuditLogs.map((log) => (
                <div key={log.id} className="border-l-2 border-outline-variant/20 pl-3">
                  <p className="text-[11px] font-semibold text-on-surface">{log.action}</p>
                  <p className="text-[10px] text-on-surface-variant">
                    {new Date(log.createdAt).toLocaleString('es-ES')}
                    {log.ipAddress ? ` · ${log.ipAddress}` : ''}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </motion.div>
  )
}

function MiniStat({ icon, label, value, color }: { icon: string; label: string; value: number; color?: string }) {
  return (
    <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/5 px-4 py-3">
      <p className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">{label}</p>
      <div className="flex items-center gap-1.5">
        <Icon name={icon} size={14} className={color ?? 'text-on-surface-variant'} />
        <span className={`text-xl font-semibold tabular-nums ${color ?? 'text-on-surface'}`}>{value}</span>
      </div>
    </div>
  )
}

function DataRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-[12px] text-on-surface-variant flex-shrink-0">{label}</span>
      <span className={`text-[12px] text-on-surface text-right ${mono ? 'font-mono' : ''}`}>{value}</span>
    </div>
  )
}
