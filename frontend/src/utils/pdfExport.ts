/**
 * pdfExport.ts — Professional PDF generator for invoices and quotes.
 *
 * Design language:
 *   - Primary (navy): #0f172a  — headings, body text
 *   - Accent (blue):  #2563eb  — title, totals highlight, accent bar
 *   - Blue light:     #eff6ff  — meta card bg, table header bg, totals card bg
 *   - Gray:           #64748b  — section labels, secondary text
 *   - Gray light:     #f8fafc  — alternating table rows
 *   - Border:         #e2e8f0  — separator lines, card borders
 */

import { invoicesApi } from '../api/invoices'
import { issuerApi, type IssuerProfile } from '../api/quotes'
import type { InvoiceDetail } from '../types/invoice.types'
import type { QuoteDetail } from '../types/quote.types'
import { formatEuro, formatDate } from './formatters'

// ── Color palette ─────────────────────────────────────────────────────────────
const NAVY   = [15,  23,  42]  as const
const BLUE   = [37,  99,  235] as const
const BLUE_L = [239, 246, 255] as const
const GRAY   = [100, 116, 139] as const
const GRAY_L = [248, 250, 252] as const
const BORDER = [226, 232, 240] as const

// ── Layout constants ──────────────────────────────────────────────────────────
const ML = 14   // left margin
const MR = 196  // right edge  (210 - 14)
const W  = 182  // content width
const MT = 14   // top margin

// ── Invoice type labels ───────────────────────────────────────────────────────
const INVOICE_TYPE_TITLE: Record<string, string> = {
  F1: 'FACTURA',
  F2: 'FACTURA SIMPLIFICADA',
  F3: 'FACTURA SUSTITUTIVA',
  R1: 'FACTURA RECTIFICATIVA',
  R2: 'FACTURA RECTIFICATIVA',
  R3: 'FACTURA RECTIFICATIVA',
  R4: 'FACTURA RECTIFICATIVA',
  R5: 'FACTURA RECT. SIMPLIFICADA',
}

const INVOICE_TYPE_DESC: Record<string, string> = {
  F1: 'Factura ordinaria',
  F2: 'Factura simplificada',
  F3: 'Factura sustitutiva',
  R1: 'Factura rectificativa',
  R2: 'Factura rectificativa',
  R3: 'Factura rectificativa',
  R4: 'Factura rectificativa',
  R5: 'Rect. simplificada',
}

