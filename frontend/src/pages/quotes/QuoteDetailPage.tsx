import { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { FileDown, FileSpreadsheet, Pencil, FileText } from 'lucide-react'
import { Icon } from '../../components/ui/Icon'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import { quotesApi } from '../../api/quotes'
import { useAuthStore } from '../../store/authStore'
import { formatEuro, formatDate } from '../../utils/formatters'
import { exportQuotePdf } from '../../utils/pdfExport'
import type { QuoteDetail, QuoteStatus } from '../../types/quote.types'

const statusConfig: Record<QuoteStatus, { label: string; bg: string; text: string }> = {
  Draft:     { label: 'Borrador',   bg: 'bg-surface-container-high',   text: 'text-on-surface-variant' },
  Sent:      { label: 'Enviado',    bg: 'bg-tertiary-fixed',            text: 'text-on-tertiary-fixed-variant' },
  Accepted:  { label: 'Aceptado',   bg: 'bg-primary-fixed',             text: 'text-on-primary-fixed-variant' },
  Rejected:  { label: 'Rechazado',  bg: 'bg-error-container',           text: 'text-on-error-container' },
  Cancelled: { label: 'Anulado',    bg: 'bg-error-container',           text: 'text-on-error-container' },
}

// ── Excel export ──────────────────────────────────────────────────────────────
// Note: xlsx CE (community edition) does not support embedding images.
// The logo is intentionally omitted; issuerName is shown as a text header instead.
async function exportExcel(quote: QuoteDetail, issuerName: string) {
  const XLSX = await import('xlsx')

  const rows = [
    [issuerName, '', '', '', '', '', ''],
    ['PRESUPUESTO', '', '', '', '', '', ''],
    [`Nº: ${quote.seriesCode}-${quote.quoteNumber}`, '', '', '', '', '', ''],
    [`Fecha: ${formatDate(quote.issueDate)}`, '', '', '', '', '', ''],
    quote.expiryDate ? [`Válido hasta: ${formatDate(quote.expiryDate)}`, '', '', '', '', '', ''] : null,
    ['', '', '', '', '', '', ''],
    ['Cliente:', quote.customerName, '', '', '', '', ''],
    ['NIF/CIF:', quote.customerTaxId, '', '', '', '', ''],
    ['', '', '', '', '', '', ''],
    ['Descripción', 'Cantidad', 'Precio unitario', 'Descuento %', 'Base imponible', `IVA %`, 'Total'],
    ...quote.lines.map((l) => [
      l.description,
      l.quantity,
      l.unitPriceWithoutTax,
      l.discountRate,
      l.taxableBase,
      l.taxRate,
      l.totalAmount,
    ]),
    ['', '', '', '', '', '', ''],
    ['', '', '', '', 'Base imponible:', '', quote.totalTaxableBase],
    ['', '', '', '', 'IVA:', '', quote.totalTaxAmount],
    ['', '', '', '', 'TOTAL:', '', quote.totalAmount],
  ].filter(Boolean) as (string | number)[][]

  const ws = XLSX.utils.aoa_to_sheet(rows)

  // Column widths
  ws['!cols'] = [
    { wch: 40 }, { wch: 12 }, { wch: 16 }, { wch: 14 },
    { wch: 18 }, { wch: 8 }, { wch: 14 },
  ]

  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Presupuesto')
  XLSX.writeFile(wb, `presupuesto-${quote.seriesCode}-${quote.quoteNumber}.xlsx`)
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function QuoteDetailPage() {
  const { id }       = useParams<{ id: string }>()
  const navigate     = useNavigate()
  const queryClient  = useQueryClient()
  const issuerId     = useAuthStore((s) => s.user?.tenantId ?? '')
  const issuerName   = useAuthStore((s) => s.user?.tenantName ?? '')
  const [actionError, setActionError]     = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)

  const { data: quote, isLoading } = useQuery({
    queryKey: ['quotes', id],
    queryFn: () => quotesApi.getById(id!),
    enabled: !!id,
  })

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['quotes', id] })
    queryClient.invalidateQueries({ queryKey: ['quotes'] })
  }

  const sendMutation      = useMutation({ mutationFn: () => quotesApi.send(id!), onSuccess: invalidate })
  const acceptMutation    = useMutation({ mutationFn: () => quotesApi.accept(id!), onSuccess: invalidate })
  const rejectMutation    = useMutation({ mutationFn: () => quotesApi.reject(id!), onSuccess: invalidate })
  const cancelMutation    = useMutation({
    mutationFn: () => quotesApi.cancel(id!),
    onSuccess: () => { invalidate(); navigate('/quotes') },
  })
  const deleteMutation    = useMutation({
    mutationFn: () => quotesApi.delete(id!),
    onSuccess: () => navigate('/quotes'),
  })
  const convertMutation   = useMutation({
    mutationFn: () => quotesApi.convertToInvoice(id!),
    onSuccess: (invoice) => navigate(`/invoices/${invoice.id}`),
    onError: () => setActionError('Error al convertir el presupuesto. Inténtalo de nuevo.'),
  })

  const handleAction = async (action: () => Promise<unknown>, label: string) => {
    setActionError(null)
    try { await action() }
    catch { setActionError(`Error al ${label}. Inténtalo de nuevo.`) }
  }

  if (isLoading) {
    return (
      <div className="max-w-2xl mx-auto animate-pulse space-y-4">
        <div className="h-8 bg-surface-container rounded-xl w-48" />
        <div className="h-64 bg-surface-container-lowest rounded-2xl" />
      </div>
    )
  }

  if (!quote) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh]">
        <Icon name="request_quote" size={48} className="text-outline-variant mb-4" />
        <p className="text-on-surface-variant">Presupuesto no encontrado.</p>
        <button onClick={() => navigate('/quotes')} className="mt-4 text-primary text-sm font-medium">
          Volver a Presupuestos
        </button>
      </div>
    )
  }

  const cfg     = statusConfig[quote.status]
  const fullNum = `${quote.seriesCode}-${quote.quoteNumber}`


  return (
    <>
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="max-w-2xl mx-auto pb-12"
    >
      {/* Back + actions */}
      <div className="flex items-center justify-between mb-6">
        <button
          onClick={() => navigate('/quotes')}
          className="h-9 w-9 rounded-xl flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-all"
        >
          <Icon name="arrow_back" size={20} />
        </button>

        <div className="flex items-center gap-2">
          {/* Export buttons */}
          <button
            onClick={() => exportQuotePdf(quote, issuerId)}
            className="flex items-center gap-1.5 h-9 px-4 rounded-xl bg-surface-container text-on-surface text-[13px] font-medium hover:bg-surface-container-high transition-colors"
          >
            <FileDown className="h-4 w-4" />
            PDF
          </button>
          <button
            onClick={() => exportExcel(quote, issuerName)}
            className="flex items-center gap-1.5 h-9 px-4 rounded-xl bg-surface-container text-on-surface text-[13px] font-medium hover:bg-surface-container-high transition-colors"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Excel
          </button>

          {/* Status actions */}
          {quote.status === 'Draft' && (
            <>
              <button
                onClick={() => navigate(`/quotes/${id}/edit`)}
                className="flex items-center gap-1.5 h-9 px-4 rounded-xl border border-outline-variant/30 text-on-surface text-[13px] font-medium hover:bg-surface-container-low transition-colors"
              >
                <Pencil className="h-3.5 w-3.5" />
                Editar
              </button>
              <button
                onClick={() => handleAction(() => sendMutation.mutateAsync(), 'marcar como enviado')}
                disabled={sendMutation.isPending}
                className="h-9 px-4 rounded-xl bg-tertiary-fixed text-on-tertiary-fixed-variant text-[13px] font-medium hover:brightness-95 transition-all disabled:opacity-60"
              >
                Marcar enviado
              </button>
              <button
                onClick={() => setConfirmDelete(true)}
                disabled={deleteMutation.isPending}
                className="h-9 px-4 rounded-xl text-error text-[13px] font-medium hover:bg-error-container transition-colors disabled:opacity-60"
              >
                Eliminar
              </button>
            </>
          )}
          {(quote.status === 'Draft' || quote.status === 'Sent') && (
            <>
              <button
                onClick={() => handleAction(() => acceptMutation.mutateAsync(), 'aceptar')}
                disabled={acceptMutation.isPending}
                className="h-9 px-4 rounded-xl bg-primary text-white text-[13px] font-semibold hover:brightness-110 transition-all disabled:opacity-60"
              >
                Aceptar
              </button>
              <button
                onClick={() => handleAction(() => rejectMutation.mutateAsync(), 'rechazar')}
                disabled={rejectMutation.isPending}
                className="h-9 px-4 rounded-xl border border-outline-variant/30 text-on-surface text-[13px] font-medium hover:bg-surface-container-low transition-all disabled:opacity-60"
              >
                Rechazar
              </button>
            </>
          )}
          {/* Convert to invoice — only for Accepted quotes */}
          {quote.status === 'Accepted' && (
            <button
              onClick={() => handleAction(() => convertMutation.mutateAsync(), 'convertir a factura')}
              disabled={convertMutation.isPending}
              className="flex items-center gap-1.5 h-9 px-4 rounded-xl bg-primary text-white text-[13px] font-semibold hover:brightness-110 transition-all disabled:opacity-60"
            >
              <FileText className="h-4 w-4" />
              {convertMutation.isPending ? 'Convirtiendo…' : 'Convertir a factura'}
            </button>
          )}

          {quote.status !== 'Cancelled' && quote.status !== 'Rejected' && (
            <button
              onClick={() => setConfirmCancel(true)}
              disabled={cancelMutation.isPending}
              className="h-9 w-9 rounded-xl flex items-center justify-center text-on-surface-variant hover:bg-error-container hover:text-error transition-colors"
              title="Anular presupuesto"
            >
              <Icon name="block" size={18} />
            </button>
          )}
        </div>
      </div>

      {actionError && (
        <div className="mb-4 px-4 py-3 rounded-xl bg-error-container text-error text-[13px]">
          {actionError}
        </div>
      )}

      {/* Document card */}
      <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/10 shadow-[0_4px_24px_rgba(0,0,0,0.04)] overflow-hidden">

        {/* Header */}
        <div className="flex items-center justify-between px-8 pt-8 pb-6 border-b border-outline-variant/10">
          <div>
            <h2 className="text-[13px] font-bold text-on-surface-variant uppercase tracking-widest mb-1">Presupuesto</h2>
            <p className="text-[28px] font-semibold tracking-[-0.03em] text-on-surface font-mono">{fullNum}</p>
          </div>
          <span className={`inline-flex items-center px-3 py-1.5 rounded-full text-[12px] font-semibold ${cfg.bg} ${cfg.text}`}>
            {cfg.label}
          </span>
        </div>

        {/* Meta */}
        <div className="grid grid-cols-2 gap-6 px-8 py-6 border-b border-outline-variant/10">
          <div>
            <p className="text-[11px] font-semibold text-on-surface-variant uppercase tracking-wider mb-1">Para</p>
            <p className="text-[14px] font-semibold text-on-surface">{quote.customerName}</p>
            <p className="text-[12px] text-on-surface-variant font-mono">{quote.customerTaxId}</p>
          </div>
          <div className="space-y-1.5 text-right">
            <div>
              <span className="text-[11px] text-on-surface-variant">Fecha de emisión </span>
              <span className="text-[13px] font-medium text-on-surface">{formatDate(quote.issueDate)}</span>
            </div>
            {quote.expiryDate && (
              <div>
                <span className="text-[11px] text-on-surface-variant">Válido hasta </span>
                <span className="text-[13px] font-medium text-on-surface">{formatDate(quote.expiryDate)}</span>
              </div>
            )}
          </div>
        </div>

        {/* Lines */}
        <div className="px-8 py-6">
          <div className="grid grid-cols-[2fr_1fr_1fr_1fr_1fr] gap-3 mb-3">
            {['Concepto', 'Cant.', 'Precio', 'IVA', 'Total'].map((h) => (
              <span key={h} className="text-[11px] font-semibold text-on-surface-variant uppercase tracking-wider">{h}</span>
            ))}
          </div>
          {quote.lines.map((line) => (
            <div
              key={line.id}
              className="grid grid-cols-[2fr_1fr_1fr_1fr_1fr] gap-3 items-center py-3 border-t border-outline-variant/5"
            >
              <div>
                <p className="text-[13.5px] text-on-surface font-medium">{line.description}</p>
                {line.discountRate > 0 && (
                  <p className="text-[11px] text-on-surface-variant">Dto. {line.discountRate}%</p>
                )}
              </div>
              <span className="text-[13px] text-on-surface-variant">{line.quantity}</span>
              <span className="text-[13px] text-on-surface-variant tabular-nums">{formatEuro(line.unitPriceWithoutTax)}</span>
              <span className="text-[13px] text-on-surface-variant">{line.taxRate}%</span>
              <span className="text-[13.5px] font-medium text-on-surface tabular-nums">{formatEuro(line.totalAmount)}</span>
            </div>
          ))}
        </div>

        {/* Totals */}
        <div className="px-8 pb-8 pt-2">
          <div className="ml-auto max-w-[260px] space-y-2 text-[13.5px]">
            <div className="flex justify-between text-on-surface-variant">
              <span>Base imponible</span>
              <span className="font-medium text-on-surface tabular-nums">{formatEuro(quote.totalTaxableBase)}</span>
            </div>
            <div className="flex justify-between text-on-surface-variant">
              <span>IVA</span>
              <span className="font-medium text-on-surface tabular-nums">{formatEuro(quote.totalTaxAmount)}</span>
            </div>
            <div className="flex justify-between text-[17px] font-semibold text-on-surface pt-3 border-t border-outline-variant/10">
              <span>Total</span>
              <span className="tabular-nums">{formatEuro(quote.totalAmount)}</span>
            </div>
          </div>
        </div>

        {/* Notes */}
        {quote.notes && (
          <div className="px-8 pb-8 pt-0">
            <div className="rounded-xl bg-surface-container px-5 py-4">
              <p className="text-[11px] font-semibold text-on-surface-variant uppercase tracking-wider mb-1.5">Notas</p>
              <p className="text-[13.5px] text-on-surface whitespace-pre-line leading-relaxed">{quote.notes}</p>
            </div>
          </div>
        )}
      </div>
    </motion.div>

    {/* Confirmation dialogs */}
    <ConfirmDialog
      open={confirmDelete}
      title="Eliminar presupuesto"
      message={`¿Estás seguro de que quieres eliminar el presupuesto ${fullNum}? Esta acción no se puede deshacer.`}
      confirmLabel="Eliminar"
      variant="danger"
      loading={deleteMutation.isPending}
      onConfirm={() => handleAction(() => deleteMutation.mutateAsync(), 'eliminar')}
      onCancel={() => setConfirmDelete(false)}
    />
    <ConfirmDialog
      open={confirmCancel}
      title="Anular presupuesto"
      message={`¿Estás seguro de que quieres anular el presupuesto ${fullNum}? Esta acción no se puede deshacer.`}
      confirmLabel="Anular"
      variant="warning"
      loading={cancelMutation.isPending}
      onConfirm={() => { setConfirmCancel(false); handleAction(() => cancelMutation.mutateAsync(), 'anular') }}
      onCancel={() => setConfirmCancel(false)}
    />
    </>
  )
}
