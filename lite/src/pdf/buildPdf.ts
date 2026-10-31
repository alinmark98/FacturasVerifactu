/**
 * Generación de PDF A4 con jsPDF + jspdf-autotable (importados dinámicamente: no pesan en la carga inicial).
 * Todo el contenido sale de buildView() — el mismo modelo que pinta la vista previa.
 */
import type { Doc } from '../domain/types'
import { buildView, type DocView } from './model'

const hexToRgb = (hex: string): [number, number, number] => {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [29, 78, 216]
}

const EXTRA: Record<string, string> = { 'Ł': 'L', 'ł': 'l', 'Đ': 'D', 'đ': 'd', 'ı': 'i', 'Ħ': 'H', 'ħ': 'h' }

/** jsPDF usa fuentes estándar (WinAnsi): se normaliza lo que no cabe para no producir basura ilegible. */
export function pdfSafe(s: string): string {
  return s
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/ /g, ' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '')
    .replace(/[^\n\t\x20-\x7E¡-ÿ€–—•…]/g, (ch) => {
      const base = (EXTRA[ch] ?? ch).normalize('NFD').replace(/[̀-ͯ]/g, '')
      return /^[\x20-\x7E]+$/.test(base) ? base : '?'
    })
}

/** Caracteres del texto que no pueden representarse con exactitud en el PDF. */
export function unsupportedChars(s: string): string[] {
  const bad = new Set<string>()
  for (const ch of s) if (pdfSafe(ch) !== ch && ch !== ' ' && !'‘’“”'.includes(ch)) bad.add(ch)
  return [...bad]
}

const INK: [number, number, number] = [15, 23, 42]
const MUTE: [number, number, number] = [100, 116, 139]
const LINE: [number, number, number] = [226, 232, 240]
const ML = 16
const MR = 194
const PAGE_H = 297
const MB = 20

async function logoSize(src: string): Promise<{ w: number; h: number; fmt: 'PNG' | 'JPEG' } | null> {
  if (typeof Image === 'undefined') return null
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight, fmt: src.startsWith('data:image/png') ? 'PNG' : 'JPEG' })
    img.onerror = () => resolve(null)
    img.src = src
  })
}