// ── Logo normalizer ───────────────────────────────────────────────────────────
async function normalizeLogo(
  src: string,
): Promise<{ dataUrl: string; pxW: number; pxH: number } | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      try {
        const w0 = img.naturalWidth
        const h0 = img.naturalHeight
        if (!w0 || !h0) { resolve(null); return }
        const scale = Math.min(1, 800 / w0, 320 / h0)
        const w = Math.max(1, Math.round(w0 * scale))
        const h = Math.max(1, Math.round(h0 * scale))
        const canvas = document.createElement('canvas')
        canvas.width = w; canvas.height = h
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

// ── Helper: set doc color shortcuts ──────────────────────────────────────────
function fill(doc: any, c: readonly [number, number, number]) {
  doc.setFillColor(c[0], c[1], c[2])
}
function stroke(doc: any, c: readonly [number, number, number]) {
  doc.setDrawColor(c[0], c[1], c[2])
}
function color(doc: any, c: readonly [number, number, number]) {
  doc.setTextColor(c[0], c[1], c[2])
}

// ── Format IBAN for display (grouped in 4s) ───────────────────────────────────
function fmtIban(raw: string): string {
  const clean = raw.replace(/\s/g, '').toUpperCase()
  return clean.match(/.{1,4}/g)?.join(' ') ?? clean
}

// ── Core shared PDF builder ───────────────────────────────────────────────────
interface PdfConfig {
  title:               string
  typeDesc:            string
  typeCode:            string
  fullNumber:          string
  issueDate:           string
  extraDate?:          { label: string; value: string }
  rectificationReason?: string
  customerSectionLabel?: string
  customerName:        string
  customerTaxId:       string
  customerAddress?:    string
  customerPostalCode?: string
  customerCity?:       string
  lines: Array<{
    description:         string
    quantity:            number
    unitPriceWithoutTax: number
    discountRate:        number
    taxableBase:         number
    taxRate:             number
    totalAmount:         number
  }>
  totalTaxableBase:    number
  totalTaxAmount:      number
  totalAmount:         number
  notes?:              string | null
  issuerProfile:       IssuerProfile
  logoData?:           string | null
  qrData?:             string | null
  aeatCsv?:            string | null
  disclaimerBanner?:   string
}

async function buildPdfAsync(config: PdfConfig): Promise<any> {
  const jsPDFModule = await import('jspdf')
  const JsPDF: any = (jsPDFModule as any).jsPDF ?? jsPDFModule.default
  const autoTableModule = await import('jspdf-autotable')
  const autoTable: any = autoTableModule.default ?? (autoTableModule as any).autoTable

  const {
    title, typeDesc, typeCode, fullNumber, issueDate, extraDate,
    rectificationReason,
    customerSectionLabel = 'FACTURADO A',
    customerName, customerTaxId,
    customerAddress, customerPostalCode, customerCity,
    lines, totalTaxableBase, totalTaxAmount, totalAmount,
    notes, issuerProfile, logoData, qrData, aeatCsv, disclaimerBanner,
  } = config

  const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })

  // ── Helpers ─────────────────────────────────────────────────────────────────
  const setFont = (style: 'normal' | 'bold') => doc.setFont('helvetica', style)

  // ── SECTION 1: HEADER ───────────────────────────────────────────────────────
  let y = MT

  // Company info block — right-aligned, fixed top
  const infoX = MR
  const infoY = MT + 1

  setFont('bold')
  doc.setFontSize(10.5)
  color(doc, NAVY)
  doc.text(issuerProfile.tradeName ?? issuerProfile.name, infoX, infoY, { align: 'right' })

  setFont('normal')
  doc.setFontSize(8)
  color(doc, GRAY)
  doc.text(`NIF: ${issuerProfile.taxId}`, infoX, infoY + 5, { align: 'right' })

  const addressLine = [issuerProfile.address, `${issuerProfile.postalCode} ${issuerProfile.city}`]
    .filter(Boolean).join('  ·  ')
  doc.text(addressLine, infoX, infoY + 10, { align: 'right' })

  const contactLine = [issuerProfile.email, issuerProfile.phone].filter(Boolean).join('  ·  ')
  doc.text(contactLine, infoX, infoY + 15, { align: 'right' })

  // Logo — left side
  let logoBottom = infoY + 19  // minimum height to clear company info
  if (logoData) {
    const logo = await normalizeLogo(logoData)
    if (logo) {
      const ratio = Math.min(70 / logo.pxW, 22 / logo.pxH)
      const dW = Math.round(logo.pxW * ratio * 10) / 10
      const dH = Math.round(logo.pxH * ratio * 10) / 10
      try {
        doc.addImage(logo.dataUrl, 'jpeg', ML, MT, dW, dH)
        logoBottom = Math.max(logoBottom, MT + dH)
      } catch { /* optional */ }
    }
  }

  y = logoBottom + 6

  // Separator line
  stroke(doc, BORDER)
  doc.setLineWidth(0.25)
  doc.line(ML, y, MR, y)
  y += 9

  // ── DISCLAIMER BANNER (non-fiscal / draft documents) ─────────────────────────
  if (disclaimerBanner) {
    const AMBER_BG = [255, 251, 235] as const
    const AMBER_BD = [245, 158,  11] as const
    const AMBER_TX = [146,  64,  14] as const
    fill(doc, AMBER_BG)
    stroke(doc, AMBER_BD)
    doc.setLineWidth(0.4)
    doc.roundedRect(ML, y, W, 8, 1.5, 1.5, 'FD')
    doc.setFontSize(7.5)
    setFont('bold')
    color(doc, AMBER_TX)
    doc.text(disclaimerBanner, ML + W / 2, y + 5, { align: 'center' })
    y += 14
  }

  // ── SECTION 2: INVOICE TITLE + META CARD ────────────────────────────────────
  const metaLines: string[][] = [
    ['Número', fullNumber],
    ['Tipo',   typeDesc],
    ['Fecha',  formatDate(issueDate)],
  ]
  if (extraDate) metaLines.push([extraDate.label, formatDate(extraDate.value)])

  const metaCardH = 7 + metaLines.length * 6.5
  const metaCardW = 76
  const metaCardX = MR - metaCardW
  const metaCardY = y - 2

  // Draw meta card background
  fill(doc, BLUE_L)
  stroke(doc, BORDER)
  doc.setLineWidth(0.3)
  doc.roundedRect(metaCardX, metaCardY, metaCardW, metaCardH, 2.5, 2.5, 'FD')

  // Meta card content
  doc.setFontSize(7.5)
  let mY = metaCardY + 6
  for (const [label, value] of metaLines) {
    color(doc, GRAY)
    setFont('normal')
    doc.text(label, metaCardX + 4, mY)
    color(doc, NAVY)
    setFont('bold')
    doc.text(value, metaCardX + metaCardW - 4, mY, { align: 'right' })
    mY += 6.5
  }

  // Rectification reason inside meta card
  if (rectificationReason) {
    color(doc, [180, 60, 0])
    setFont('normal')
    doc.setFontSize(7)
    const lines2 = doc.splitTextToSize(`Motivo: ${rectificationReason}`, metaCardW - 8)
    doc.text(lines2, metaCardX + 4, mY)
  }

  // Invoice title (left side, vertically centered with card)
  // Auto-scale font so the title never overlaps the meta card.
  const maxTitleW = metaCardX - ML - 10   // gap of 10mm before the card
  setFont('bold')
  let titleFontSize = 26
  doc.setFontSize(titleFontSize)
  while (doc.getTextWidth(title) > maxTitleW && titleFontSize > 14) {
    titleFontSize -= 0.5
    doc.setFontSize(titleFontSize)
  }
  color(doc, NAVY)
  doc.text(title, ML, y + 8)

  // Type code badge (small, after title)
  if (typeCode) {
    const badgeText = typeCode
    doc.setFontSize(8.5)
    const badgeW = doc.getTextWidth(badgeText) + 6
    fill(doc, BLUE_L)
    doc.roundedRect(ML, y + 11, badgeW, 6, 1, 1, 'F')
    color(doc, BLUE)
    setFont('bold')
    doc.text(badgeText, ML + 3, y + 15.5)
  }

  y = Math.max(y + metaCardH + 2, y + 22)

  // Accent bar (2mm, full width)
  fill(doc, BLUE)
  doc.rect(ML, y, W, 2, 'F')
  y += 8

  // ── SECTION 3: CLIENT ────────────────────────────────────────────────────────
  doc.setFontSize(7)
  setFont('bold')
  color(doc, GRAY)
  doc.text(customerSectionLabel, ML, y)
  y += 5

  setFont('bold')
  doc.setFontSize(11)
  color(doc, NAVY)
  doc.text(customerName, ML, y)
  y += 5.5

  setFont('normal')
  doc.setFontSize(8.5)
  color(doc, GRAY)
  doc.text(`NIF/CIF: ${customerTaxId}`, ML, y)
  y += 5

  if (customerAddress) {
    const addrStr = customerPostalCode && customerCity
      ? `${customerAddress}  ·  ${customerPostalCode} ${customerCity}`
      : customerAddress
    doc.text(addrStr, ML, y)
    y += 5
  }

  y += 5

  // ── SECTION 4: TABLE ─────────────────────────────────────────────────────────
  autoTable(doc, {
    startY: y,
    head: [['Descripción', 'Cant.', 'P. unit.', 'Dto.', 'Base imp.', 'IVA', 'Total']],
    body: lines.map((l) => [
      l.description,
      l.quantity % 1 === 0 ? l.quantity.toString() : l.quantity.toFixed(2),
      formatEuro(l.unitPriceWithoutTax),
      l.discountRate > 0 ? `${l.discountRate}%` : '—',
      formatEuro(l.taxableBase),
      `${l.taxRate}%`,
      formatEuro(l.totalAmount),
    ]),
    styles: {
      fontSize:    8.5,
      cellPadding: { top: 3.5, bottom: 3.5, left: 3, right: 3 },
      textColor:   [...NAVY],
      lineWidth:   0,
    },
    headStyles: {
      fillColor:   [...BLUE_L],
      textColor:   [...BLUE],
      fontStyle:   'bold',
      fontSize:    7.5,
      lineWidth:   0,
      cellPadding: { top: 4, bottom: 4, left: 3, right: 3 },
    },
    alternateRowStyles: { fillColor: [...GRAY_L], lineWidth: 0 },
    columnStyles: {
      0: { cellWidth: 'auto',  halign: 'left'  },
      1: { cellWidth: 13,      halign: 'right' },
      2: { cellWidth: 25,      halign: 'right' },
      3: { cellWidth: 13,      halign: 'right' },
      4: { cellWidth: 28,      halign: 'right' },
      5: { cellWidth: 12,      halign: 'right' },
      6: { cellWidth: 28,      halign: 'right' },
    },
    // headStyles can override columnStyles halign — force it explicitly per column
    didParseCell: (data: any) => {
      if (data.section === 'head') {
        data.cell.styles.halign = data.column.index === 0 ? 'left' : 'right'
      }
    },
    margin: { left: ML, right: ML },
  })

  const tableBottom: number = (doc as any).lastAutoTable?.finalY ?? y + 40

  // ── SECTION 5: TOTALS + NOTES ────────────────────────────────────────────────
  const RESERVE = 85
  const PAGE_H  = 297
  const MB      = 16

  if (tableBottom + RESERVE > PAGE_H - MB) {
    doc.addPage()
    y = MT + 4
  } else {
    y = tableBottom + 10
  }

  // Totals card (right-aligned)
  const tcW   = 74
  const tcX   = MR - tcW
  let   tcY   = y
  const tcPad = 4

  // Calculate VAT breakdown (group by rate)
  const vatGroups = lines.reduce((acc, l) => {
    const key = l.taxRate
    if (!acc[key]) acc[key] = { rate: l.taxRate, base: 0, amount: 0 }
    acc[key].base   += l.taxableBase
    acc[key].amount += l.taxableBase * l.taxRate / 100
    return acc
  }, {} as Record<number, { rate: number; base: number; amount: number }>)
  const vatRows = Object.values(vatGroups).sort((a, b) => a.rate - b.rate)

  const linesCount = vatRows.length + 1 + 2
  const tcH = tcPad + linesCount * 6.5 + tcPad + 4

  fill(doc, BLUE_L)
  stroke(doc, BORDER)
  doc.setLineWidth(0.3)
  doc.roundedRect(tcX, tcY, tcW, tcH, 2.5, 2.5, 'FD')

  let ry = tcY + tcPad + 5
  const labelX = tcX + tcPad
  const valueX = tcX + tcW - tcPad

  doc.setFontSize(8.5)
  setFont('normal')

  // Base imponible
  color(doc, GRAY)
  doc.text('Base imponible', labelX, ry)
  color(doc, NAVY)
  doc.text(formatEuro(totalTaxableBase), valueX, ry, { align: 'right' })
  ry += 6.5

  // VAT rows
  for (const vg of vatRows) {
    color(doc, GRAY)
    doc.text(`IVA ${vg.rate}%`, labelX, ry)
    color(doc, NAVY)
    doc.text(formatEuro(vg.amount), valueX, ry, { align: 'right' })
    ry += 6.5
  }

  // Separator line inside card
  stroke(doc, BORDER)
  doc.setLineWidth(0.25)
  doc.line(tcX + 3, ry - 1.5, tcX + tcW - 3, ry - 1.5)
  ry += 3

  // TOTAL row
  setFont('bold')
  doc.setFontSize(13)
  color(doc, BLUE)
  doc.text('TOTAL', labelX, ry + 1)
  doc.text(formatEuro(totalAmount), valueX, ry + 1, { align: 'right' })

  // Notes (left side, same vertical area)
  if (notes) {
    doc.setFontSize(7)
    setFont('bold')
    color(doc, GRAY)
    doc.text('NOTAS', ML, y)

    doc.setFontSize(8.5)
    setFont('normal')
    color(doc, NAVY)
    const maxNotesW = tcX - ML - 8
    const noteLines = doc.splitTextToSize(notes, maxNotesW)
    doc.text(noteLines, ML, y + 5)
  }

  y = tcY + tcH + 10

  // ── SECTION 6: PAYMENT ───────────────────────────────────────────────────────
  if (issuerProfile.iban) {
    const pbW = 120
    fill(doc, GRAY_L)
    stroke(doc, BORDER)
    doc.setLineWidth(0.25)
    doc.roundedRect(ML, y, pbW, 22, 2, 2, 'FD')

    doc.setFontSize(7)
    setFont('bold')
    color(doc, GRAY)
    doc.text('DATOS DE PAGO', ML + 4, y + 6)

    doc.setFontSize(8.5)
    setFont('normal')
    color(doc, NAVY)
    doc.text('Transferencia bancaria', ML + 4, y + 12)
    doc.text(`IBAN: ${fmtIban(issuerProfile.iban)}`, ML + 4, y + 18)

    y += 28
  }

  // ── SECTION 7: VERIFACTU FOOTER (invoices only) ──────────────────────────────
  if (qrData) {
    stroke(doc, BORDER)
    doc.setLineWidth(0.25)
    doc.line(ML, y, MR, y)
    y += 6

    const QR = 28

    try {
      doc.addImage(qrData, 'PNG', MR - QR, y, QR, QR)
    } catch { /* optional */ }

    doc.setFontSize(8)
    setFont('bold')
    color(doc, NAVY)
    doc.text('Factura verificable en la Sede Electrónica de la AEAT', ML, y + 5)

    doc.setFontSize(7.5)
    setFont('normal')
    color(doc, GRAY)
    if (aeatCsv) {
      doc.text(`CSV: ${aeatCsv}`, ML, y + 11)
      doc.text('Conforme al RD 1007/2023 (VeriFactu) y al RD 1619/2012 (Facturación)', ML, y + 16)
    } else {
      doc.text('Conforme al RD 1007/2023 (VeriFactu) y al RD 1619/2012 (Facturación)', ML, y + 11)
    }
  }

  return doc
}

