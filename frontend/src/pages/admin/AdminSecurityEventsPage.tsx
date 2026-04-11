import { useEffect, useState, useCallback } from 'react'
import { motion } from 'framer-motion'
import { Icon } from '../../components/ui/Icon'
import { adminApi, type AdminAuditLog } from '../../api/admin'

const ACTION_BADGE: Record<string, string> = {
  ADMIN_ACCOUNT_LOCKED:     'bg-red-100 text-red-700',
  ADMIN_ACCOUNT_UNLOCKED:   'bg-green-100 text-green-700',
  ADMIN_SESSION_REVOKED:    'bg-orange-100 text-orange-700',
  ADMIN_REVOKE_ALL_SESSIONS:'bg-red-200 text-red-800',
}

function getBadgeClass(action: string) {
  return ACTION_BADGE[action] ?? 'bg-surface-variant text-on-surface-variant'
}

export default function AdminSecurityEventsPage() {
  const [items, setItems]     = useState<AdminAuditLog[]>([])
  const [total, setTotal]     = useState(0)
  const [page, setPage]       = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState<string | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)

  const pageSize = 50

  const load = useCallback(async (p: number) => {
    setLoading(true)
    try {
      const res = await adminApi.getSecurityEvents(p, pageSize)
      setItems(res.items)
      setTotal(res.total)
    } catch {
      setError('No se pudieron cargar los eventos de seguridad.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load(page) }, [page, load])

  const totalPages = Math.ceil(total / pageSize)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-2xl bg-red-100 flex items-center justify-center">
          <Icon name="security" size={20} className="text-red-600" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-on-surface">Eventos de seguridad</h1>
          <p className="text-sm text-on-surface-variant mt-0.5">Acciones administrativas y alertas de seguridad</p>
        </div>
      </div>

      {/* Nuclear option warning */}
      <div className="flex items-start gap-3 bg-red-50 border border-red-200 rounded-2xl px-5 py-4">
        <Icon name="warning" size={20} className="text-red-600 flex-shrink-0 mt-0.5" />
        <div className="flex-1">
          <p className="text-sm font-semibold text-red-800">Zona de acciones críticas</p>
          <p className="text-xs text-red-700 mt-0.5">
            Las acciones de esta sección afectan a todos los inquilinos. Todas quedan registradas e irrevocablemente auditadas.
          </p>
        </div>
        <RevokeAllButton onRevoked={() => load(1)} />
      </div>

      {error && (
        <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700">
          <Icon name="error" size={16} />
          {error}
        </div>
      )}

      {/* Table */}
      <div className="bg-surface rounded-2xl shadow-elevation-1 overflow-hidden">
        <div className="px-6 py-4 border-b border-outline-variant flex items-center justify-between">
          <h2 className="text-sm font-semibold text-on-surface">
            Registro de eventos <span className="text-on-surface-variant font-normal">({total})</span>
          </h2>
          <button
            onClick={() => load(page)}
            disabled={loading}
            className="text-xs text-primary hover:text-primary/80 flex items-center gap-1"
          >
            <Icon name="refresh" size={14} />
            Actualizar
          </button>
        </div>

        {loading ? (
          <div className="flex justify-center items-center py-12">
            <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3 text-on-surface-variant">
            <Icon name="security" size={40} />
            <p className="text-sm">No hay eventos de seguridad registrados</p>
          </div>
        ) : (
          <div className="divide-y divide-outline-variant">
            {items.map((log) => (
              <motion.div
                key={log.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="px-6 py-4"
              >
                <div
                  className="flex items-start gap-4 cursor-pointer"
                  onClick={() => setExpanded(expanded === log.id ? null : log.id)}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${getBadgeClass(log.action)}`}>
                        {log.action}
                      </span>
                      <span className="text-xs text-on-surface-variant">{log.entityType}</span>
                    </div>
                    <div className="flex items-center gap-3 mt-1.5 text-xs text-on-surface-variant flex-wrap">
                      <span className="flex items-center gap-1">
                        <Icon name="person" size={12} />
                        {log.userEmail}
                      </span>
                      {log.ipAddress && (
                        <span className="flex items-center gap-1">
                          <Icon name="language" size={12} />
                          {log.ipAddress}
                        </span>
                      )}
                      <span className="flex items-center gap-1">
                        <Icon name="schedule" size={12} />
                        {new Date(log.createdAt).toLocaleString('es-ES')}
                      </span>
                    </div>
                  </div>
                  <Icon
                    name={expanded === log.id ? 'expand_less' : 'expand_more'}
                    size={18}
                    className="text-on-surface-variant flex-shrink-0 mt-0.5"
                  />
                </div>

                {expanded === log.id && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    className="mt-3 ml-0 bg-surface-variant/40 rounded-xl px-4 py-3 text-xs font-mono text-on-surface-variant overflow-x-auto"
                  >
                    <p className="text-on-surface-variant/60 mb-1 font-sans font-medium">Payload</p>
                    <pre className="whitespace-pre-wrap break-all">
                      {(() => { try { return JSON.stringify(JSON.parse(log.changesJson), null, 2) } catch { return log.changesJson } })()}
                    </pre>
                    <p className="font-sans mt-2 text-on-surface-variant/60">Entity ID: <span className="text-on-surface">{log.entityId}</span></p>
                  </motion.div>
                )}
              </motion.div>
            ))}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="px-6 py-4 border-t border-outline-variant flex items-center justify-between">
            <p className="text-xs text-on-surface-variant">
              Página {page} de {totalPages} · {total} eventos
            </p>
            <div className="flex gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage(p => p - 1)}
                className="text-xs px-3 py-1.5 rounded-lg border border-outline-variant hover:bg-surface-variant disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Anterior
              </button>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage(p => p + 1)}
                className="text-xs px-3 py-1.5 rounded-lg border border-outline-variant hover:bg-surface-variant disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Siguiente
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Nuclear revoke-all button ─────────────────────────────────────────────────

function RevokeAllButton({ onRevoked }: { onRevoked: () => void }) {
  const [confirming, setConfirming] = useState(false)
  const [loading, setLoading]       = useState(false)
  const [done, setDone]             = useState(false)

  const handleRevoke = async () => {
    setLoading(true)
    try {
      await adminApi.revokeAllSessions()
      setDone(true)
      setConfirming(false)
      onRevoked()
      setTimeout(() => setDone(false), 4000)
    } catch {
      // silently fail — user sees audit log update
    } finally {
      setLoading(false)
    }
  }

  if (done) return (
    <span className="text-xs text-green-700 font-semibold flex items-center gap-1">
      <Icon name="check_circle" size={14} />
      Sesiones revocadas
    </span>
  )

  if (confirming) return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-red-700 font-medium">¿Confirmar?</span>
      <button
        onClick={handleRevoke}
        disabled={loading}
        className="text-xs bg-red-600 text-white px-3 py-1 rounded-lg hover:bg-red-700 disabled:opacity-60"
      >
        {loading ? 'Revocando…' : 'Sí, revocar todo'}
      </button>
      <button
        onClick={() => setConfirming(false)}
        className="text-xs px-3 py-1 rounded-lg border border-outline-variant hover:bg-surface-variant"
      >
        Cancelar
      </button>
    </div>
  )

  return (
    <button
      onClick={() => setConfirming(true)}
      className="text-xs bg-red-600 text-white px-3 py-1.5 rounded-lg hover:bg-red-700 flex items-center gap-1 flex-shrink-0"
    >
      <Icon name="logout" size={14} />
      Revocar todas las sesiones
    </button>
  )
}
