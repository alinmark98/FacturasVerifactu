import { useParams, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Send, ShieldCheck, XCircle, Download, ChevronLeft, Hash } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { useInvoice, useIssueInvoice, useSubmitInvoice, useCancelInvoice } from '../../hooks/useInvoices'
import { formatEuro, formatDate } from '../../utils/formatters'
import type { InvoiceStatus } from '../../types/invoice.types'

const statusConfig: Record<InvoiceStatus, { label: string; variant: 'neutral' | 'warning' | 'info' | 'success' | 'danger' }> = {
  Draft: { label: 'Borrador', variant: 'neutral' },
  Issued: { label: 'Emitida', variant: 'warning' },
  Submitted: { label: 'Enviada a AEAT', variant: 'info' },
  Accepted: { label: 'Aceptada por AEAT', variant: 'success' },
  Rejected: { label: 'Rechazada', variant: 'danger' },
  Cancelled: { label: 'Anulada', variant: 'danger' },
}

export default function InvoiceDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { data: invoice, isLoading } = useInvoice(id!)
  const issue = useIssueInvoice()
  const submit = useSubmitInvoice()
  const cancel = useCancelInvoice()

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
      </div>
    )
  }
  if (!invoice) return null

  const status = statusConfig[invoice.status]

  return (
    <div className="max-w-2xl mx-auto">
      {/* Back + actions */}
      <div className="flex items-center justify-between mb-8">
        <button
          onClick={() => navigate('/invoices')}
          className="flex items-center gap-1.5 text-[13.5px] font-medium text-gray-500 hover:text-gray-900 transition-colors"
        >
          <ChevronLeft className="h-4 w-4" />
          Facturas
        </button>

        <div className="flex items-center gap-2">
          {invoice.status === 'Draft' && (
            <>
              <Button variant="secondary" size="sm" onClick={() => cancel.mutate({ id: invoice.id, reason: 'Descartado' })}>
                <XCircle className="h-3.5 w-3.5" />
                Descartar
              </Button>
              <Button size="sm" loading={issue.isPending} onClick={() => issue.mutate(invoice.id)}>
                <Send className="h-3.5 w-3.5" />
                Emitir
              </Button>
            </>
          )}
          {invoice.status === 'Issued' && (
            <Button variant="success" size="sm" loading={submit.isPending} onClick={() => submit.mutate(invoice.id)}>
              <ShieldCheck className="h-3.5 w-3.5" />
              Enviar a AEAT
            </Button>
          )}
          {['Issued', 'Submitted', 'Accepted'].includes(invoice.status) && (
            <Button variant="secondary" size="sm">
              <Download className="h-3.5 w-3.5" />
              PDF
            </Button>
          )}
        </div>
      </div>

      {/* Invoice document */}
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="card overflow-hidden">
        {/* Document header */}
        <div className="px-8 py-7 border-b border-gray-50">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[12px] font-semibold text-gray-400 uppercase tracking-widest mb-1">Factura</p>
              <h1 className="text-[26px] font-bold tracking-tight text-gray-900">{invoice.fullNumber}</h1>
            </div>
            <Badge variant={status.variant} dot>{status.label}</Badge>
          </div>
        </div>

        {/* From / To */}
        <div className="grid grid-cols-2 px-8 py-6 gap-6 border-b border-gray-50">
          <div>
            <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-widest mb-2">Cliente</p>
            <p className="text-[14px] font-semibold text-gray-900">{invoice.counterpartyName}</p>
            <p className="text-[13px] text-gray-500 mt-1 font-mono">{invoice.counterpartyNif}</p>
            {invoice.counterpartyAddress && (
              <p className="text-[13px] text-gray-400 mt-0.5">{invoice.counterpartyAddress}</p>
            )}
          </div>
          <div>
            <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-widest mb-2">Fechas</p>
            <div className="space-y-1.5">
              <div className="flex justify-between text-[13px]">
                <span className="text-gray-400">Expedición</span>
                <span className="font-medium text-gray-700">{formatDate(invoice.issueDate)}</span>
              </div>
              {invoice.dueDate && (
                <div className="flex justify-between text-[13px]">
                  <span className="text-gray-400">Vencimiento</span>
                  <span className="font-medium text-gray-700">{formatDate(invoice.dueDate)}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Line items */}
        <div className="px-8 py-6 border-b border-gray-50">
          <div className="grid grid-cols-[1fr_auto_auto_auto_auto] gap-4 mb-3">
            {['Concepto', 'Cant.', 'Precio', 'IVA', 'Total'].map((h) => (
              <span key={h} className="text-[11px] font-semibold text-gray-400 uppercase tracking-widest text-right first:text-left">
                {h}
              </span>
            ))}
          </div>
          {invoice.lines.map((line, i) => (
            <div key={i} className="grid grid-cols-[1fr_auto_auto_auto_auto] gap-4 py-3 border-t border-gray-50">
              <span className="text-[13.5px] text-gray-800">{line.description}</span>
              <span className="text-[13.5px] text-gray-500 text-right tabular-nums">{line.quantity}</span>
              <span className="text-[13.5px] text-gray-500 text-right tabular-nums">{formatEuro(line.unitPrice)}</span>
              <span className="text-[13.5px] text-gray-500 text-right">{line.vatRate}%</span>
              <span className="text-[13.5px] font-medium text-gray-800 text-right tabular-nums">{formatEuro(line.totalAmount)}</span>
            </div>
          ))}
        </div>

        {/* Totals */}
        <div className="px-8 py-6">
          <div className="max-w-[220px] ml-auto space-y-2">
            <div className="flex justify-between text-[13.5px]">
              <span className="text-gray-400">Base imponible</span>
              <span className="font-medium text-gray-700 tabular-nums">{formatEuro(invoice.totalNetAmount)}</span>
            </div>
            <div className="flex justify-between text-[13.5px]">
              <span className="text-gray-400">IVA</span>
              <span className="font-medium text-gray-700 tabular-nums">{formatEuro(invoice.totalVatAmount)}</span>
            </div>
            <div className="flex justify-between text-[15px] font-bold text-gray-900 pt-2 border-t border-gray-100">
              <span>Total</span>
              <span className="tabular-nums">{formatEuro(invoice.totalAmount)}</span>
            </div>
          </div>
        </div>
      </motion.div>

      {/* VeriFactu */}
      {invoice.veriFactu && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="card p-5 mt-4"
        >
          <div className="flex items-center gap-2.5 mb-4">
            <div className="h-7 w-7 rounded-lg bg-blue-50 flex items-center justify-center">
              <Hash className="h-3.5 w-3.5 text-blue-600" />
            </div>
            <span className="text-[13px] font-semibold text-gray-900">Registro VeriFactu</span>
            {invoice.veriFactu.aeatCode && <Badge variant="success" dot>AEAT aceptada</Badge>}
          </div>
          <div className="space-y-2">
            <div>
              <p className="text-[11px] text-gray-400 mb-1">Hash SHA-256</p>
              <p className="text-[12px] font-mono text-gray-600 bg-gray-50 rounded-xl px-3 py-2.5 break-all leading-relaxed">
                {invoice.veriFactu.hash}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-gray-400 mb-1">Hash anterior</p>
              <p className="text-[12px] font-mono text-gray-600 bg-gray-50 rounded-xl px-3 py-2.5 break-all leading-relaxed">
                {invoice.veriFactu.previousHash}
              </p>
            </div>
          </div>
        </motion.div>
      )}
    </div>
  )
}