// ── Public API ────────────────────────────────────────────────────────────────

export async function exportInvoicePdf(invoice: InvoiceDetail, issuerId: string): Promise<void> {
  try {
    const isDraft    = invoice.status === 'Draft'
    const isProforma = invoice.status === 'Proforma'
    const [profileResult, logoResult, qrResult] = await Promise.all([
      issuerApi.getProfile(issuerId),
      issuerApi.getLogo(issuerId).catch(() => ({ logoBase64: null })),
      ['Issued', 'Submitted', 'Accepted'].includes(invoice.status)
        ? invoicesApi.getQrBase64(invoice.id)
        : Promise.resolve(null),
    ])

    const doc = await buildPdfAsync({
      title:               isDraft    ? 'BORRADOR'
                         : isProforma ? 'PROFORMA'
                         :               INVOICE_TYPE_TITLE[invoice.invoiceType] ?? 'FACTURA',
      typeDesc:            isDraft    ? 'Borrador'
                         : isProforma ? 'Proforma'
                         :               INVOICE_TYPE_DESC[invoice.invoiceType]  ?? 'Factura',
      typeCode:            (isDraft || isProforma) ? '' : invoice.invoiceType,
      fullNumber:          invoice.invoiceNumber
                             ? `${invoice.seriesCode}-${invoice.invoiceNumber}`
                             : isDraft ? 'BORRADOR' : 'PROFORMA',
      disclaimerBanner:    isDraft    ? 'BORRADOR — Documento no emitido. No tiene validez fiscal.'
                         : isProforma ? 'PROFORMA — Documento informativo. No tiene validez fiscal oficial.'
                         :               undefined,
      issueDate:           invoice.issueDate,
      extraDate:           invoice.operationDate
                             ? { label: 'Operación', value: invoice.operationDate }
                             : undefined,
      rectificationReason: invoice.rectificationReason ?? undefined,
      customerName:        invoice.customerName,
      customerTaxId:       invoice.customerTaxId,
      customerAddress:     invoice.customerAddress || undefined,
      customerPostalCode:  invoice.customerPostalCode || undefined,
      customerCity:        invoice.customerCity || undefined,
      lines:               invoice.lines,
      totalTaxableBase:    invoice.totalTaxableBase,
      totalTaxAmount:      invoice.totalTaxAmount,
      totalAmount:         invoice.totalAmount,
      notes:               invoice.notes,
      issuerProfile:       profileResult,
      logoData:            logoResult.logoBase64,
      qrData:              qrResult,
      aeatCsv:             undefined,
    })

    const filename = invoice.invoiceNumber
      ? `factura-${invoice.seriesCode}-${invoice.invoiceNumber}.pdf`
      : `factura-borrador-${invoice.id.slice(0, 8)}.pdf`
    doc.save(filename)
  } catch (err) {
    alert('No se pudo generar el PDF.')
  }
}

