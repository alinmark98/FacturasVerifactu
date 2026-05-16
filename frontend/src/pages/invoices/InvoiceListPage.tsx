import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { SlidersHorizontal, X, ChevronLeft, ChevronRight, FileDown, Download, Loader2 } from 'lucide-react'
import { Icon } from '../../components/ui/Icon'
import { useInvoices } from '../../hooks/useInvoices'
import { useAuthStore } from '../../store/authStore'
import { formatEuro, formatDate } from '../../utils/formatters'
import {
  bulkDownloadInvoicesPdf,
  bulkDownloadInvoicesXml,
  type InvoiceRef,
} from '../../utils/bulkDownload'
import type { InvoiceStatus, InvoiceSummary } from '../../types/invoice.types'

const PAGE_SIZE = 50

const STATUS_OPTIONS = [
  { value: '',           label: 'Todas'      },
  { value: 'Draft',      label: 'Borrador'   },
  { value: 'Proforma',   label: 'Proforma'   },
  { value: 'Issued',     label: 'Emitida'    },
  { value: 'Submitted',  label: 'En AEAT'    },
  { value: 'Accepted',   label: 'Aceptada'   },
  { value: 'Rejected',   label: 'Rechazada'  },
  { value: 'Cancelled',  label: 'Anulada'    },
  { value: 'Voided',     label: 'Anulada (AEAT)' },
  { value: 'Rectified',  label: 'Rectificada'},
]

const STATUS_CFG: Record<InvoiceStatus, { label: string; bg: string; text: string; dot: string }> = {
  Draft:     { label: 'Borrador',       bg: 'bg-gray-100',    text: 'text-gray-500',    dot: 'bg-gray-400'    },
  Proforma:  { label: 'Proforma',       bg: 'bg-amber-50',    text: 'text-amber-700',   dot: 'bg-amber-500'   },
  Issued:    { label: 'Emitida',        bg: 'bg-blue-50',     text: 'text-blue-700',    dot: 'bg-blue-500'    },
  Submitted: { label: 'Enviada',        bg: 'bg-violet-50',   text: 'text-violet-700',  dot: 'bg-violet-500'  },
  Accepted:  { label: 'Aceptada',       bg: 'bg-emerald-50',  text: 'text-emerald-700', dot: 'bg-emerald-500' },
  Rejected:  { label: 'Rechazada',      bg: 'bg-red-50',      text: 'text-red-700',     dot: 'bg-red-500'     },
  Cancelled: { label: 'Anulada',        bg: 'bg-amber-50',    text: 'text-amber-700',   dot: 'bg-amber-500'   },
  Voided:    { label: 'Anulada (AEAT)', bg: 'bg-red-50',      text: 'text-red-700',     dot: 'bg-red-500'     },
  Rectified: { label: 'Rectificada',    bg: 'bg-gray-100',    text: 'text-gray-500',    dot: 'bg-gray-400'    },
}

