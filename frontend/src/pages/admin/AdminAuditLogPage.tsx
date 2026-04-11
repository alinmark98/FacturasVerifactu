import { useEffect, useState, useCallback } from 'react'
import { motion } from 'framer-motion'
import { Icon } from '../../components/ui/Icon'
import { adminApi, type AdminAuditLog } from '../../api/admin'

const ENTITY_TYPES = ['', 'Invoice', 'Customer', 'Issuer', 'Platform']

export default function AdminAuditLogPage() {
  const [items, setItems]         = useState<AdminAuditLog[]>([])
  const [total, setTotal]         = useState(0)
  const [page, setPage]           = useState(1)
  const [loading, setLoading]     = useState(true)
  const [error, setError]         = useState<string | null>(null)
  const [expanded, setExpanded]   = useState<string | null>(null)

  // Filters
  const [userEmail, setUserEmail]   = useState('')
  const [action, setAction]         = useState('')
  const [entityType, setEntityType] = useState('')
  const [fromDate, setFromDate]     = useState('')
  const [toDate, setToDate]         = useState('')

  const pageSize = 50

  const load = useCallback(async (p: number) => {
    setLoading(true)
    setError(null)
    try {
      const res = await adminApi.getAuditLog({
        page:       p,
        pageSize,
        userEmail:  userEmail   || undefined,
        action:     action      || undefined,
        entityType: entityType  || undefined,
        from:       fromDate    || undefined,
        to:         toDate      || undefined,
      })
      setItems(res.items)
      setTotal(res.total)
    } catch {
      setError('No se pudieron cargar los registros de auditoría.')
    } finally {
      setLoading(false)
    }
  }, [userEmail, action, entityType, fromDate, toDate])

  useEffect(() => { load(page) }, [load, page])

  const handleFilter = (e: React.FormEvent) => {
    e.preventDefault()
    setPage(1)
    load(1)
  }

  const totalPages = Math.ceil(total / pageSize)

  const actionColor = (a: string) => {
    if (a.startsWith('ADMIN_'))    return 'bg-purple-50 text-purple-700'
    if (a.startsWith('SECURITY_')) return 'bg-red-50 text-red-600'
    if (a.includes('ISSUED') || a.includes('ACCEPTED')) return 'bg-green-50 text-green-700'
    if (a.includes('CANCELLED') || a.includes('REJECTED')) return 'bg-red-50 text-red-600'
    return 'bg-surface-container text-on-surface-variant'
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="space-y-6"
    >
      {/* Header */}
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-on-surface">Registro de auditoría</h1>
        <p className="text-sm text-on-surface-variant mt-0.5">
          Trazabilidad completa de todas las acciones en la plataforma · {total.toLocaleString('es-ES')} registros
        </p>
      </div>

      {/* Filters */}
      <form
        onSubmit={handleFilter}
        className="bg-surface-container-lowest rounded-2xl border border-outline-variant/5 p-5"
      >
        <p className="text-[11px] font-bold uppercase tracking-widest text-on-surface-variant mb-3">Filtros</p>
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <input
            type="email"
            placeholder="Email de usuario"
            value={userEmail}
            onChange={(e) => setUserEmail(e.target.value)}
            className="col-span-2 lg:col-span-1 px-3 py-2 text-sm bg-surface-container border border-outline-variant/20 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
          <input
            type="text"
            placeholder="Acción (ej: INVOICE_ISSUED)"
            value={action}
            onChange={(e) => setAction(e.target.value)}
            className="px-3 py-2 text-sm bg-surface-container border border-outline-variant/20 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
          <select
            value={entityType}
            onChange={(e) => setEntityType(e.target.value)}
            className="px-3 py-2 text-sm bg-surface-container border border-outline-variant/20 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            {ENTITY_TYPES.map((t) => (
              <option key={t} value={t}>{t || 'Entidad (todas)'}</option>
            ))}
          </select>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="px-3 py-2 text-sm bg-surface-container border border-outline-variant/20 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="px-3 py-2 text-sm bg-surface-container border border-outline-variant/20 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
        <div className="flex items-center gap-2 mt-3">
          <button
            type="submit"
            className="flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-xl text-sm font-semibold hover:brightness-110 transition-all"
          >
            <Icon name="filter_list" size={15} />
            Filtrar
          </button>
          <button
            type="button"
            onClick={() => {
              setUserEmail(''); setAction(''); setEntityType(''); setFromDate(''); setToDate('')
              setPage(1)
            }}
            className="px-3 py-2 text-sm text-on-surface-variant hover:text-on-surface transition-colors"
          >
            Limpiar
          </button>
        </div>
      </form>

      {/* Table */}
      <div className="bg-surface-container-lowest rounded-[24px] border border-outline-variant/5 overflow-hidden">
        {loading && (
          <div className="flex items-center justify-center py-16">
            <Icon name="progress_activity" size={24} className="text-primary animate-spin" />
          </div>
        )}
        {error && (
          <div className="flex items-center gap-3 px-6 py-5 text-sm text-on-error-container">
            <Icon name="error" size={16} /> {error}
          </div>
        )}
        {!loading && !error && items.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 text-on-surface-variant">
            <Icon name="search_off" size={32} className="mb-3 opacity-40" />
            <p className="text-sm">No se encontraron registros</p>
          </div>
        )}
        {!loading && !error && items.map((log) => {
          const isOpen = expanded === log.id
          return (
            <div key={log.id} className="border-b border-outline-variant/5 last:border-0">
              <div
                className="grid grid-cols-[auto_1fr_auto_auto_auto_auto] gap-4 items-center px-6 py-3 hover:bg-surface-container cursor-pointer transition-colors"
                onClick={() => setExpanded(isOpen ? null : log.id)}
              >
                {/* Timestamp */}
                <span className="text-[11px] text-on-surface-variant font-mono whitespace-nowrap">
                  {new Date(log.createdAt).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'medium' })}
                </span>

                {/* User */}
                <span className="text-[12px] text-on-surface truncate">{log.userEmail}</span>

                {/* Action */}
                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${actionColor(log.action)}`}>
                  {log.action}
                </span>

                {/* Entity */}
                <span className="text-[11px] text-on-surface-variant">{log.entityType}</span>

                {/* IP */}
                <span className="text-[11px] text-on-surface-variant font-mono">
                  {log.ipAddress ?? '—'}
                </span>

                <Icon name={isOpen ? 'expand_less' : 'expand_more'} size={16} className="text-on-surface-variant" />
              </div>

              {isOpen && (
                <div className="px-6 pb-4 pt-1 bg-surface-container/50">
                  <div className="grid grid-cols-2 gap-3 text-[12px]">
                    <div>
                      <p className="font-semibold text-on-surface-variant mb-1">ID Entidad</p>
                      <p className="font-mono text-on-surface">{log.entityId}</p>
                    </div>
                    <div>
                      <p className="font-semibold text-on-surface-variant mb-1">User-Agent</p>
                      <p className="text-on-surface truncate">{log.userAgent ?? '—'}</p>
                    </div>
                    <div className="col-span-2">
                      <p className="font-semibold text-on-surface-variant mb-1">Cambios (JSON)</p>
                      <pre className="bg-surface-container rounded-xl p-3 text-[11px] text-on-surface overflow-x-auto">
                        {(() => {
                          try { return JSON.stringify(JSON.parse(log.changesJson), null, 2) }
                          catch { return log.changesJson }
                        })()}
                      </pre>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-on-surface-variant">
          <p>Página {page} de {totalPages} · {total.toLocaleString('es-ES')} registros</p>
          <div className="flex gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant/20 disabled:opacity-40 hover:bg-surface-container transition-colors text-xs"
            >
              Anterior
            </button>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant/20 disabled:opacity-40 hover:bg-surface-container transition-colors text-xs"
            >
              Siguiente
            </button>
          </div>
        </div>
      )}
    </motion.div>
  )
}