export async function buildInvoicePdfBlob(invoice: InvoiceDetail, issuerId: string): Promise<Blob> {
  const isDraft    = invoice.status === 'Draft'
  const isProforma = invoice.status === 'Proforma'
  const [profileResult, logoResult, qrResult] = await Promise.all([
    issuerApi.getProfile(issuerId),
    issuerApi.getLogo(issuerId).catch(() => ({ logoBase64: null })),
    ['Issued', 'Submitted', 'Accepted'].includes(invoice.status)
      ? invoicesApi.getQrBase64(invoice.id)
      : Promise.resolve(null),
  ])

  const doc = await buildPdfAsync({
    title:               isDraft    ? 'BORRADOR'
                       : isProforma ? 'PROFORMA'
                       :               INVOICE_TYPE_TITLE[invoice.invoiceType] ?? 'FACTURA',
    typeDesc:            isDraft    ? 'Borrador'
                       : isProforma ? 'Proforma'
                       :               INVOICE_TYPE_DESC[invoice.invoiceType]  ?? 'Factura',
    typeCode:            (isDraft || isProforma) ? '' : invoice.invoiceType,
    fullNumber:          invoice.invoiceNumber
                           ? `${invoice.seriesCode}-${invoice.invoiceNumber}`
                           : isDraft ? 'BORRADOR' : 'PROFORMA',
    disclaimerBanner:    isDraft    ? 'BORRADOR — Documento no emitido. No tiene validez fiscal.'
                       : isProforma ? 'PROFORMA — Documento informativo. No tiene validez fiscal oficial.'
                       :               undefined,
    issueDate:           invoice.issueDate,
    extraDate:           invoice.operationDate
                           ? { label: 'Operación', value: invoice.operationDate }
                           : undefined,
    rectificationReason: invoice.rectificationReason ?? undefined,
    customerName:        invoice.customerName,
    customerTaxId:       invoice.customerTaxId,
    customerAddress:     invoice.customerAddress || undefined,
    customerPostalCode:  invoice.customerPostalCode || undefined,
    customerCity:        invoice.customerCity || undefined,
    lines:               invoice.lines,
    totalTaxableBase:    invoice.totalTaxableBase,
    totalTaxAmount:      invoice.totalTaxAmount,
    totalAmount:         invoice.totalAmount,
    notes:               invoice.notes,
    issuerProfile:       profileResult,
    logoData:            logoResult.logoBase64,
    qrData:              qrResult,
    aeatCsv:             undefined,
  })

  return doc.output('blob') as Blob
}