function fmtFilterDate(iso: string) {
  if (!iso) return ''
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

function toUtcDay(iso: string) {
  return iso ? iso + 'T00:00:00Z' : undefined
}

function toRef(inv: InvoiceSummary): InvoiceRef {
  return { id: inv.id, invoiceNumber: inv.invoiceNumber, seriesCode: inv.seriesCode, status: inv.status }
}

export default function InvoiceListPage() {
  const navigate   = useNavigate()
  const issuerId   = useAuthStore((s) => s.user?.tenantId ?? '')

  const [search,       setSearch]       = useState('')
  const [filtersOpen,  setFiltersOpen]  = useState(false)
  const [statusFilter, setStatusFilter] = useState('')
  const [dateFrom,     setDateFrom]     = useState('')
  const [dateTo,       setDateTo]       = useState('')
  const [page,         setPage]         = useState(1)
  const [selectedIds,  setSelectedIds]  = useState<Set<string>>(new Set())
  const [downloading,  setDownloading]  = useState<'pdf' | 'xml' | null>(null)

  const activeFilterCount = [statusFilter, dateFrom, dateTo].filter(Boolean).length

  const { data, isLoading } = useInvoices({
    search:   search || undefined,
    status:   statusFilter || undefined,
    dateFrom: toUtcDay(dateFrom),
    dateTo:   toUtcDay(dateTo),
    page,
    pageSize: PAGE_SIZE,
  })

  const items      = data?.items      ?? []
  const totalCount = data?.totalCount ?? 0
  const totalPages = data?.totalPages ?? 1

  function applyFilter(fn: () => void) {
    fn()
    setPage(1)
  }

  function clearAll() {
    setStatusFilter('')
    setDateFrom('')
    setDateTo('')
    setPage(1)
  }

  function toggleSelect(id: string, e: React.MouseEvent) {
    e.stopPropagation()
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const allSelected   = items.length > 0 && items.every((inv) => selectedIds.has(inv.id))
  const someSelected  = items.some((inv) => selectedIds.has(inv.id))

  function toggleSelectAll(e: React.MouseEvent) {
    e.stopPropagation()
    if (allSelected) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(items.map((inv) => inv.id)))
    }
  }

  const selectedRefs = items
    .filter((inv) => selectedIds.has(inv.id))
    .map(toRef)

  async function handleBulkPdf() {
    if (!selectedRefs.length) return
    setDownloading('pdf')
    try {
      await bulkDownloadInvoicesPdf(selectedRefs, issuerId)
    } catch (err) {
      console.error('Bulk PDF error:', err)
      alert('Error al generar los PDFs.')
    } finally {
      setDownloading(null)
    }
  }

  async function handleBulkXml() {
    if (!selectedRefs.length) return
    const xmlRefs = selectedRefs.filter((r) =>
      ['Issued', 'Submitted', 'Accepted'].includes(r.status),
    )
    if (!xmlRefs.length) {
      alert('Solo se puede descargar XML de facturas emitidas, enviadas o aceptadas.')
      return
    }
    setDownloading('xml')
    try {
      await bulkDownloadInvoicesXml(xmlRefs)
    } catch (err) {
      console.error('Bulk XML error:', err)
      alert('Error al descargar los XMLs.')
    } finally {
      setDownloading(null)
    }
  }

  return (
    <div>
      {/* Header */}
      <div className="flex items-start justify-between mb-8">
        <div>
          <h1 className="text-[2.75rem] font-semibold tracking-[-0.04em] leading-none text-on-surface">
            Facturas
          </h1>
          <p className="text-[15px] text-on-surface-variant mt-2">
            {totalCount ? `${totalCount} en total` : 'Todas tus facturas'}
          </p>
        </div>
        <button
          onClick={() => navigate('/invoices/new')}
          className="flex items-center gap-2 bg-primary text-white font-semibold px-5 py-2.5 rounded-full shadow-sm hover:brightness-110 transition-all text-sm"
        >
          <Icon name="add" size={18} className="text-white" />
          Nueva factura
        </button>
      </div>

      {/* Search + Filtros button */}
      <div className="flex gap-2 mb-2">
        <div className="relative flex-1 max-w-sm">
          <Icon name="search" size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant" />
          <input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1) }}
            placeholder="Buscar cliente o número..."
            className="w-full h-10 pl-10 pr-4 rounded-xl border-none bg-surface-container-lowest text-[13.5px] text-on-surface placeholder:text-outline/50 focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all shadow-[0_2px_8px_rgba(0,0,0,0.04)]"
          />
        </div>

        <button
          onClick={() => setFiltersOpen((v) => !v)}
          className={`relative flex items-center gap-2 h-10 px-4 rounded-xl text-[13px] font-semibold transition-all ${
            filtersOpen
              ? 'bg-primary text-white'
              : 'bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container shadow-[0_2px_8px_rgba(0,0,0,0.04)]'
          }`}
        >
          <SlidersHorizontal className="h-4 w-4" />
          Filtros
          {activeFilterCount > 0 && (
            <span className={`flex items-center justify-center rounded-full text-[10px] font-bold ${
              filtersOpen ? 'bg-white text-primary' : 'bg-primary text-white'
            } min-w-[1.125rem] px-1`}>
              {activeFilterCount}
            </span>
          )}
        </button>
      </div>

      {/* Filter panel */}
      <AnimatePresence>
        {filtersOpen && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.15 }}
            className="mb-3 p-4 bg-surface-container-lowest rounded-2xl border border-outline-variant/10 shadow-[0_4px_20px_rgba(0,0,0,0.04)] space-y-4"
          >
            {/* Estado */}
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-on-surface-variant mb-2">Estado</p>
              <div className="flex flex-wrap gap-1.5">
                {STATUS_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => applyFilter(() => setStatusFilter(opt.value))}
                    className={`h-8 px-3.5 rounded-full text-[12.5px] font-medium transition-all ${
                      statusFilter === opt.value
                        ? 'bg-primary text-white shadow-sm'
                        : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Período */}
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-on-surface-variant mb-2">Período</p>
              <div className="flex items-end gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] text-on-surface-variant">Desde</label>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => applyFilter(() => setDateFrom(e.target.value))}
                    className="h-9 px-3 rounded-xl border border-outline-variant/20 bg-surface text-[13px] text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] text-on-surface-variant">Hasta</label>
                  <input
                    type="date"
                    value={dateTo}
                    min={dateFrom || undefined}
                    onChange={(e) => applyFilter(() => setDateTo(e.target.value))}
                    className="h-9 px-3 rounded-xl border border-outline-variant/20 bg-surface text-[13px] text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                  />
                </div>
                {activeFilterCount > 0 && (
                  <button
                    onClick={clearAll}
                    className="h-9 text-[12px] text-primary font-semibold hover:underline"
                  >
                    Limpiar todo
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Active filter chips */}
      {activeFilterCount > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-4">
          {statusFilter && (
            <Chip
              label={`Estado: ${STATUS_OPTIONS.find((o) => o.value === statusFilter)?.label}`}
              onRemove={() => applyFilter(() => setStatusFilter(''))}
            />
          )}
          {dateFrom && (
            <Chip label={`Desde: ${fmtFilterDate(dateFrom)}`} onRemove={() => applyFilter(() => setDateFrom(''))} />
          )}
          {dateTo && (
            <Chip label={`Hasta: ${fmtFilterDate(dateTo)}`} onRemove={() => applyFilter(() => setDateTo(''))} />
          )}
        </div>
      )}

      {/* Table */}
      {isLoading ? (
        <Skeleton />
      ) : !items.length ? (
        <EmptyState hasFilters={!!search || activeFilterCount > 0} onClear={clearAll} onNew={() => navigate('/invoices/new')} />
      ) : (
        <>
          <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/5 shadow-[0_4px_20px_rgba(0,0,0,0.02)] overflow-hidden">
            {/* Header row — columns: checkbox | avatar-space | cliente | número | fecha | estado | total */}
            <div className="grid grid-cols-[2.5rem_2.5rem_1fr_9rem_9rem_9rem_9rem] items-center px-4 py-3 border-b border-outline-variant/10">
              <div className="flex items-center justify-center">
                <input
                  type="checkbox"
                  checked={allSelected}
                  ref={(el) => { if (el) el.indeterminate = someSelected && !allSelected }}
                  onChange={() => {}}
                  onClick={toggleSelectAll}
                  className="h-4 w-4 rounded border-outline-variant/40 text-primary accent-primary cursor-pointer"
                />
              </div>
              <div />
              {[
                { label: 'Cliente',  align: 'text-left'   },
                { label: 'Número',   align: 'text-center' },
                { label: 'Fecha',    align: 'text-center' },
                { label: 'Estado',   align: 'text-center' },
                { label: 'Total',    align: 'text-right'  },
              ].map(({ label, align }) => (
                <span key={label} className={`text-[0.6875rem] font-bold text-on-surface-variant uppercase tracking-wider ${align}`}>
                  {label}
                </span>
              ))}
            </div>

            {items.map((inv, i) => {
              const initials = (inv.customerName || '?').charAt(0).toUpperCase()
              const cfg      = STATUS_CFG[inv.status]
              const fullNum  = inv.invoiceNumber
                ? `${inv.seriesCode}-${inv.invoiceNumber}`
                : '—'
              const selected = selectedIds.has(inv.id)
              return (
                <motion.div
                  key={inv.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: i * 0.02 }}
                  onClick={() => navigate(`/invoices/${inv.id}`)}
                  className={`grid grid-cols-[2.5rem_2.5rem_1fr_9rem_9rem_9rem_9rem] items-center px-4 py-3.5 cursor-pointer transition-colors border-b border-outline-variant/5 last:border-0 ${
                    selected
                      ? 'bg-primary-fixed/30 hover:bg-primary-fixed/40'
                      : 'hover:bg-surface-container-low'
                  }`}
                >
                  {/* Checkbox */}
                  <div className="flex items-center justify-center" onClick={(e) => toggleSelect(inv.id, e)}>
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => {}}
                      className="h-4 w-4 rounded border-outline-variant/40 text-primary accent-primary cursor-pointer"
                    />
                  </div>

                  {/* Avatar */}
                  <div className="flex items-center justify-center">
                    <div className="h-8 w-8 rounded-full bg-primary-fixed flex items-center justify-center text-on-primary-fixed-variant text-xs font-bold flex-shrink-0">
                      {initials}
                    </div>
                  </div>

                  {/* Cliente */}
                  <div className="min-w-0 pr-4">
                    <p className="text-[13.5px] font-medium text-on-surface truncate">{inv.customerName}</p>
                    <p className="text-[11.5px] text-on-surface-variant mt-0.5 truncate font-mono">{inv.customerTaxId}</p>
                  </div>

                  {/* Número */}
                  <span className="text-[12.5px] font-mono text-on-surface-variant text-center">{fullNum}</span>

                  {/* Fecha */}
                  <span className="text-[13px] text-on-surface-variant text-center">{formatDate(inv.issueDate)}</span>

                  {/* Estado */}
                  <div className="flex items-center justify-center">
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-semibold ${cfg.bg} ${cfg.text}`}>
                      <span className={`h-1.5 w-1.5 rounded-full flex-shrink-0 ${cfg.dot}`} />
                      {cfg.label}
                    </span>
                  </div>

                  {/* Total */}
                  <span className="text-[13.5px] font-semibold text-on-surface tabular-nums text-right pr-1">
                    {formatEuro(inv.totalAmount)}
                  </span>
                </motion.div>
              )
            })}
          </div>

          <Pagination
            page={page}
            totalPages={totalPages}
            totalCount={totalCount}
            pageSize={PAGE_SIZE}
            onPrev={() => setPage((p) => Math.max(1, p - 1))}
            onNext={() => setPage((p) => Math.min(totalPages, p + 1))}
          />
        </>
      )}

      {/* Floating action bar */}
      <AnimatePresence>
        {selectedIds.size > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-3 rounded-2xl bg-on-surface text-surface shadow-[0_8px_32px_rgba(0,0,0,0.24)] whitespace-nowrap"
          >
            <span className="text-[13px] font-semibold text-surface/80 pl-1">
              {selectedIds.size} {selectedIds.size === 1 ? 'seleccionada' : 'seleccionadas'}
            </span>

            <div className="w-px h-5 bg-surface/20" />

            <button
              onClick={handleBulkPdf}
              disabled={!!downloading}
              className="flex items-center gap-1.5 h-8 px-3 rounded-xl bg-surface/10 hover:bg-surface/20 text-surface text-[13px] font-medium transition-colors disabled:opacity-50"
            >
              {downloading === 'pdf'
                ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                : <FileDown className="h-3.5 w-3.5" />
              }
              PDF
            </button>

            <button
              onClick={handleBulkXml}
              disabled={!!downloading}
              className="flex items-center gap-1.5 h-8 px-3 rounded-xl bg-surface/10 hover:bg-surface/20 text-surface text-[13px] font-medium transition-colors disabled:opacity-50"
            >
              {downloading === 'xml'
                ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                : <Download className="h-3.5 w-3.5" />
              }
              XML
            </button>

            <div className="w-px h-5 bg-surface/20" />

            <button
              onClick={() => setSelectedIds(new Set())}
              className="h-7 w-7 rounded-xl flex items-center justify-center hover:bg-surface/20 transition-colors"
            >
              <X className="h-4 w-4 text-surface/70" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ── Sub-components ────────────────────────────────────────────────────────────

function Chip({ label, onRemove }: { label: string | undefined; onRemove: () => void }) {
  return (
    <span className="inline-flex items-center gap-1.5 pl-3 pr-2 py-1 rounded-full bg-primary-fixed text-on-primary-fixed-variant text-[12px] font-medium">
      {label}
      <button onClick={onRemove} className="hover:opacity-70 transition-opacity">
        <X className="h-3 w-3" />
      </button>
    </span>
  )
}

function Pagination({
  page, totalPages, totalCount, pageSize, onPrev, onNext,
}: {
  page: number; totalPages: number; totalCount: number
  pageSize: number; onPrev: () => void; onNext: () => void
}) {
  const from = Math.min((page - 1) * pageSize + 1, totalCount)
  const to   = Math.min(page * pageSize, totalCount)
  return (
    <div className="flex items-center justify-between mt-4 text-[13px] text-on-surface-variant">
      <span>Mostrando {from}–{to} de {totalCount}</span>
      <div className="flex items-center gap-1">
        <button
          onClick={onPrev}
          disabled={page <= 1}
          className="flex items-center gap-1 px-3 py-1.5 rounded-xl hover:bg-surface-container transition-colors disabled:opacity-30 disabled:cursor-not-allowed font-medium"
        >
          <ChevronLeft className="h-4 w-4" /> Anterior
        </button>
        <span className="px-3 py-1.5 rounded-xl bg-surface-container font-semibold text-on-surface text-[12px]">
          {page} / {totalPages}
        </span>
        <button
          onClick={onNext}
          disabled={page >= totalPages}
          className="flex items-center gap-1 px-3 py-1.5 rounded-xl hover:bg-surface-container transition-colors disabled:opacity-30 disabled:cursor-not-allowed font-medium"
        >
          Siguiente <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}

function Skeleton() {
  return (
    <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/5">
      {[...Array(5)].map((_, i) => (
        <div key={i} className="grid grid-cols-[2.5rem_2.5rem_1fr_9rem_9rem_9rem_9rem] items-center px-4 py-4 border-b border-outline-variant/5 last:border-0 animate-pulse gap-2">
          <div className="h-4 w-4 bg-surface-container rounded mx-auto" />
          <div className="h-8 w-8 bg-surface-container rounded-full mx-auto" />
          <div className="h-3 bg-surface-container rounded-full w-36" />
          <div className="h-3 bg-surface-container rounded-full w-16 mx-auto" />
          <div className="h-3 bg-surface-container rounded-full w-20 mx-auto" />
          <div className="h-6 bg-surface-container rounded-full w-20 mx-auto" />
          <div className="h-3 bg-surface-container rounded-full w-16 ml-auto" />
        </div>
      ))}
    </div>
  )
}

function EmptyState({ hasFilters, onClear, onNew }: { hasFilters: boolean; onClear: () => void; onNew: () => void }) {
  return (
    <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/5 flex flex-col items-center justify-center py-24 text-center">
      <div className="h-16 w-16 rounded-3xl bg-surface-container flex items-center justify-center mb-5">
        <Icon name="description" size={32} className="text-outline-variant" />
      </div>
      <h3 className="text-[16px] font-semibold text-on-surface mb-1.5">
        {hasFilters ? 'Sin resultados' : 'Aún no hay facturas'}
      </h3>
      <p className="text-[13.5px] text-on-surface-variant max-w-[240px] leading-relaxed mb-6">
        {hasFilters
          ? 'Ninguna factura coincide con los filtros aplicados.'
          : 'Crea tu primera factura en menos de un minuto.'}
      </p>
      {hasFilters ? (
        <button onClick={onClear} className="text-[13px] text-primary font-semibold hover:underline">
          Limpiar filtros
        </button>
      ) : (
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
