import { useState, useRef, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Send, ShieldCheck, XCircle, Download, RotateCcw, FileDown, FileSpreadsheet, ChevronDown, Loader2, Copy } from 'lucide-react'
import { Icon } from '../../components/ui/Icon'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import { useInvoice, useIssueInvoice, useSubmitInvoice, useCancelInvoice, usePromoteToProforma, useVoidInvoice, useDuplicateInvoice } from '../../hooks/useInvoices'
import { invoicesApi } from '../../api/invoices'
import { useAuthStore } from '../../store/authStore'
import { formatEuro, formatDate } from '../../utils/formatters'
import { exportInvoicePdf } from '../../utils/pdfExport'
import { isPlanUpgradeError, planErrorMessage } from '../../utils/planGate'
import PlanUpgradeBanner from '../../components/ui/PlanUpgradeBanner'
import type { InvoiceDetail, InvoiceStatus } from '../../types/invoice.types'

const statusConfig: Record<InvoiceStatus, { label: string; bg: string; text: string }> = {
  Draft:     { label: 'Borrador',   bg: 'bg-surface-container-high', text: 'text-on-surface-variant'         },
  Proforma:  { label: 'Proforma',   bg: 'bg-secondary-fixed',        text: 'text-on-secondary-fixed-variant' },
  Issued:    { label: 'Emitida',    bg: 'bg-tertiary-fixed',         text: 'text-on-tertiary-fixed-variant'  },
  Submitted: { label: 'Enviada',    bg: 'bg-primary-fixed',          text: 'text-on-primary-fixed-variant'   },
  Accepted:  { label: 'Confirmada', bg: 'bg-primary-fixed',          text: 'text-on-primary-fixed-variant'   },
  Rejected:  { label: 'Rechazada',  bg: 'bg-error-container',        text: 'text-on-error-container'         },
  Cancelled: { label: 'Anulada',    bg: 'bg-error-container',        text: 'text-on-error-container'         },
  Voided:    { label: 'Descartada', bg: 'bg-surface-container-high', text: 'text-on-surface-variant'         },
  Rectified: { label: 'Rectificada',bg: 'bg-surface-container-high', text: 'text-on-surface-variant'         },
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

// ── AEAT rejection banner ─────────────────────────────────────────────────────
type RejectionCategory = 'config' | 'data' | 'temporary' | 'unknown'

interface RejectionInfo {
  category:   RejectionCategory
  aeatMessage: string | null   // raw AEAT description, if any
  techSummary: string | null   // clean key/value for support, no raw HTML
}

function classifyRejection(raw: string | null): RejectionInfo {
  if (!raw) return { category: 'unknown', aeatMessage: null, techSummary: null }
  try {
    const p = JSON.parse(raw)

    // HTTP 403 — certificate / configuration problem
    const is403 = p?.HttpStatus === 403 ||
                  (typeof p?.Raw === 'string' && p.Raw.includes('403'))
    if (is403) return { category: 'config', aeatMessage: null, techSummary: 'HTTP 403' }

    // HTTP 5xx — AEAT temporary outage
    if (p?.HttpStatus >= 500)
      return { category: 'temporary', aeatMessage: null, techSummary: `HTTP ${p.HttpStatus}` }

    // SOAP business rejection with a description
    const desc = p?.Error || p?.Fault
    if (desc) {
      const isConfig = typeof desc === 'string' &&
        (desc.includes('certificado') || desc.includes('403') || desc.includes('mTLS'))
      return {
        category:    isConfig ? 'config' : 'data',
        aeatMessage: String(desc),
        techSummary: `Estado: ${p?.Estado ?? '—'} | Error: ${desc}`,
      }
    }
  } catch { /* fall through */ }
  return { category: 'unknown', aeatMessage: null, techSummary: raw.slice(0, 120) }
}

function AeatRejectionBanner({ rawJson }: { rawJson: string | null }) {
  const [showTech, setShowTech] = useState(false)
  const { category, aeatMessage, techSummary } = classifyRejection(rawJson)

  // ── Config / certificate error ───────────────────────────────────────────────
  if (category === 'config') {
    return (
      <div className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4">
        <div className="flex items-start gap-3">
          <Icon name="key" size={20} className="text-amber-600 mt-0.5 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-[13px] font-semibold text-amber-800 mb-1">
              Falta el certificado digital para enviar a la AEAT
            </p>
            <p className="text-[12.5px] text-amber-700 leading-relaxed">
              Para poder enviar facturas a la AEAT necesitas configurar tu certificado electrónico
              (FNMT). Sin él, la AEAT no acepta la conexión.
            </p>
            <a
              href="/settings?tab=seguridad"
              className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 text-white text-[12.5px] font-semibold hover:bg-amber-700 transition-colors"
            >
              <Icon name="key" size={14} />
              Configurar certificado
            </a>
            <TechDetails show={showTech} onToggle={() => setShowTech(v => !v)} summary={techSummary} />
          </div>
        </div>
      </div>
    )
  }

  // ── Temporary AEAT outage ────────────────────────────────────────────────────
  if (category === 'temporary') {
    return (
      <div className="mb-5 rounded-2xl border border-yellow-200 bg-yellow-50 px-5 py-4">
        <div className="flex items-start gap-3">
          <Icon name="schedule" size={20} className="text-yellow-600 mt-0.5 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-[13px] font-semibold text-yellow-800 mb-1">
              Problema temporal con la AEAT
            </p>
            <p className="text-[12.5px] text-yellow-700 leading-relaxed">
              La AEAT no estaba disponible cuando se intentó el envío. Puedes usar el botón{' '}
              <span className="font-semibold">Reenviar</span> para intentarlo de nuevo.
            </p>
            <TechDetails show={showTech} onToggle={() => setShowTech(v => !v)} summary={techSummary} />
          </div>
        </div>
      </div>
    )
  }

  // ── Data error — AEAT rejected the invoice content ──────────────────────────
  if (category === 'data') {
    return (
      <div className="mb-5 rounded-2xl border border-red-200 bg-red-50 px-5 py-4">
        <div className="flex items-start gap-3">
          <Icon name="error" size={20} className="text-red-600 mt-0.5 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-[13px] font-semibold text-red-800 mb-1">
              La AEAT ha rechazado esta factura
            </p>
            {aeatMessage && (
              <div className="mt-2 rounded-xl bg-red-100 border border-red-200 px-4 py-3">
                <p className="text-[12.5px] text-red-900 leading-relaxed">{aeatMessage}</p>
              </div>
            )}
            <p className="text-[12px] text-red-600 leading-relaxed mt-2.5">
              Revisa los datos de la factura y usa <span className="font-semibold">Rectificar</span>{' '}
              para emitir una versión corregida.
            </p>
            <TechDetails show={showTech} onToggle={() => setShowTech(v => !v)} summary={techSummary} />
          </div>
        </div>
      </div>
    )
  }

  // ── Unknown ──────────────────────────────────────────────────────────────────
  return (
    <div className="mb-5 rounded-2xl border border-red-200 bg-red-50 px-5 py-4">
      <div className="flex items-start gap-3">
        <Icon name="error" size={20} className="text-red-600 mt-0.5 shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-semibold text-red-800 mb-1">
            Esta factura fue rechazada por la AEAT
          </p>
          <p className="text-[12.5px] text-red-700 leading-relaxed">
            No se pudo obtener el motivo del rechazo. Puedes intentar el{' '}
            <span className="font-semibold">Reenvío</span> o, si el error persiste,
            contacta con soporte.
          </p>
          <TechDetails show={showTech} onToggle={() => setShowTech(v => !v)} summary={techSummary} />
        </div>
      </div>
    </div>
  )
}

function TechDetails({ show, onToggle, summary }: { show: boolean; onToggle: () => void; summary: string | null }) {
  if (!summary) return null
  return (
    <div className="mt-3">
      <button
        onClick={onToggle}
        className="text-[11px] text-on-surface-variant/50 hover:text-on-surface-variant underline underline-offset-2 transition-colors"
      >
        {show ? 'Ocultar referencia de error' : 'Ver referencia de error (para soporte)'}
      </button>
      {show && (
        <p className="mt-1.5 text-[10.5px] text-on-surface-variant/60 font-mono bg-surface-container rounded-lg px-3 py-2 break-all">
          {summary}
        </p>
      )}
    </div>
  )
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function InvoiceDetailPage() {
  const { id }     = useParams<{ id: string }>()
  const navigate   = useNavigate()
  const issuerId   = useAuthStore((s) => s.user?.tenantId ?? '')
  const issuerName = useAuthStore((s) => s.user?.tenantName ?? '')
  const { data: invoice, isLoading } = useInvoice(id!)
  const issue       = useIssueInvoice()
  const submit      = useSubmitInvoice()
  const cancel      = useCancelInvoice()
  const proforma    = usePromoteToProforma()
  const voidInvoice = useVoidInvoice()
  const duplicate   = useDuplicateInvoice()
  const [showRectifyInfo,    setShowRectifyInfo]    = useState(false)
  const [showIssueConfirm,   setShowIssueConfirm]   = useState(false)
  const [exportOpen,         setExportOpen]         = useState(false)
  const [moreOpen,           setMoreOpen]           = useState(false)
  const [mobileActionsOpen,  setMobileActionsOpen]  = useState(false)
  const exportRef        = useRef<HTMLDivElement>(null)
  const moreRef          = useRef<HTMLDivElement>(null)
  const mobileActionsRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!exportOpen) return
    const handler = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setExportOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [exportOpen])

  useEffect(() => {
    if (!moreOpen) return
    const handler = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [moreOpen])

  useEffect(() => {
    if (!mobileActionsOpen) return
    const handler = (e: MouseEvent) => {
      if (mobileActionsRef.current && !mobileActionsRef.current.contains(e.target as Node)) {
        setMobileActionsOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [mobileActionsOpen])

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
      <div className="flex items-start justify-between mb-6 gap-2">
        <button
          onClick={() => navigate('/invoices')}
          aria-label="Volver a Facturas"
          className="h-9 w-9 rounded-xl flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-all flex-shrink-0"
        >
          <Icon name="arrow_back" size={20} />
        </button>

        <div className="flex items-center gap-2">

          {/* Export dropdown — always visible */}
          <div className="relative" ref={exportRef}>
            <button
              onClick={() => setExportOpen(o => !o)}
              className="flex items-center gap-1.5 h-9 px-4 rounded-xl bg-surface-container text-on-surface text-[13px] font-medium hover:bg-surface-container-high transition-colors"
            >
              <FileDown className="h-4 w-4" />
              Exportar
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${exportOpen ? 'rotate-180' : ''}`} />
            </button>
            <AnimatePresence>
              {exportOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.97 }}
                  transition={{ duration: 0.12 }}
                  className="absolute right-0 mt-1.5 w-44 bg-surface-container-lowest border border-outline-variant/15 rounded-xl shadow-lg overflow-hidden z-20"
                >
                  <button
                    onClick={() => { exportInvoicePdf(invoice, issuerId); setExportOpen(false) }}
                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-[13px] text-on-surface hover:bg-surface-container transition-colors"
                  >
                    <FileDown className="h-4 w-4 text-on-surface-variant" /> Descargar PDF
                  </button>
                  <button
                    onClick={() => { exportExcel(invoice, issuerName); setExportOpen(false) }}
                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-[13px] text-on-surface hover:bg-surface-container transition-colors"
                  >
                    <FileSpreadsheet className="h-4 w-4 text-on-surface-variant" /> Descargar Excel
                  </button>
                  {['Issued', 'Submitted', 'Accepted'].includes(invoice.status) && (
                    <button
                      onClick={() => { downloadXml(); setExportOpen(false) }}
                      className="w-full flex items-center gap-2.5 px-4 py-2.5 text-[13px] text-on-surface hover:bg-surface-container transition-colors border-t border-outline-variant/10"
                    >
                      <Download className="h-4 w-4 text-on-surface-variant" /> Descargar XML
                    </button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* ── Desktop: status action buttons ──────────────────────────────────── */}
          <div className="hidden sm:flex items-center gap-2">

            {invoice.status === 'Draft' && (
              <>
                <button
                  onClick={() => voidInvoice.mutate(invoice.id)}
                  disabled={voidInvoice.isPending}
                  className="flex items-center gap-1.5 h-9 px-4 rounded-xl border border-outline-variant/30 text-on-surface text-[13px] font-medium hover:bg-surface-container-low transition-all disabled:opacity-60"
                >
                  {voidInvoice.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />}
                  Descartar
                </button>
                <div className="relative" ref={moreRef}>
                  <button
                    onClick={() => setMoreOpen(o => !o)}
                    aria-label="Más acciones"
                    className="flex items-center gap-1 h-9 px-3 rounded-xl border border-outline-variant/30 text-on-surface hover:bg-surface-container-low transition-colors"
                  >
                    <Icon name="more_horiz" size={18} />
                  </button>
                  <AnimatePresence>
                    {moreOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: -6, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -6, scale: 0.97 }}
                        transition={{ duration: 0.12 }}
                        className="absolute right-0 mt-1.5 w-52 bg-surface-container-lowest border border-outline-variant/15 rounded-xl shadow-lg overflow-hidden z-20"
                      >
                        <button
                          onClick={() => { proforma.mutate(invoice.id); setMoreOpen(false) }}
                          disabled={proforma.isPending}
                          className="w-full flex items-center gap-2.5 px-4 py-2.5 text-[13px] text-on-surface hover:bg-surface-container transition-colors disabled:opacity-60"
                        >
                          {proforma.isPending ? <Loader2 className="h-4 w-4 animate-spin text-on-surface-variant" /> : <Icon name="description" size={16} className="text-on-surface-variant" />}
                          Convertir a proforma
                        </button>
                        <button
                          onClick={async () => { setMoreOpen(false); const d = await duplicate.mutateAsync(invoice.id); navigate(`/invoices/${d.id}`) }}
                          disabled={duplicate.isPending}
                          className="w-full flex items-center gap-2.5 px-4 py-2.5 text-[13px] text-on-surface hover:bg-surface-container transition-colors border-t border-outline-variant/8 disabled:opacity-60"
                        >
                          {duplicate.isPending ? <Loader2 className="h-4 w-4 animate-spin text-on-surface-variant" /> : <Copy className="h-4 w-4 text-on-surface-variant" />}
                          Duplicar factura
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
                <button
                  onClick={() => setShowIssueConfirm(true)}
                  disabled={issue.isPending}
                  className="flex items-center gap-1.5 h-9 px-4 rounded-xl bg-primary text-white text-[13px] font-semibold hover:brightness-110 transition-all disabled:opacity-60"
                >
                  {issue.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  Emitir
                </button>
              </>
            )}

            {invoice.status === 'Proforma' && (
              <>
                <button
                  onClick={() => voidInvoice.mutate(invoice.id)}
                  disabled={voidInvoice.isPending}
                  className="flex items-center gap-1.5 h-9 px-4 rounded-xl border border-outline-variant/30 text-on-surface text-[13px] font-medium hover:bg-surface-container-low transition-all disabled:opacity-60"
                >
                  {voidInvoice.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />}
                  Descartar
                </button>
                <button
                  onClick={() => setShowIssueConfirm(true)}
                  disabled={issue.isPending}
                  className="flex items-center gap-1.5 h-9 px-4 rounded-xl bg-primary text-white text-[13px] font-semibold hover:brightness-110 transition-all disabled:opacity-60"
                >
                  {issue.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  Emitir factura
                </button>
              </>
            )}

            {invoice.status === 'Issued' && (
              <>
                <button
                  onClick={() => cancel.mutate({ id: invoice.id, reason: 'Anulada por el emisor' })}
                  disabled={cancel.isPending}
                  className="flex items-center gap-1.5 h-9 px-4 rounded-xl border border-outline-variant/30 text-on-surface-variant text-[13px] font-medium hover:bg-error-container hover:text-error hover:border-transparent transition-all disabled:opacity-60"
                >
                  {cancel.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Icon name="block" size={16} />}
                  Anular
                </button>
                <button
                  onClick={() => submit.mutate(invoice.id)}
                  disabled={submit.isPending}
                  className="flex items-center gap-1.5 h-9 px-4 rounded-xl border border-outline-variant/30 text-on-surface text-[13px] font-medium hover:bg-surface-container-low transition-all disabled:opacity-60"
                >
                  {submit.isPending ? <><Loader2 className="h-4 w-4 animate-spin" />Enviando…</> : <><ShieldCheck className="h-4 w-4" />Reenviar a AEAT</>}
                </button>
              </>
            )}

            {invoice.status === 'Rejected' && (
              <button
                onClick={() => submit.mutate(invoice.id)}
                disabled={submit.isPending}
                className="flex items-center gap-1.5 h-9 px-4 rounded-xl border border-outline-variant/30 text-on-surface text-[13px] font-medium hover:bg-surface-container-low transition-all disabled:opacity-60"
              >
                {submit.isPending ? <><Loader2 className="h-4 w-4 animate-spin" />Enviando…</> : <><ShieldCheck className="h-4 w-4" />Reenviar</>}
              </button>
            )}

            {['Issued', 'Submitted', 'Accepted', 'Rejected'].includes(invoice.status) && (
              <button
                onClick={() => setShowRectifyInfo(true)}
                className="flex items-center gap-1.5 h-9 px-4 rounded-xl border border-outline-variant/30 text-on-surface text-[13px] font-medium hover:bg-surface-container-low transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Rectificar
              </button>
            )}

            {['Cancelled', 'Voided', 'Rectified', 'Issued', 'Submitted', 'Accepted'].includes(invoice.status) && (
              <button
                onClick={async () => { const d = await duplicate.mutateAsync(invoice.id); navigate(`/invoices/${d.id}`) }}
                disabled={duplicate.isPending}
                className="flex items-center gap-1.5 h-9 px-4 rounded-xl border border-outline-variant/30 text-on-surface text-[13px] font-medium hover:bg-surface-container-low transition-all disabled:opacity-60"
              >
                {duplicate.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Copy className="h-4 w-4" />}
                Duplicar
              </button>
            )}
          </div>

          {/* ── Mobile: ⋯ acciones ───────────────────────────────────────────────── */}
          <div className="sm:hidden relative" ref={mobileActionsRef}>
              <button
                onClick={() => setMobileActionsOpen(o => !o)}
                aria-label="Más acciones"
                className="flex items-center justify-center h-9 w-9 rounded-xl bg-surface-container text-on-surface hover:bg-surface-container-high transition-colors"
              >
                <Icon name="more_vert" size={20} />
              </button>
              <AnimatePresence>
                {mobileActionsOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.97 }}
                    transition={{ duration: 0.12 }}
                    className="absolute right-0 mt-1.5 w-52 bg-surface-container-lowest border border-outline-variant/15 rounded-2xl shadow-xl overflow-hidden z-20"
                  >
                    {invoice.status === 'Draft' && (
                      <>
                        <button
                          onClick={() => { setShowIssueConfirm(true); setMobileActionsOpen(false) }}
                          className="w-full flex items-center gap-2.5 px-4 py-3 text-[13px] font-semibold text-white bg-primary hover:brightness-110 transition-colors"
                        >
                          <Send className="h-4 w-4" /> Emitir
                        </button>
                        <button
                          onClick={() => { proforma.mutate(invoice.id); setMobileActionsOpen(false) }}
                          className="w-full flex items-center gap-2.5 px-4 py-3 text-[13px] text-on-surface hover:bg-surface-container transition-colors border-t border-outline-variant/8"
                        >
                          <Icon name="description" size={16} className="text-on-surface-variant" /> Convertir a proforma
                        </button>
                        <button
                          onClick={() => { voidInvoice.mutate(invoice.id); setMobileActionsOpen(false) }}
                          className="w-full flex items-center gap-2.5 px-4 py-3 text-[13px] text-error hover:bg-error-container transition-colors border-t border-outline-variant/8"
                        >
                          <XCircle className="h-4 w-4" /> Descartar
                        </button>
                      </>
                    )}

                    {invoice.status === 'Proforma' && (
                      <>
                        <button
                          onClick={() => { setShowIssueConfirm(true); setMobileActionsOpen(false) }}
                          className="w-full flex items-center gap-2.5 px-4 py-3 text-[13px] font-semibold text-white bg-primary hover:brightness-110 transition-colors"
                        >
                          <Send className="h-4 w-4" /> Emitir factura
                        </button>
                        <button
                          onClick={() => { voidInvoice.mutate(invoice.id); setMobileActionsOpen(false) }}
                          className="w-full flex items-center gap-2.5 px-4 py-3 text-[13px] text-error hover:bg-error-container transition-colors border-t border-outline-variant/8"
                        >
                          <XCircle className="h-4 w-4" /> Descartar
                        </button>
                      </>
                    )}

                    {invoice.status === 'Issued' && (
                      <>
                        <button
                          onClick={() => { submit.mutate(invoice.id); setMobileActionsOpen(false) }}
                          className="w-full flex items-center gap-2.5 px-4 py-3 text-[13px] text-on-surface hover:bg-surface-container transition-colors"
                        >
                          <ShieldCheck className="h-4 w-4 text-on-surface-variant" /> Reenviar a AEAT
                        </button>
                        <button
                          onClick={() => { setShowRectifyInfo(true); setMobileActionsOpen(false) }}
                          className="w-full flex items-center gap-2.5 px-4 py-3 text-[13px] text-on-surface hover:bg-surface-container transition-colors border-t border-outline-variant/8"
                        >
                          <RotateCcw className="h-4 w-4 text-on-surface-variant" /> Rectificar
                        </button>
                        <button
                          onClick={() => { cancel.mutate({ id: invoice.id, reason: 'Anulada por el emisor' }); setMobileActionsOpen(false) }}
                          className="w-full flex items-center gap-2.5 px-4 py-3 text-[13px] text-error hover:bg-error-container transition-colors border-t border-outline-variant/8"
                        >
                          <Icon name="block" size={16} /> Anular
                        </button>
                      </>
                    )}

                    {invoice.status === 'Rejected' && (
                      <>
                        <button
                          onClick={() => { submit.mutate(invoice.id); setMobileActionsOpen(false) }}
                          className="w-full flex items-center gap-2.5 px-4 py-3 text-[13px] text-on-surface hover:bg-surface-container transition-colors"
                        >
                          <ShieldCheck className="h-4 w-4 text-on-surface-variant" /> Reenviar
                        </button>
                        <button
                          onClick={() => { setShowRectifyInfo(true); setMobileActionsOpen(false) }}
                          className="w-full flex items-center gap-2.5 px-4 py-3 text-[13px] text-on-surface hover:bg-surface-container transition-colors border-t border-outline-variant/8"
                        >
                          <RotateCcw className="h-4 w-4 text-on-surface-variant" /> Rectificar
                        </button>
                      </>
                    )}

                    {['Submitted', 'Accepted'].includes(invoice.status) && (
                      <button
                        onClick={() => { setShowRectifyInfo(true); setMobileActionsOpen(false) }}
                        className="w-full flex items-center gap-2.5 px-4 py-3 text-[13px] text-on-surface hover:bg-surface-container transition-colors"
                      >
                        <RotateCcw className="h-4 w-4 text-on-surface-variant" /> Rectificar
                      </button>
                    )}

                    <button
                      onClick={async () => { setMobileActionsOpen(false); const d = await duplicate.mutateAsync(invoice.id); navigate(`/invoices/${d.id}`) }}
                      disabled={duplicate.isPending}
                      className="w-full flex items-center gap-2.5 px-4 py-3 text-[13px] text-on-surface hover:bg-surface-container transition-colors border-t border-outline-variant/8 disabled:opacity-60"
                    >
                      {duplicate.isPending ? <Loader2 className="h-4 w-4 animate-spin text-on-surface-variant" /> : <Copy className="h-4 w-4 text-on-surface-variant" />}
                      Duplicar factura
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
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
                Esta proforma es un documento informativo para el cliente. No tiene número oficial de factura.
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
              No se ha podido emitir la factura. Inténtalo de nuevo en unos segundos.
            </div>
      )}
      {submit.error && (
        <div className="mb-4 px-4 py-3 rounded-xl bg-error-container text-error text-[13px]">
          No se ha podido enviar la factura. Inténtalo de nuevo en unos segundos.
        </div>
      )}

      {/* Rejection recovery banner */}
      {invoice.status === 'Rejected' && (
        <AeatRejectionBanner rawJson={invoice.aeatRejectionError ?? null} />
      )}

      {/* Document card */}
      <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/10 shadow-[0_4px_24px_rgba(0,0,0,0.04)] overflow-hidden">

        {/* Header */}
        <div className="flex items-start justify-between px-5 sm:px-8 pt-6 sm:pt-8 pb-5 sm:pb-6 border-b border-outline-variant/10">
          <div className="min-w-0 mr-3">
            <h2 className="text-[11px] sm:text-[13px] font-bold text-on-surface-variant uppercase tracking-widest mb-1">
              {invoiceTypeLabel[invoice.invoiceType] ?? 'Factura'}
            </h2>
            <p className="text-[22px] sm:text-[28px] font-semibold tracking-[-0.03em] text-on-surface font-mono truncate">{fullNum}</p>
          </div>
          <span className={`inline-flex items-center px-3 py-1.5 rounded-full text-[12px] font-semibold flex-shrink-0 ${cfg.bg} ${cfg.text}`}>
            {cfg.label}
          </span>
        </div>

        {/* Rectification notice */}
        {invoice.rectificationReason && (
          <div className="px-5 sm:px-8 py-3 bg-warning-container/30 border-b border-outline-variant/10">
            <p className="text-[12px] text-on-surface-variant">
              <span className="font-semibold text-on-surface">Motivo de rectificación: </span>
              {invoice.rectificationReason}
            </p>
          </div>
        )}

        {/* Meta */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 px-5 sm:px-8 py-5 sm:py-6 border-b border-outline-variant/10">
          <div>
            <p className="text-[11px] font-semibold text-on-surface-variant uppercase tracking-wider mb-1">Para</p>
            <p className="text-[14px] font-semibold text-on-surface">{invoice.customerName}</p>
            <p className="text-[12px] text-on-surface-variant font-mono">{invoice.customerTaxId}</p>
          </div>
          <div className="space-y-1.5 sm:text-right">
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
        <div className="px-5 sm:px-8 py-5 sm:py-6">
          {/* Desktop header */}
          <div className="hidden sm:grid grid-cols-[2fr_1fr_1fr_1fr_1fr] gap-3 mb-3">
            {['Concepto', 'Cant.', 'Precio', 'IVA', 'Total'].map((h) => (
              <span key={h} className="text-[11px] font-semibold text-on-surface-variant uppercase tracking-wider">{h}</span>
            ))}
          </div>
          {invoice.lines.map((line) => (
            <div key={line.id}>
              {/* Desktop row */}
              <div className="hidden sm:grid grid-cols-[2fr_1fr_1fr_1fr_1fr] gap-3 items-center py-3 border-t border-outline-variant/5">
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
              {/* Mobile row */}
              <div className="sm:hidden flex justify-between items-start py-3 border-t border-outline-variant/5 gap-3">
                <div className="flex-1 min-w-0">
                  <p className="text-[13.5px] text-on-surface font-medium">{line.description}</p>
                  <p className="text-[11.5px] text-on-surface-variant mt-0.5">
                    {line.quantity} × {formatEuro(line.unitPriceWithoutTax)} · IVA {line.taxRate}%
                    {line.discountRate > 0 && ` · Dto. ${line.discountRate}%`}
                  </p>
                </div>
                <span className="text-[13.5px] font-medium text-on-surface tabular-nums flex-shrink-0">
                  {formatEuro(line.totalAmount)}
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Totals */}
        <div className="px-5 sm:px-8 pb-6 sm:pb-8 pt-2">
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
          <div className="px-5 sm:px-8 pb-6 sm:pb-8 pt-0">
            <div className="rounded-xl bg-surface-container px-4 sm:px-5 py-4">
              <p className="text-[11px] font-semibold text-on-surface-variant uppercase tracking-wider mb-1.5">Notas</p>
              <p className="text-[13.5px] text-on-surface whitespace-pre-line leading-relaxed">{invoice.notes}</p>
            </div>
          </div>
        )}
      </div>
    </motion.div>

    {/* Emitir confirm — irreversible action */}
    <ConfirmDialog
      open={showIssueConfirm}
      title="Emitir factura"
      variant="warning"
      confirmLabel="Sí, emitir"
      cancelLabel="Cancelar"
      message={`Vas a emitir la factura para ${invoice.customerName} por ${invoice.totalAmount.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' })}.\n\nUna vez emitida, la factura queda registrada y no puede modificarse ni eliminarse. Para corregir un error tendrás que emitir una factura rectificativa.`}
      onConfirm={() => { setShowIssueConfirm(false); issue.mutate(invoice.id) }}
      onCancel={() => setShowIssueConfirm(false)}
    />

    {/* Rectify info dialog — explains the mandatory 2-step process */}
    <ConfirmDialog
      open={showRectifyInfo}
      title="Rectificar factura"
      variant="warning"
      confirmLabel="Crear factura rectificativa"
      cancelLabel="Cancelar"
      message={`Una vez emitida, una factura no puede modificarse ni eliminarse. Para corregir un error debes seguir 2 pasos:\n\n① Esta factura rectificativa (R1) va dirigida a ${invoice.customerName} y anula fiscalmente la factura ${fullNum}.\n\n② Después crea una nueva factura correcta para el cliente o importe correcto.`}
      onConfirm={() => {
        setShowRectifyInfo(false)
        navigate(`/invoices/new?rectify=${invoice.id}`)
      }}
      onCancel={() => setShowRectifyInfo(false)}
    />
    </>
  )
}
