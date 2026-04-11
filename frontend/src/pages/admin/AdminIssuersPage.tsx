import { useEffect, useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Icon } from '../../components/ui/Icon'
import { adminApi, type AdminIssuerSummary } from '../../api/admin'

export default function AdminIssuersPage() {
  const navigate = useNavigate()

  const [items, setItems]     = useState<AdminIssuerSummary[]>([])
  const [total, setTotal]     = useState(0)
  const [page, setPage]       = useState(1)
  const [search, setSearch]   = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState<string | null>(null)

  const pageSize = 25

  const load = useCallback(async (p: number, s: string) => {
    setLoading(true)
    setError(null)
    try {
      const res = await adminApi.getIssuers(p, pageSize, s || undefined)
      setItems(res.items)
      setTotal(res.total)
    } catch {
      setError('No se pudieron cargar los emisores.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load(page, search) }, [load, page, search])

  const handleSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearch(e.target.value)
    setPage(1)
  }

  const totalPages = Math.ceil(total / pageSize)

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="space-y-6"
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-on-surface">Emisores</h1>
          <p className="text-sm text-on-surface-variant mt-0.5">
            {total.toLocaleString('es-ES')} cuenta{total !== 1 ? 's' : ''} registrada{total !== 1 ? 's' : ''}
          </p>
        </div>
      </div>

      {/* Search */}
      <div className="relative">
        <Icon name="search" size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-on-surface-variant pointer-events-none" />
        <input
          type="text"
          placeholder="Buscar por nombre, NIF/CIF o email…"
          value={search}
          onChange={handleSearch}
          className="w-full pl-10 pr-4 py-2.5 bg-surface-container-lowest border border-outline-variant/20 rounded-xl text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
      </div>

      {/* Table */}
      <div className="bg-surface-container-lowest rounded-[24px] border border-outline-variant/5 overflow-hidden">
        {/* Header row */}
        <div className="grid grid-cols-[1fr_1fr_auto_auto_auto_auto_auto] gap-4 px-6 py-3 border-b border-outline-variant/10">
          {['Razón Social / NIF', 'Email', 'Facturas', 'Clientes', 'Estado', 'Sesión', ''].map((h) => (
            <span key={h} className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">{h}</span>
          ))}
        </div>

        {loading && (
          <div className="flex items-center justify-center py-16">
            <Icon name="progress_activity" size={24} className="text-primary animate-spin" />
          </div>
        )}

        {error && (
          <div className="flex items-center gap-3 px-6 py-5 text-sm text-on-error-container">
            <Icon name="error" size={16} />
            {error}
          </div>
        )}

        {!loading && !error && items.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 text-on-surface-variant">
            <Icon name="search_off" size={32} className="mb-3 opacity-40" />
            <p className="text-sm">No se encontraron emisores</p>
          </div>
        )}

        {!loading && !error && items.map((issuer) => (
          <div
            key={issuer.id}
            onClick={() => navigate(`/admin/issuers/${issuer.id}`)}
            className="grid grid-cols-[1fr_1fr_auto_auto_auto_auto_auto] gap-4 items-center px-6 py-4 border-b border-outline-variant/5 last:border-0 hover:bg-surface-container cursor-pointer transition-colors"
          >
            {/* Name + TaxId */}
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-on-surface truncate">{issuer.name}</p>
              <p className="text-[11px] text-on-surface-variant font-mono">{issuer.taxId}</p>
            </div>

            {/* Email */}
            <p className="text-[12px] text-on-surface-variant truncate">{issuer.email}</p>

            {/* Invoice count */}
            <span className="text-[12px] text-on-surface-variant text-right tabular-nums">
              {issuer.invoiceCount}
            </span>

            {/* Customer count */}
            <span className="text-[12px] text-on-surface-variant text-right tabular-nums">
              {issuer.customerCount}
            </span>

            {/* Active badge */}
            <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-bold ${
              issuer.isActive
                ? 'bg-green-50 text-green-700'
                : 'bg-red-50 text-red-600'
            }`}>
              <span className={`w-1.5 h-1.5 rounded-full ${issuer.isActive ? 'bg-green-500' : 'bg-red-400'}`} />
              {issuer.isActive ? 'Activo' : 'Bloqueado'}
            </span>

            {/* Session badge */}
            <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-bold ${
              issuer.hasActiveSession
                ? 'bg-blue-50 text-blue-700'
                : 'bg-surface-container text-on-surface-variant'
            }`}>
              <Icon name={issuer.hasActiveSession ? 'devices' : 'logout'} size={12} />
              {issuer.hasActiveSession ? 'Online' : 'Sin sesión'}
            </span>

            {/* Arrow */}
            <Icon name="chevron_right" size={16} className="text-on-surface-variant" />
          </div>
        ))}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-on-surface-variant">
          <p>Página {page} de {totalPages} · {total} total</p>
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