export async function renderPdf(view: DocView): Promise<Blob> {
  const [{ jsPDF }, autoTableMod] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const autoTable = autoTableMod.default
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  const accent = hexToRgb(view.accent)
  const T = pdfSafe
  doc.setProperties({ title: T(`${view.title} ${view.number}`), subject: view.title, creator: 'Presupuestos y facturas (local)', author: T(view.issuer.name) })

  const text = (s: string, x: number, y: number, o?: { align?: 'left' | 'right' | 'center'; maxWidth?: number }) => doc.text(T(s), x, y, o)
  const colour = (c: [number, number, number]) => doc.setTextColor(c[0], c[1], c[2])
  const font = (style: 'normal' | 'bold', size: number) => { doc.setFont('helvetica', style); doc.setFontSize(size) }
  const wrap = (s: string, w: number): string[] => doc.splitTextToSize(T(s), w) as string[]

  // ── Cabecera ──────────────────────────────────────────────────────────────
  let y = 18
  let leftBottom = y
  let hasLogo = false
  if (view.logo) {
    const sz = await logoSize(view.logo)
    if (sz) {
      const r = Math.min(52 / sz.w, 20 / sz.h)
      try { doc.addImage(view.logo, sz.fmt, ML, y - 4, sz.w * r, sz.h * r); leftBottom = y - 4 + sz.h * r; hasLogo = true } catch { /* logo opcional */ }
    }
  }
  if (!hasLogo) { font('bold', 15); colour(INK); text(view.issuer.name || ' ', ML, y + 2, { maxWidth: 90 }); leftBottom = y + 4 }

  font('bold', 22); colour(accent)
  text(view.title, MR, y + 2, { align: 'right' })
  font('normal', 10); colour(INK)
  text(view.number, MR, y + 9, { align: 'right' })
  let ry = y + 15
  if (view.tag) { font('normal', 8); colour(MUTE); text(view.tag, MR, ry, { align: 'right' }); ry += 5 }
  y = Math.max(leftBottom, ry) + 4

  // Meta
  doc.setDrawColor(LINE[0], LINE[1], LINE[2]); doc.setLineWidth(0.3); doc.line(ML, y, MR, y); y += 6
  // Rejilla de 2 columnas, la misma que Emisor / Cliente, para que todo quede alineado en vertical
  const colX = [ML, ML + (MR - ML - 8) / 2 + 8]
  const metaRows = Math.ceil(view.meta.length / 2)
  view.meta.forEach(([k, v], i) => {
    const my = y + Math.floor(i / 2) * 11
    font('normal', 7.5); colour(MUTE); text(k.toUpperCase(), colX[i % 2], my)
    font('bold', 10); colour(INK); text(v, colX[i % 2], my + 5)
  })
  y += metaRows * 11 + 1
  doc.line(ML, y, MR, y); y += 7

  // Emisor / Cliente
  const half = (MR - ML) / 2 - 4
  const block = (label: string, name: string, lines: string[], x: number): number => {
    let by = y
    font('bold', 7.5); colour(MUTE); text(label.toUpperCase(), x, by); by += 5
    font('bold', 10.5); colour(INK)
    for (const l of wrap(name || '—', half)) { text(l, x, by); by += 5 }
    font('normal', 9); colour([51, 65, 85])
    for (const l of lines) for (const w of wrap(l, half)) { text(w, x, by); by += 4.4 }
    return by
  }
  const b1 = block('Emisor', view.issuer.name, view.issuer.lines, ML)
  const b2 = block(view.recipientLabel, view.recipient.name, view.recipient.lines, ML + half + 8)
  y = Math.max(b1, b2) + 6

  // ── Tabla ─────────────────────────────────────────────────────────────────
  autoTable(doc, {
    startY: y,
    head: [view.head.map(T)],
    body: view.rows.map((r) => r.map(T)),
    theme: 'plain',
    margin: { left: ML, right: 210 - MR, bottom: MB + 4 },
    styles: { font: 'helvetica', fontSize: 9, cellPadding: { top: 2.6, bottom: 2.6, left: 2, right: 2 }, textColor: INK, overflow: 'linebreak', valign: 'top' },
    headStyles: { fillColor: accent, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 'auto' },
      1: { cellWidth: 16, halign: 'right' }, 2: { cellWidth: 24, halign: 'right' }, 3: { cellWidth: 16, halign: 'right' },
      4: { cellWidth: 20, halign: 'right' }, 5: { cellWidth: 26, halign: 'right', fontStyle: 'bold' },
    },
    didParseCell: (d) => { if (d.section === 'head' && d.column.index > 0) d.cell.styles.halign = 'right' },
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
  })
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7

  const ensure = (h: number) => { if (y + h > PAGE_H - MB) { doc.addPage(); y = 20 } }

  // ── Bloques de texto ──────────────────────────────────────────────────────
  const textBlock = (title: string, body: string[]) => {
    const lines = body.flatMap((p) => wrap(p, MR - ML))
    ensure(8 + Math.min(lines.length, 3) * 4.4)
    font('bold', 8); colour(MUTE); text(title.toUpperCase(), ML, y); y += 5
    font('normal', 9); colour([51, 65, 85])
    for (const l of lines) { ensure(5); text(l, ML, y); y += 4.4 }
    y += 4
  }
  if (view.exemptionNote) textBlock('Exención / no sujeción', [view.exemptionNote])
  if (view.notes) textBlock(view.notesTitle, view.notes.split('\n'))

  // ── Zona final: pago (izq.) + totales (dcha.), anclada al pie de la última página ──
  const tw = 86
  const tx = MR - tw
  const rowH = 6
  const totH = view.totals.reduce((h, r) => h + (r.kind === 'total' ? 11 : rowH), 0)

  const cx = ML
  const cw = tx - ML - 8
  const pad = 4.5
  const tint = accent.map((c) => Math.round(255 - (255 - c) * 0.07)) as [number, number, number]
  type PayLine = { s: string; size: number; style: 'normal' | 'bold'; col: [number, number, number]; gap: number }
  const payLines: PayLine[] = []
  const pay = view.payment
  if (pay) {
    payLines.push({ s: 'FORMA DE PAGO', size: 7, style: 'bold', col: MUTE, gap: 5 })
    if (pay.method) payLines.push({ s: pay.method, size: 10.5, style: 'bold', col: INK, gap: 5.5 })
    if (pay.details) {
      font('bold', 10.5)
      for (const l of wrap(pay.details, cw - pad * 2 - 2)) payLines.push({ s: l, size: 10.5, style: 'bold', col: accent, gap: 5.2 })
    }
    if (pay.due) payLines.push({ s: `Vencimiento: ${pay.due}`, size: 8.5, style: 'normal', col: MUTE, gap: 5 })
  }
  const cardH = pay ? payLines.reduce((h, l) => h + l.gap, 0) + pad * 2 - 1 : 0
  const zoneH = Math.max(totH, cardH)

  ensure(zoneH + 4)
  y = Math.max(y, PAGE_H - MB - zoneH)

  if (pay) {
    doc.setFillColor(tint[0], tint[1], tint[2]); doc.roundedRect(cx, y, cw, cardH, 2, 2, 'F')
    doc.setFillColor(accent[0], accent[1], accent[2]); doc.roundedRect(cx, y, 1.4, cardH, 0.7, 0.7, 'F')
    let py = y + pad + 2
    for (const l of payLines) { font(l.style, l.size); colour(l.col); text(l.s, cx + pad + 2, py); py += l.gap }
  }

  let ty = y + 4
  for (const r of view.totals) {
    if (r.kind === 'total') {
      doc.setFillColor(accent[0], accent[1], accent[2]); doc.roundedRect(tx - 2, ty - 4.6, tw + 4, 9, 1.5, 1.5, 'F')
      font('bold', 11); doc.setTextColor(255, 255, 255)
      text(r.label, tx, ty + 1.4); text(r.value, MR, ty + 1.4, { align: 'right' })
      ty += 11
    } else {
      font('normal', 9); colour(r.kind === 'muted' ? MUTE : INK)
      text(r.label, tx, ty); text(r.value, MR, ty, { align: 'right' })
      ty += rowH
    }
  }

  // ── Pie en todas las páginas ──────────────────────────────────────────────
  const pages = doc.getNumberOfPages()
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p)
    doc.setDrawColor(LINE[0], LINE[1], LINE[2]); doc.line(ML, PAGE_H - 14, MR, PAGE_H - 14)
    font('normal', 7.5); colour(MUTE)
    text(`${view.title} ${view.number}  ·  ${view.footer}`, ML, PAGE_H - 9, { maxWidth: 150 })
    text(`Página ${p} de ${pages}`, MR, PAGE_H - 9, { align: 'right' })
  }
  return doc.output('blob')
}

export function renderDocPdf(doc: Doc, accent: string, logo?: string): Promise<Blob> {
  return renderPdf(buildView(doc, accent, logo))
}

export function pdfFileName(doc: Doc): string {
  const clean = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '')
  const parts = [doc.kind === 'quote' ? 'Presupuesto' : 'Factura', doc.number, doc.recipient.name, doc.issueDate]
    .map((p) => clean(p ?? ''))
    .filter(Boolean)
  return `${parts.join('_')}.pdf`
}
