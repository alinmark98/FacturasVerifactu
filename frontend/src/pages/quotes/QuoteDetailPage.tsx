import { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { FileDown, FileSpreadsheet, Pencil } from 'lucide-react'
import { Icon } from '../../components/ui/Icon'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import { quotesApi, issuerApi } from '../../api/quotes'
import { useAuthStore } from '../../store/authStore'
import { formatEuro, formatDate } from '../../utils/formatters'
import type { QuoteDetail, QuoteStatus } from '../../types/quote.types'

const statusConfig: Record<QuoteStatus, { label: string; bg: string; text: string }> = {
  Draft:     { label: 'Borrador',   bg: 'bg-surface-container-high',   text: 'text-on-surface-variant' },
  Sent:      { label: 'Enviado',    bg: 'bg-tertiary-fixed',            text: 'text-on-tertiary-fixed-variant' },
  Accepted:  { label: 'Aceptado',   bg: 'bg-primary-fixed',             text: 'text-on-primary-fixed-variant' },
  Rejected:  { label: 'Rechazado',  bg: 'bg-error-container',           text: 'text-on-error-container' },
  Cancelled: { label: 'Anulado',    bg: 'bg-error-container',           text: 'text-on-error-container' },
}

// ── helpers ───────────────────────────────────────────────────────────────────
// Normalizes any image (PNG/JPEG/WebP) to a JPEG data URL scaled to ≤800×320 px.
// Returns { dataUrl, pxW, pxH } so the caller can compute a proportional display size.
async function normalizeLogoForPdf(
  src: string,
): Promise<{ dataUrl: string; pxW: number; pxH: number } | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      try {
        const w0 = img.naturalWidth
        const h0 = img.naturalHeight
        if (!w0 || !h0) { resolve(null); return }
        const MAX_W = 800
        const MAX_H = 320
        const scale = Math.min(1, MAX_W / w0, MAX_H / h0)
        const w = Math.max(1, Math.round(w0 * scale))
        const h = Math.max(1, Math.round(h0 * scale))
        const canvas = document.createElement('canvas')
        canvas.width  = w
        canvas.height = h
        const ctx = canvas.getContext('2d')!
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, w, h)
        ctx.drawImage(img, 0, 0, w, h)
        resolve({ dataUrl: canvas.toDataURL('image/jpeg', 0.88), pxW: w, pxH: h })
      } catch { resolve(null) }
    }
    img.onerror = () => resolve(null)
    img.src = src.startsWith('data:') ? src : `data:image/png;base64,${src}`
  })
}

