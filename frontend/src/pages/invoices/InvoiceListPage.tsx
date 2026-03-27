import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Icon } from '../../components/ui/Icon'
import { useInvoices } from '../../hooks/useInvoices'
import { formatEuro, formatDate } from '../../utils/formatters'
import type { InvoiceStatus } from '../../types/invoice.types'

const STATUS_OPTIONS = [
  { value: '', label: 'Todas' },
  { value: 'Draft', label: 'Borradores' },
  { value: 'Issued', label: 'Emitidas' },
  { value: 'Submitted', label: 'En AEAT' },
  { value: 'Accepted', label: 'Aceptadas' },
  { value: 'Cancelled', label: 'Anuladas' },
]

const statusConfig: Record<InvoiceStatus, { label: string; bg: string; text: string }> = {
  Draft: { label: 'Borrador', bg: 'bg-surface-container-high', text: 'text-on-surface-variant' },
  Issued: { label: 'Emitida', bg: 'bg-tertiary-fixed', text: 'text-on-tertiary-fixed-variant' },
  Submitted: { label: 'Enviada', bg: 'bg-secondary-fixed', text: 'text-on-secondary-fixed-variant' },
  Accepted: { label: 'Aceptada', bg: 'bg-primary-fixed', text: 'text-on-primary-fixed-variant' },
  Rejected: { label: 'Rechazada', bg: 'bg-error-container', text: 'text-on-error-container' },
  Cancelled: { label: 'Anulada', bg: 'bg-error-container', text: 'text-on-error-container' },
}

export default function InvoiceListPage() {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')

  const { data, isLoading } = useInvoices({
    search: search || undefined,
    status: statusFilter || undefined,
  })

  return (
    <div>
      {/* Header */}
      <div className="flex items-start justify-between mb-8">
        <div>
          <h1 className="text-[2.75rem] font-semibold tracking-[-0.04em] leading-none text-on-surface">Facturas</h1>
          <p className="text-[15px] text-on-surface-variant mt-2">
            {data?.totalCount ? `${data.totalCount} en total` : 'Todas tus facturas'}
          </p>
        </div>
        <button
          onClick={() => navigate('/invoices/new')}
          className="flex items-center gap-2 bg-primary text-white font-semibold px-5 py-2.5 rounded-full shadow-sm hover:brightness-110 transition-all duration-200 text-sm"
        >
          <Icon name="add" size={18} className="text-white" />
          Nueva factura
        </button>
      </div>

      {/* Search + Filters */}
      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <div className="relative flex-1 max-w-xs">
          <Icon name="search" size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar cliente o número..."
            className="w-full h-10 pl-10 pr-4 rounded-xl border-none bg-surface-container-lowest text-[13.5px] text-on-surface placeholder:text-outline/50 focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all shadow-[0_2px_8px_rgba(0,0,0,0.04)]"
          />
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          {STATUS_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              onClick={() => setStatusFilter(opt.value)}
              className={`h-9 px-4 rounded-full text-[13px] font-medium transition-all duration-150 ${
                statusFilter === opt.value
                  ? 'bg-primary text-white shadow-sm'
                  : 'bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      {isLoading ? (
        <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/5">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="flex items-center gap-4 px-6 py-4 border-b border-outline-variant/5 last:border-0 animate-pulse">
              <div className="h-8 w-8 bg-surface-container rounded-full flex-shrink-0" />
              <div className="h-3 bg-surface-container rounded-full flex-1 max-w-[160px]" />
              <div className="h-3 bg-surface-container rounded-full flex-1 max-w-[120px]" />
              <div className="h-3 bg-surface-container rounded-full w-20 ml-auto" />
            </div>
          ))}
        </div>
      ) : !data?.items.length ? (
        <EmptyState hasSearch={!!search} onNew={() => navigate('/invoices/new')} />
      ) : (
        <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/5 shadow-[0_4px_20px_rgba(0,0,0,0.02)] overflow-hidden">
          {/* Table header */}
          <div className="grid grid-cols-[auto_2fr_1fr_1fr_auto_auto] gap-4 px-6 py-3 border-b border-outline-variant/10">
            {['', 'Cliente', 'Número', 'Fecha', 'Estado', 'Total'].map((h) => (
              <span key={h} className="text-[0.6875rem] font-semibold text-on-surface-variant uppercase tracking-wider">
                {h}
              </span>
            ))}
          </div>

          {/* Rows */}
          {data.items.map((inv, i) => {
            const initials = (inv.counterpartyName ?? '?').charAt(0).toUpperCase()
            const cfg = statusConfig[inv.status]
            return (
              <motion.div
                key={inv.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: i * 0.025 }}
                onClick={() => navigate(`/invoices/${inv.id}`)}
                className="grid grid-cols-[auto_2fr_1fr_1fr_auto_auto] gap-4 items-center px-6 py-3.5 hover:bg-surface-container-low cursor-pointer transition-colors border-b border-outline-variant/5 last:border-0"
              >
                <div className="h-8 w-8 rounded-full bg-primary-fixed flex items-center justify-center text-on-primary-fixed-variant text-xs font-bold flex-shrink-0">
                  {initials}
                </div>
                <div className="min-w-0">
                  <p className="text-[13.5px] font-medium text-on-surface truncate">{inv.counterpartyName}</p>
                  <p className="text-[12px] text-on-surface-variant mt-0.5 truncate">{inv.counterpartyNif}</p>
                </div>
                <span className="text-[13px] font-mono text-on-surface-variant">{inv.fullNumber}</span>
                <span className="text-[13px] text-on-surface-variant">{formatDate(inv.issueDate)}</span>
                <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold ${cfg.bg} ${cfg.text}`}>
                  {cfg.label}
                </span>
                <span className="text-[14px] font-semibold text-on-surface tabular-nums text-right">
                  {formatEuro(inv.totalAmount)}
                </span>
              </motion.div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function EmptyState({ hasSearch, onNew }: { hasSearch: boolean; onNew: () => void }) {
  return (
    <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/5 flex flex-col items-center justify-center py-24 text-center">
      <div className="h-16 w-16 rounded-3xl bg-surface-container flex items-center justify-center mb-5">
        <Icon name="description" size={32} className="text-outline-variant" />
      </div>
      <h3 className="text-[16px] font-semibold text-on-surface mb-1.5">
        {hasSearch ? 'Sin resultados' : 'Aún no hay facturas'}
      </h3>
      <p className="text-[13.5px] text-on-surface-variant max-w-[240px] leading-relaxed mb-6">
        {hasSearch
          ? 'Prueba con otro nombre o número de factura.'
          : 'Crea tu primera factura en menos de 10 segundos.'}
      </p>
      {!hasSearch && (
        <button
          onClick={onNew}
          className="flex items-center gap-2 bg-primary text-white font-semibold px-5 py-2.5 rounded-full text-sm hover:brightness-110 transition-all"
        >
          <Icon name="add" size={16} className="text-white" />
          Crear factura
        </button>
      )}
    </div>
  )
}
