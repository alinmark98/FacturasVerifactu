import { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Send, ShieldCheck, XCircle, Download, RotateCcw, FileDown, FileSpreadsheet } from 'lucide-react'
import { Icon } from '../../components/ui/Icon'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import { useInvoice, useIssueInvoice, useSubmitInvoice, useCancelInvoice, usePromoteToProforma } from '../../hooks/useInvoices'
import { invoicesApi } from '../../api/invoices'
import { useAuthStore } from '../../store/authStore'
import { formatEuro, formatDate } from '../../utils/formatters'
import { exportInvoicePdf } from '../../utils/pdfExport'
import { isPlanUpgradeError, planErrorMessage } from '../../utils/planGate'
import PlanUpgradeBanner from '../../components/ui/PlanUpgradeBanner'
import type { InvoiceDetail, InvoiceStatus } from '../../types/invoice.types'

const statusConfig: Record<InvoiceStatus, { label: string; bg: string; text: string }> = {
  Draft:     { label: 'Borrador',          bg: 'bg-surface-container-high',          text: 'text-on-surface-variant' },
  Proforma:  { label: 'Proforma',          bg: 'bg-secondary-fixed',                 text: 'text-on-secondary-fixed-variant' },
  Issued:    { label: 'Emitida',           bg: 'bg-tertiary-fixed',                  text: 'text-on-tertiary-fixed-variant' },
  Submitted: { label: 'Enviada a AEAT',    bg: 'bg-primary-fixed',                   text: 'text-on-primary-fixed-variant' },
  Accepted:  { label: 'Aceptada por AEAT', bg: 'bg-primary-fixed',                   text: 'text-on-primary-fixed-variant' },
  Rejected:  { label: 'Rechazada por AEAT',bg: 'bg-error-container',                 text: 'text-on-error-container' },
  Cancelled: { label: 'Anulada',           bg: 'bg-error-container',                 text: 'text-on-error-container' },
  Voided:    { label: 'Anulada (AEAT)',    bg: 'bg-error-container',                 text: 'text-on-error-container' },
  Rectified: { label: 'Rectificada',       bg: 'bg-surface-container-high',          text: 'text-on-surface-variant' },
}

const invoiceTypeLabel: Record<string, string> = {
  F1: 'FACTURA',
  F2: 'FACTURA SIMPLIFICADA',
  F3: 'FACTURA (SUSTITUCIÓN)',
  R1: 'FACTURA RECTIFICATIVA',
  R2: 'FACTURA RECTIFICATIVA',
  R3: 'FACTURA RECTIFICATIVA',
  R4: 'FACTURA RECTIFICATIVA',
  R5: 'FACTURA RECTIFICATIVA SIMPLIFICADA',
}