export async function exportQuotePdf(quote: QuoteDetail, issuerId: string): Promise<void> {
  try {
    const [profileResult, logoResult] = await Promise.all([
      issuerApi.getProfile(issuerId),
      issuerApi.getLogo(issuerId).catch(() => ({ logoBase64: null })),
    ])

    const doc = await buildPdfAsync({
      title:                'PRESUPUESTO',
      typeDesc:             'Presupuesto',
      typeCode:             '',
      fullNumber:           `${quote.seriesCode}-${quote.quoteNumber}`,
      issueDate:            quote.issueDate,
      extraDate:            quote.expiryDate
                              ? { label: 'Válido hasta', value: quote.expiryDate }
                              : undefined,
      customerSectionLabel: 'PRESUPUESTADO A',
      customerName:         quote.customerName,
      customerTaxId:        quote.customerTaxId,
      customerAddress:      quote.customerAddress || undefined,
      customerPostalCode:   quote.customerPostalCode || undefined,
      customerCity:         quote.customerCity || undefined,
      lines:                quote.lines,
      totalTaxableBase:     quote.totalTaxableBase,
      totalTaxAmount:       quote.totalTaxAmount,
      totalAmount:          quote.totalAmount,
      notes:                quote.notes,
      issuerProfile:        profileResult,
      logoData:             logoResult.logoBase64,
    })

    doc.save(`presupuesto-${quote.seriesCode}-${quote.quoteNumber}.pdf`)
  } catch (err) {
    alert('No se pudo generar el PDF.')
  }
}

