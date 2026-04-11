import { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Send, ShieldCheck, XCircle, Download, RotateCcw, FileDown, FileSpreadsheet } from 'lucide-react'
import { Icon } from '../../components/ui/Icon'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import { useInvoice, useIssueInvoice, useSubmitInvoice, useCancelInvoice } from '../../hooks/useInvoices'
import { invoicesApi } from '../../api/invoices'
import { issuerApi } from '../../api/quotes'
import { useAuthStore } from '../../store/authStore'
import { formatEuro, formatDate } from '../../utils/formatters'
import type { InvoiceDetail, InvoiceStatus } from '../../types/invoice.types'

const statusConfig: Record<InvoiceStatus, { label: string; bg: string; text: string }> = {
  Draft:     { label: 'Borrador',          bg: 'bg-surface-container-high',          text: 'text-on-surface-variant' },
  Issued:    { label: 'Emitida',           bg: 'bg-tertiary-fixed',                  text: 'text-on-tertiary-fixed-variant' },
  Submitted: { label: 'Enviada a AEAT',    bg: 'bg-primary-fixed',                   text: 'text-on-primary-fixed-variant' },
  Accepted:  { label: 'Aceptada por AEAT', bg: 'bg-primary-fixed',                   text: 'text-on-primary-fixed-variant' },
  Rejected:  { label: 'Rechazada',         bg: 'bg-error-container',                 text: 'text-on-error-container' },
  Cancelled: { label: 'Anulada',           bg: 'bg-error-container',                 text: 'text-on-error-container' },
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

// ── helpers ───────────────────────────────────────────────────────────────────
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
async function exportPdf(invoice: InvoiceDetail, issuerId: string) {
  try {
    const jsPDFModule = await import('jspdf')
    const JsPDF: any = (jsPDFModule as any).jsPDF ?? jsPDFModule.default
    const autoTableModule = await import('jspdf-autotable')
    const autoTable: any = autoTableModule.default ?? (autoTableModule as any).autoTable

    const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
    const margin = 20
    let y = margin

    // Logo
    let rawLogo: string | null = null
    try {
      const result = await issuerApi.getLogo(issuerId)
      rawLogo = result.logoBase64 ?? null
    } catch { /* logo is optional */ }

    if (rawLogo) {
      const logo = await normalizeLogoForPdf(rawLogo)
      if (logo) {
        try {
          const MAX_DISPLAY_W = 80
          const MAX_DISPLAY_H = 32
          const ratio = Math.min(MAX_DISPLAY_W / logo.pxW, MAX_DISPLAY_H / logo.pxH)
          const dW = Math.round(logo.pxW * ratio * 10) / 10
          const dH = Math.round(logo.pxH * ratio * 10) / 10
          doc.addImage(logo.dataUrl, 'jpeg', margin, y, dW, dH)
          y += dH + 6
        } catch { /* logo is optional */ }
      }
    }

    // Title
    const title = invoiceTypeLabel[invoice.invoiceType] ?? 'FACTURA'
    doc.setFontSize(22)
    doc.setTextColor(0, 74, 198)
    doc.text(title, margin, y + 6)

    // Invoice meta (right side)
    const fullNum = `${invoice.seriesCode}-${invoice.invoiceNumber}`
    doc.setFontSize(9)
    doc.setTextColor(100, 100, 100)
    const rightX = 190
    doc.text(`Nº: ${fullNum}`, rightX, y, { align: 'right' })
    doc.text(`Tipo: ${invoice.invoiceType}`, rightX, y + 5, { align: 'right' })
    doc.text(`Fecha: ${formatDate(invoice.issueDate)}`, rightX, y + 10, { align: 'right' })
    if (invoice.operationDate)
      doc.text(`Fecha operación: ${formatDate(invoice.operationDate)}`, rightX, y + 15, { align: 'right' })

    y += invoice.operationDate ? 26 : 20

    // Rectification info
    if (invoice.rectificationReason) {
      doc.setFontSize(8)
      doc.setTextColor(180, 80, 0)
      doc.text(`Motivo de rectificación: ${invoice.rectificationReason}`, margin, y)
      y += 5
    }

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
    doc.text(invoice.customerName, margin, y)
    y += 5
    doc.setFontSize(9)
    doc.setTextColor(100, 100, 100)
    doc.text(`NIF/CIF: ${invoice.customerTaxId}`, margin, y)
    y += 10

    // Lines table
    autoTable(doc, {
      startY: y,
      head: [['Descripción', 'Cant.', 'Precio unit.', 'Dto.', 'Base', 'IVA', 'Total']],
      body: invoice.lines.map((l) => [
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

    const tableBottom: number = (doc as any).lastAutoTable?.finalY ?? y + 40
    let finalY = tableBottom + 8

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
    doc.text(formatEuro(invoice.totalTaxableBase), 188, finalY + 7, { align: 'right' })
    doc.text(formatEuro(invoice.totalTaxAmount), 188, finalY + 13, { align: 'right' })
    doc.setFontSize(11)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(0, 74, 198)
    doc.text(formatEuro(invoice.totalAmount), 188, finalY + 23, { align: 'right' })

    finalY += 36

    // Notes
    if (invoice.notes) {
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(8)
      doc.setTextColor(120, 120, 120)
      doc.text('NOTAS', margin, finalY)
      doc.setTextColor(60, 60, 60)
      doc.setFontSize(9)
      const noteLines = doc.splitTextToSize(invoice.notes, 120)
      doc.text(noteLines, margin, finalY + 5)
      finalY += 5 + noteLines.length * 4.5
    }

    // QR VeriFactu — only for issued/submitted/accepted invoices
    const hasQr = ['Issued', 'Submitted', 'Accepted'].includes(invoice.status)
    if (hasQr) {
      const qrBase64 = await invoicesApi.getQrBase64(invoice.id)
      if (qrBase64) {
        const QR_SIZE = 30 // mm
        const qrX = 190 - QR_SIZE
        // Place QR alongside notes or at tableBottom+36 if no notes
        const qrY = tableBottom + 36
        try {
          doc.addImage(qrBase64, 'PNG', qrX, qrY, QR_SIZE, QR_SIZE)
          doc.setFontSize(6.5)
          doc.setFont('helvetica', 'normal')
          doc.setTextColor(120, 120, 120)
          doc.text('Verificación VeriFactu', qrX + QR_SIZE / 2, qrY + QR_SIZE + 3, { align: 'center' })
          doc.text('(RD 1007/2023 Art. 3.11)', qrX + QR_SIZE / 2, qrY + QR_SIZE + 6.5, { align: 'center' })
        } catch { /* QR is optional */ }
      }
    }

    doc.save(`factura-${invoice.seriesCode}-${invoice.invoiceNumber}.pdf`)
  } catch (err) {
    console.error('PDF generation failed:', err)
    alert('No se pudo generar el PDF. Comprueba la consola para más detalles.')
  }
}

// ── Excel export ──────────────────────────────────────────────────────────────
async function exportExcel(invoice: InvoiceDetail, issuerName: string) {
  const XLSX = await import('xlsx')

  const title = invoiceTypeLabel[invoice.invoiceType] ?? 'FACTURA'
  const fullNum = `${invoice.seriesCode}-${invoice.invoiceNumber}`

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
  XLSX.writeFile(wb, `factura-${invoice.seriesCode}-${invoice.invoiceNumber}.xlsx`)
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function InvoiceDetailPage() {
  const { id }     = useParams<{ id: string }>()
  const navigate   = useNavigate()
  const issuerId   = useAuthStore((s) => s.user?.tenantId ?? '')
  const issuerName = useAuthStore((s) => s.user?.tenantName ?? '')
  const { data: invoice, isLoading } = useInvoice(id!)
  const issue  = useIssueInvoice()
  const submit = useSubmitInvoice()
  const cancel = useCancelInvoice()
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
  const fullNum = `${invoice.seriesCode}-${invoice.invoiceNumber}`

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
            onClick={() => exportPdf(invoice, issuerId)}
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

          {/* Rectify button */}
          {['Issued', 'Submitted', 'Accepted'].includes(invoice.status) && (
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

      {/* Error messages */}
      {issue.error && (
        <div className="mb-4 px-4 py-3 rounded-xl bg-error-container text-error text-[13px]">
          Error al emitir la factura. Comprueba que el servidor esté activo.
        </div>
      )}
      {submit.error && (
        <div className="mb-4 px-4 py-3 rounded-xl bg-error-container text-error text-[13px]">
          Error al enviar a AEAT. Inténtalo de nuevo.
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