// ── Excel export ──────────────────────────────────────────────────────────────
async function exportExcel(invoice: InvoiceDetail, issuerName: string) {
  const XLSX = await import('xlsx')

  const title = invoiceTypeLabel[invoice.invoiceType] ?? 'FACTURA'
  const fullNum = invoice.invoiceNumber
    ? `${invoice.seriesCode}-${invoice.invoiceNumber}`
    : `BORRADOR`

  const rows: (string | number)[][] = [
    [issuerName, '', '', '', '', '', ''],
    [title, '', '', '', '', '', ''],
    [`Nº: ${fullNum}`, '', '', '', '', '', ''],
    [`Tipo: ${invoice.invoiceType}`, '', '', '', '', '', ''],
    [`Fecha de emisión: ${formatDate(invoice.issueDate)}`, '', '', '', '', '', ''],
  ]

  if (invoice.operationDate)
    rows.push([`Fecha de operación: ${formatDate(invoice.operationDate)}`, '', '', '', '', '', ''])

  if (invoice.rectificationReason)
    rows.push([`Motivo rectificación: ${invoice.rectificationReason}`, '', '', '', '', '', ''])

  rows.push(
    ['', '', '', '', '', '', ''],
    ['Cliente:', invoice.customerName, '', '', '', '', ''],
    ['NIF/CIF:', invoice.customerTaxId, '', '', '', '', ''],
    ['', '', '', '', '', '', ''],
    ['Descripción', 'Cantidad', 'Precio unitario', 'Descuento %', 'Base imponible', 'IVA %', 'Total'],
    ...invoice.lines.map((l) => [
      l.description,
      l.quantity,
      l.unitPriceWithoutTax,
      l.discountRate,
      l.taxableBase,
      l.taxRate,
      l.totalAmount,
    ]),
    ['', '', '', '', '', '', ''],
    ['', '', '', '', 'Base imponible:', '', invoice.totalTaxableBase],
    ['', '', '', '', 'IVA:', '', invoice.totalTaxAmount],
    ['', '', '', '', 'TOTAL:', '', invoice.totalAmount],
  )

  const ws = XLSX.utils.aoa_to_sheet(rows)
  ws['!cols'] = [
    { wch: 40 }, { wch: 12 }, { wch: 16 }, { wch: 14 },
    { wch: 18 }, { wch: 8 }, { wch: 14 },
  ]

  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Factura')
  XLSX.writeFile(wb, invoice.invoiceNumber
    ? `factura-${invoice.seriesCode}-${invoice.invoiceNumber}.xlsx`
    : `factura-borrador-${invoice.id.slice(0, 8)}.xlsx`)
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function InvoiceDetailPage() {
  const { id }     = useParams<{ id: string }>()
  const navigate   = useNavigate()
  const issuerId   = useAuthStore((s) => s.user?.tenantId ?? '')
  const issuerName = useAuthStore((s) => s.user?.tenantName ?? '')
  const { data: invoice, isLoading } = useInvoice(id!)
  const issue   = useIssueInvoice()
  const submit  = useSubmitInvoice()
  const cancel  = useCancelInvoice()
  const proforma = usePromoteToProforma()
  const [showRectifyInfo, setShowRectifyInfo] = useState(false)

  const downloadXml = async () => {
    try {
      const xml  = await invoicesApi.getXml(id!)
      const blob = new Blob([xml], { type: 'application/xml' })
      const url  = URL.createObjectURL(blob)
      const a    = document.createElement('a')
      a.href     = url
      a.download = `factura-${invoice?.invoiceNumber ?? id}.xml`
      a.click()
      URL.revokeObjectURL(url)
    } catch { /* ignore */ }
  }

  if (isLoading) {
    return (
      <div className="max-w-2xl mx-auto animate-pulse space-y-4">
        <div className="h-8 bg-surface-container rounded-xl w-48" />
        <div className="h-64 bg-surface-container-lowest rounded-2xl" />
      </div>
    )
  }

  if (!invoice) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh]">
        <Icon name="receipt_long" size={48} className="text-outline-variant mb-4" />
        <p className="text-on-surface-variant">Factura no encontrada.</p>
        <button onClick={() => navigate('/invoices')} className="mt-4 text-primary text-sm font-medium">
          Volver a Facturas
        </button>
      </div>
    )
  }

  const cfg     = statusConfig[invoice.status]
  const fullNum = invoice.invoiceNumber
    ? `${invoice.seriesCode}-${invoice.invoiceNumber}`
    : 'Borrador sin número'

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
          onClick={() => navigate('/invoices')}
          className="h-9 w-9 rounded-xl flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-all"
        >
          <Icon name="arrow_back" size={20} />
        </button>

        <div className="flex items-center gap-2">
          {/* Export buttons — always available */}
          <button
            onClick={() => exportInvoicePdf(invoice, issuerId)}
            className="flex items-center gap-1.5 h-9 px-4 rounded-xl bg-surface-container text-on-surface text-[13px] font-medium hover:bg-surface-container-high transition-colors"
          >
            <FileDown className="h-4 w-4" />
            PDF
          </button>
          <button
            onClick={() => exportExcel(invoice, issuerName)}
            className="flex items-center gap-1.5 h-9 px-4 rounded-xl bg-surface-container text-on-surface text-[13px] font-medium hover:bg-surface-container-high transition-colors"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Excel
          </button>

          {/* XML download */}
          {['Issued', 'Submitted', 'Accepted'].includes(invoice.status) && (
            <button
              onClick={downloadXml}
              className="flex items-center gap-1.5 h-9 px-4 rounded-xl bg-surface-container text-on-surface text-[13px] font-medium hover:bg-surface-container-high transition-colors"
            >
              <Download className="h-4 w-4" />
              XML
            </button>
          )}

          {/* Draft actions */}
          {invoice.status === 'Draft' && (
            <>
              <button
                onClick={() => cancel.mutate({ id: invoice.id, reason: 'Descartado por el usuario' })}
                disabled={cancel.isPending}
                className="h-9 px-4 rounded-xl border border-outline-variant/30 text-on-surface text-[13px] font-medium hover:bg-surface-container-low transition-all disabled:opacity-60"
              >
                <span className="flex items-center gap-1.5">
                  <XCircle className="h-4 w-4" />
                  Descartar
                </span>
              </button>
              <button
                onClick={() => proforma.mutate(invoice.id)}
                disabled={proforma.isPending}
                className="h-9 px-4 rounded-xl border border-outline-variant/30 text-on-surface text-[13px] font-medium hover:bg-surface-container-low transition-all disabled:opacity-60"
                title="Convertir a proforma — documento de previsualización sin validez fiscal"
              >
                <span className="flex items-center gap-1.5">
                  <Icon name="description" size={16} />
                  Proforma
                </span>
              </button>
              <button
                onClick={() => issue.mutate(invoice.id)}
                disabled={issue.isPending}
                className="h-9 px-4 rounded-xl bg-primary text-white text-[13px] font-semibold hover:brightness-110 transition-all disabled:opacity-60"
              >
                <span className="flex items-center gap-1.5">
                  <Send className="h-4 w-4" />
                  Emitir
                </span>
              </button>
            </>
          )}

          {/* Proforma actions */}
          {invoice.status === 'Proforma' && (
            <>
              <button
                onClick={() => cancel.mutate({ id: invoice.id, reason: 'Proforma descartada por el usuario' })}
                disabled={cancel.isPending}
                className="h-9 px-4 rounded-xl border border-outline-variant/30 text-on-surface text-[13px] font-medium hover:bg-surface-container-low transition-all disabled:opacity-60"
              >
                <span className="flex items-center gap-1.5">
                  <XCircle className="h-4 w-4" />
                  Descartar
                </span>
              </button>
              <button
                onClick={() => issue.mutate(invoice.id)}
                disabled={issue.isPending}
                className="h-9 px-4 rounded-xl bg-primary text-white text-[13px] font-semibold hover:brightness-110 transition-all disabled:opacity-60"
              >
                <span className="flex items-center gap-1.5">
                  <Send className="h-4 w-4" />
                  Emitir factura
                </span>
              </button>
            </>
          )}

          {/* Issued actions */}
          {invoice.status === 'Issued' && (
            <>
              <button
                onClick={() => cancel.mutate({ id: invoice.id, reason: 'Anulada por el emisor' })}
                disabled={cancel.isPending}
                className="h-9 w-9 rounded-xl flex items-center justify-center text-on-surface-variant hover:bg-error-container hover:text-error transition-colors"
                title="Anular factura"
              >
                <Icon name="block" size={18} />
              </button>
              <button
                onClick={() => submit.mutate(invoice.id)}
                disabled={submit.isPending}
                className="h-9 px-4 rounded-xl bg-primary text-white text-[13px] font-semibold hover:brightness-110 transition-all disabled:opacity-60"
              >
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4" />
                  Enviar a AEAT
                </span>
              </button>
            </>
          )}

          {/* Rejected — re-submit action */}
          {invoice.status === 'Rejected' && (
            <button
              onClick={() => submit.mutate(invoice.id)}
              disabled={submit.isPending}
              className="h-9 px-4 rounded-xl bg-primary text-white text-[13px] font-semibold hover:brightness-110 transition-all disabled:opacity-60"
            >
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4" />
                Re-enviar a AEAT
              </span>
            </button>
          )}

          {/* Rectify button */}
          {['Issued', 'Submitted', 'Accepted', 'Rejected'].includes(invoice.status) && (
            <button
              onClick={() => setShowRectifyInfo(true)}
              className="flex items-center gap-1.5 h-9 px-4 rounded-xl border border-outline-variant/30 text-on-surface text-[13px] font-medium hover:bg-surface-container-low transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Rectificar
            </button>
          )}
        </div>
      </div>

      {/* Proforma info banner */}
      {invoice.status === 'Proforma' && (
        <div className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4">
          <div className="flex items-start gap-3">
            <Icon name="info" size={20} className="text-amber-600 mt-0.5 shrink-0" />
            <div>
              <p className="text-[13px] font-semibold text-amber-800 mb-1">Documento proforma — sin validez fiscal</p>
              <p className="text-[12px] text-amber-700">
                Esta proforma es un documento informativo para el cliente. No está registrada en la AEAT ni tiene número oficial.
                Cuando el cliente confirme, usa <strong>Emitir factura</strong> para generar la factura fiscal definitiva.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Error messages */}
      {issue.error && (
        isPlanUpgradeError(issue.error)
          ? <PlanUpgradeBanner message={planErrorMessage(issue.error)} className="mb-5" />
          : <div className="mb-4 px-4 py-3 rounded-xl bg-error-container text-error text-[13px]">
              Error al emitir la factura. Comprueba que el servidor esté activo.
            </div>
      )}
      {submit.error && (
        <div className="mb-4 px-4 py-3 rounded-xl bg-error-container text-error text-[13px]">
          Error al enviar a AEAT. Inténtalo de nuevo.
        </div>
      )}

      {/* Rejection recovery banner */}
      {invoice.status === 'Rejected' && (
        <div className="mb-5 rounded-2xl border border-red-200 bg-red-50 px-5 py-4">
          <div className="flex items-start gap-3">
            <Icon name="error" size={20} className="text-red-600 mt-0.5 shrink-0" />
            <div>
              <p className="text-[13px] font-semibold text-red-800 mb-1">
                Esta factura fue rechazada por la AEAT
              </p>
              <p className="text-[12px] text-red-700 leading-relaxed">
                Consulta el libro registro VeriFactu para ver el código de error devuelto por la AEAT.
                Una vez identificado el motivo, puedes usar el botón{' '}
                <span className="font-semibold">Re-enviar a AEAT</span> para intentar el reenvío,
                o <span className="font-semibold">Rectificar</span> si la factura contiene un error
                de datos que debes corregir primero.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Document card */}
      <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/10 shadow-[0_4px_24px_rgba(0,0,0,0.04)] overflow-hidden">

        {/* Header */}
        <div className="flex items-center justify-between px-8 pt-8 pb-6 border-b border-outline-variant/10">
          <div>
            <h2 className="text-[13px] font-bold text-on-surface-variant uppercase tracking-widest mb-1">
              {invoiceTypeLabel[invoice.invoiceType] ?? 'Factura'}
            </h2>
            <p className="text-[28px] font-semibold tracking-[-0.03em] text-on-surface font-mono">{fullNum}</p>
          </div>
          <span className={`inline-flex items-center px-3 py-1.5 rounded-full text-[12px] font-semibold ${cfg.bg} ${cfg.text}`}>
            {cfg.label}
          </span>
        </div>

        {/* Rectification notice */}
        {invoice.rectificationReason && (
          <div className="px-8 py-3 bg-warning-container/30 border-b border-outline-variant/10">
            <p className="text-[12px] text-on-surface-variant">
              <span className="font-semibold text-on-surface">Motivo de rectificación: </span>
              {invoice.rectificationReason}
            </p>
          </div>
        )}

        {/* Meta */}
        <div className="grid grid-cols-2 gap-6 px-8 py-6 border-b border-outline-variant/10">
          <div>
            <p className="text-[11px] font-semibold text-on-surface-variant uppercase tracking-wider mb-1">Para</p>
            <p className="text-[14px] font-semibold text-on-surface">{invoice.customerName}</p>
            <p className="text-[12px] text-on-surface-variant font-mono">{invoice.customerTaxId}</p>
          </div>
          <div className="space-y-1.5 text-right">
            <div>
              <span className="text-[11px] text-on-surface-variant">Fecha de emisión </span>
              <span className="text-[13px] font-medium text-on-surface">{formatDate(invoice.issueDate)}</span>
            </div>
            {invoice.operationDate && (
              <div>
                <span className="text-[11px] text-on-surface-variant">Fecha de operación </span>
                <span className="text-[13px] font-medium text-on-surface">{formatDate(invoice.operationDate)}</span>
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
          {invoice.lines.map((line) => (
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
              <span className="font-medium text-on-surface tabular-nums">{formatEuro(invoice.totalTaxableBase)}</span>
            </div>
            <div className="flex justify-between text-on-surface-variant">
              <span>IVA</span>
              <span className="font-medium text-on-surface tabular-nums">{formatEuro(invoice.totalTaxAmount)}</span>
            </div>
            <div className="flex justify-between text-[17px] font-semibold text-on-surface pt-3 border-t border-outline-variant/10">
              <span>Total</span>
              <span className="tabular-nums">{formatEuro(invoice.totalAmount)}</span>
            </div>
          </div>
        </div>

        {/* Notes */}
        {invoice.notes && (
          <div className="px-8 pb-8 pt-0">
            <div className="rounded-xl bg-surface-container px-5 py-4">
              <p className="text-[11px] font-semibold text-on-surface-variant uppercase tracking-wider mb-1.5">Notas</p>
              <p className="text-[13.5px] text-on-surface whitespace-pre-line leading-relaxed">{invoice.notes}</p>
            </div>
          </div>
        )}
      </div>
    </motion.div>

    {/* Rectify info dialog — explains the mandatory 2-step process */}
    <ConfirmDialog
      open={showRectifyInfo}
      title="Rectificar factura"
      variant="warning"
      confirmLabel="Crear factura rectificativa"
      cancelLabel="Cancelar"
      message={`Una vez emitida, una factura no puede modificarse ni eliminarse (cadena VeriFactu inmutable). Para corregir un error debes seguir 2 pasos:\n\n① Esta factura rectificativa (R1) va dirigida a ${invoice.customerName} y anula fiscalmente la factura ${fullNum}.\n\n② Después crea una nueva factura correcta para el cliente o importe correcto.`}
      onConfirm={() => {
        setShowRectifyInfo(false)
        navigate(`/invoices/new?rectify=${invoice.id}`)
      }}
      onCancel={() => setShowRectifyInfo(false)}
    />
    </>
  )
}