export async function buildQuotePdfBlob(quote: QuoteDetail, issuerId: string): Promise<Blob> {
  const [profileResult, logoResult] = await Promise.all([
    issuerApi.getProfile(issuerId),
    issuerApi.getLogo(issuerId).catch(() => ({ logoBase64: null })),
  ])

  const doc = await buildPdfAsync({
    title:                'PRESUPUESTO',
    typeDesc:             'Presupuesto',
    typeCode:             '',
    fullNumber:           `${quote.seriesCode}-${quote.quoteNumber}`,
    issueDate:            quote.issueDate,
    extraDate:            quote.expiryDate
                            ? { label: 'Válido hasta', value: quote.expiryDate }
                            : undefined,
    customerSectionLabel: 'PRESUPUESTADO A',
    customerName:         quote.customerName,
    customerTaxId:        quote.customerTaxId,
    customerAddress:      quote.customerAddress || undefined,
    customerPostalCode:   quote.customerPostalCode || undefined,
    customerCity:         quote.customerCity || undefined,
    lines:                quote.lines,
    totalTaxableBase:     quote.totalTaxableBase,
    totalTaxAmount:       quote.totalTaxAmount,
    totalAmount:          quote.totalAmount,
    notes:                quote.notes,
    issuerProfile:        profileResult,
    logoData:             logoResult.logoBase64,
  })

  return doc.output('blob') as Blob
}