// ── PDF export ────────────────────────────────────────────────────────────────
async function exportPdf(quote: QuoteDetail, issuerId: string) {
  try {
  // jsPDF v4 uses named export; keep fallback for older builds
  const jsPDFModule = await import('jspdf')
  const JsPDF: any = (jsPDFModule as any).jsPDF ?? jsPDFModule.default
  // jspdf-autotable v5 still ships a default export but guard against named-only builds
  const autoTableModule = await import('jspdf-autotable')
  const autoTable: any = autoTableModule.default ?? (autoTableModule as any).autoTable

  const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const margin = 20
  let y = margin

  // Logo — fetched lazily (only when the user requests the PDF)
  let rawLogo: string | null = null
  try {
    const result = await issuerApi.getLogo(issuerId)
    rawLogo = result.logoBase64 ?? null
  } catch { /* logo is optional */ }

  if (rawLogo) {
    const logo = await normalizeLogoForPdf(rawLogo)
    if (logo) {
      try {
        // Fit within 80 mm wide × 32 mm tall, preserving aspect ratio
        const MAX_DISPLAY_W = 80
        const MAX_DISPLAY_H = 32
        const ratio = Math.min(MAX_DISPLAY_W / logo.pxW, MAX_DISPLAY_H / logo.pxH)
        const dW = Math.round(logo.pxW * ratio * 10) / 10
        const dH = Math.round(logo.pxH * ratio * 10) / 10
        doc.addImage(logo.dataUrl, 'jpeg', margin, y, dW, dH)
        y += dH + 6
      } catch { /* logo is optional — continue without it */ }
    }
  }

  // Title
  doc.setFontSize(22)
  doc.setTextColor(0, 74, 198)
  doc.text('PRESUPUESTO', margin, y + 6)

  // Quote meta (right side)
  doc.setFontSize(9)
  doc.setTextColor(100, 100, 100)
  const rightX = 190
  doc.text(`Nº: ${quote.seriesCode}-${quote.quoteNumber}`, rightX, y, { align: 'right' })
  doc.text(`Fecha: ${formatDate(quote.issueDate)}`, rightX, y + 5, { align: 'right' })
  if (quote.expiryDate)
    doc.text(`Válido hasta: ${formatDate(quote.expiryDate)}`, rightX, y + 10, { align: 'right' })

  y += 18

  // Divider
  doc.setDrawColor(220, 220, 220)
  doc.line(margin, y, 190, y)
  y += 6

  // Client info
  doc.setFontSize(8)
  doc.setTextColor(120, 120, 120)
  doc.text('CLIENTE', margin, y)
  y += 4
  doc.setFontSize(11)
  doc.setTextColor(30, 30, 30)
  doc.text(quote.customerName, margin, y)
  y += 5
  doc.setFontSize(9)
  doc.setTextColor(100, 100, 100)
  doc.text(`NIF/CIF: ${quote.customerTaxId}`, margin, y)
  y += 10

  // Lines table
  autoTable(doc, {
    startY: y,
    head: [['Descripción', 'Cant.', 'Precio unit.', 'Dto.', 'Base', 'IVA', 'Total']],
    body: quote.lines.map((l) => [
      l.description,
      l.quantity.toString(),
      formatEuro(l.unitPriceWithoutTax),
      l.discountRate > 0 ? `${l.discountRate}%` : '—',
      formatEuro(l.taxableBase),
      `${l.taxRate}%`,
      formatEuro(l.totalAmount),
    ]),
    styles: { fontSize: 9, cellPadding: 3 },
    headStyles: { fillColor: [0, 74, 198], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 249, 255] },
    columnStyles: {
      0: { cellWidth: 'auto' },
      1: { cellWidth: 15, halign: 'right' },
      2: { cellWidth: 25, halign: 'right' },
      3: { cellWidth: 15, halign: 'right' },
      4: { cellWidth: 25, halign: 'right' },
      5: { cellWidth: 15, halign: 'right' },
      6: { cellWidth: 25, halign: 'right' },
    },
    margin: { left: margin, right: margin },
  })

  // jspdf-autotable v5 stores result on doc.lastAutoTable (same as v3).
  // Use optional chaining to avoid TypeError if the property is absent in future versions.
  const tableBottom: number = (doc as any).lastAutoTable?.finalY ?? y + 40
  const finalY = tableBottom + 8

  // Totals box
  const totalsX = 120
  doc.setDrawColor(220, 220, 220)
  doc.setFillColor(248, 249, 255)
  doc.roundedRect(totalsX, finalY, 70, 28, 2, 2, 'FD')

  doc.setFontSize(9)
  doc.setTextColor(100, 100, 100)
  doc.text('Base imponible:', totalsX + 4, finalY + 7)
  doc.text('IVA:', totalsX + 4, finalY + 13)
  doc.setFontSize(11)
  doc.setTextColor(0, 74, 198)
  doc.setFont('helvetica', 'bold')
  doc.text('TOTAL:', totalsX + 4, finalY + 23)

  doc.setFontSize(9)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(30, 30, 30)
  doc.text(formatEuro(quote.totalTaxableBase), 188, finalY + 7, { align: 'right' })
  doc.text(formatEuro(quote.totalTaxAmount), 188, finalY + 13, { align: 'right' })
  doc.setFontSize(11)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(0, 74, 198)
  doc.text(formatEuro(quote.totalAmount), 188, finalY + 23, { align: 'right' })

  // Notes
  if (quote.notes) {
    const notesY = finalY + 36
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(120, 120, 120)
    doc.text('NOTAS', margin, notesY)
    doc.setTextColor(60, 60, 60)
    doc.setFontSize(9)
    const lines = doc.splitTextToSize(quote.notes, 170)
    doc.text(lines, margin, notesY + 5)
  }

  doc.save(`presupuesto-${quote.seriesCode}-${quote.quoteNumber}.pdf`)
  } catch (err) {
    console.error('PDF generation failed:', err)
    alert('No se pudo generar el PDF. Comprueba la consola para más detalles.')
  }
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

  const sendMutation   = useMutation({ mutationFn: () => quotesApi.send(id!), onSuccess: invalidate })
  const acceptMutation = useMutation({ mutationFn: () => quotesApi.accept(id!), onSuccess: invalidate })
  const rejectMutation = useMutation({ mutationFn: () => quotesApi.reject(id!), onSuccess: invalidate })
  const cancelMutation = useMutation({
    mutationFn: () => quotesApi.cancel(id!),
    onSuccess: () => { invalidate(); navigate('/quotes') },
  })
  const deleteMutation = useMutation({
    mutationFn: () => quotesApi.delete(id!),
    onSuccess: () => navigate('/quotes'),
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
            onClick={() => exportPdf(quote, issuerId)}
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