// ── Guest invoice PDF (identical design to VeriFactu) ─────────────────────────

export interface GuestPdfData {
  issuerName:       string
  issuerTaxId:      string
  issuerTradeName?: string
  issuerAddress:    string
  issuerPostalCode: string
  issuerCity:       string
  issuerEmail?:     string
  issuerIban?:      string
  invoiceType:      'F1' | 'F2'
  seriesCode:       string
  invoiceNumber:    string
  issueDate:        string
  customerName:     string
  customerTaxId?:   string
  customerAddress?: string
  notes?:           string
  lines: Array<{
    description:  string
    quantity:     number
    unitPrice:    number
    taxRate:      number
    discountRate: number
    taxable:      number
    tax:          number
    total:        number
  }>
  logoBase64?: string | null
}

export async function buildGuestInvoicePdfBlob(data: GuestPdfData): Promise<Blob> {
  const totalTaxableBase = data.lines.reduce((s, l) => s + l.taxable, 0)
  const totalTaxAmount   = data.lines.reduce((s, l) => s + l.tax, 0)
  const totalAmount      = data.lines.reduce((s, l) => s + l.total, 0)

  const profile: IssuerProfile = {
    id:           '',
    taxId:        data.issuerTaxId,
    name:         data.issuerName,
    tradeName:    data.issuerTradeName || undefined,
    address:      data.issuerAddress,
    postalCode:   data.issuerPostalCode,
    city:         data.issuerCity,
    provinceCode: '',
    countryCode:  'ES',
    email:        data.issuerEmail ?? '',
    iban:         data.issuerIban || undefined,
  }

  const doc = await buildPdfAsync({
    title:             data.invoiceType === 'F2' ? 'FACTURA SIMPLIFICADA' : 'FACTURA',
    typeDesc:          data.invoiceType === 'F2' ? 'Factura simplificada' : 'Factura ordinaria',
    typeCode:          data.invoiceType,
    fullNumber:        `${data.seriesCode}-${data.invoiceNumber}`,
    disclaimerBanner:  'Documento no registrado en la AEAT. No tiene validez fiscal oficial.',
    issueDate:       data.issueDate,
    customerName:    data.customerName || '—',
    customerTaxId:   data.customerTaxId || '—',
    customerAddress: data.customerAddress || undefined,
    lines:           data.lines.map(l => ({
      description:         l.description,
      quantity:            l.quantity,
      unitPriceWithoutTax: l.unitPrice,
      discountRate:        l.discountRate,
      taxableBase:         l.taxable,
      taxRate:             l.taxRate,
      totalAmount:         l.total,
    })),
    totalTaxableBase,
    totalTaxAmount,
    totalAmount,
    notes:         data.notes || null,
    issuerProfile: profile,
    logoData:      data.logoBase64 || null,
  })

  return doc.output('blob') as Blob
}

// ── Guest quote PDF ───────────────────────────────────────────────────────────

export interface GuestQuotePdfData {
  issuerName:       string
  issuerTaxId:      string
  issuerTradeName?: string
  issuerAddress:    string
  issuerPostalCode: string
  issuerCity:       string
  issuerEmail?:     string
  issuerIban?:      string
  quoteReference:   string
  issueDate:        string
  validUntil?:      string
  customerName:     string
  customerTaxId?:   string
  customerAddress?: string
  notes?:           string
  lines: Array<{
    description:  string
    quantity:     number
    unitPrice:    number
    taxRate:      number
    discountRate: number
    taxable:      number
    tax:          number
    total:        number
  }>
  logoBase64?: string | null
}

export async function buildGuestQuotePdfBlob(data: GuestQuotePdfData): Promise<Blob> {
  const totalTaxableBase = data.lines.reduce((s, l) => s + l.taxable, 0)
  const totalTaxAmount   = data.lines.reduce((s, l) => s + l.tax, 0)
  const totalAmount      = data.lines.reduce((s, l) => s + l.total, 0)

  const profile: IssuerProfile = {
    id:           '',
    taxId:        data.issuerTaxId,
    name:         data.issuerName,
    tradeName:    data.issuerTradeName || undefined,
    address:      data.issuerAddress,
    postalCode:   data.issuerPostalCode,
    city:         data.issuerCity,
    provinceCode: '',
    countryCode:  'ES',
    email:        data.issuerEmail ?? '',
    iban:         data.issuerIban || undefined,
  }

  const doc = await buildPdfAsync({
    title:            'PRESUPUESTO',
    typeDesc:         'Presupuesto',
    typeCode:         '',
    fullNumber:       data.quoteReference,
    disclaimerBanner: 'Documento no fiscal. Este presupuesto no tiene validez como factura.',
    issueDate:        data.issueDate,
    extraDate:        data.validUntil
      ? { label: 'Válido hasta', value: data.validUntil }
      : undefined,
    customerName:    data.customerName || '—',
    customerTaxId:   data.customerTaxId || '—',
    customerAddress: data.customerAddress || undefined,
    lines:           data.lines.map(l => ({
      description:         l.description,
      quantity:            l.quantity,
      unitPriceWithoutTax: l.unitPrice,
      discountRate:        l.discountRate,
      taxableBase:         l.taxable,
      taxRate:             l.taxRate,
      totalAmount:         l.total,
    })),
    totalTaxableBase,
    totalTaxAmount,
    totalAmount,
    notes:         data.notes || null,
    issuerProfile: profile,
    logoData:      data.logoBase64 || null,
  })

  return doc.output('blob') as Blob
}
