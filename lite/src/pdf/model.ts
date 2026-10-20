/**
 * Modelo de presentación único: la vista previa HTML y el PDF se construyen desde AQUÍ,
 * de modo que textos, cifras y orden coinciden por construcción.
 */
import { computeTotals } from '../domain/calc'
import { formatAmount, formatMoney, formatPlainNumber, formatPrice } from '../domain/money'
import { PAYMENT_LABELS, type Doc, type Party, type VatCode } from '../domain/types'

export const COUNTRIES: Record<string, string> = {
  ES: 'España', PT: 'Portugal', FR: 'Francia', DE: 'Alemania', IT: 'Italia', GB: 'Reino Unido', AD: 'Andorra', NL: 'Países Bajos', BE: 'Bélgica',
  IE: 'Irlanda', US: 'Estados Unidos', MA: 'Marruecos', MX: 'México', AR: 'Argentina', CO: 'Colombia', CL: 'Chile', PE: 'Perú',
}
export const countryName = (c: string): string => COUNTRIES[c] ?? c

export interface TotalRow { label: string; value: string; kind?: 'normal' | 'muted' | 'total' }

export interface PaymentView { method: string; details: string; due: string }

/** IBAN en grupos de 4 para leerlo y copiarlo bien; cualquier otro texto se deja tal cual. */
export function formatPaymentDetails(raw: string): string {
  const compact = raw.replace(/\s+/g, '').toUpperCase()
  return /^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(compact) ? compact.replace(/(.{4})/g, '$1 ').trim() : raw.trim()
}

export interface DocView {
  isQuote: boolean
  title: string
  tag: string
  number: string
  accent: string
  logo?: string
  meta: [string, string][]
  issuer: { name: string; lines: string[] }
  recipientLabel: string
  recipient: { name: string; lines: string[] }
  head: string[]
  rows: string[][]
  totals: TotalRow[]
  exemptionNote: string
  payment: PaymentView | null
  notesTitle: string
  notes: string
  footer: string
}

export const fmtDate = (iso: string): string => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '')

export function partyLines(p: Party, withContact = true): string[] {
  const out: string[] = []
  if (p.taxId.trim()) out.push(`NIF/ID: ${p.taxId.trim()}`)
  if (p.address.trim()) out.push(p.address.trim())
  const place = [p.postalCode.trim(), p.city.trim()].filter(Boolean).join(' ')
  const prov = p.province.trim() && p.province.trim().toLowerCase() !== p.city.trim().toLowerCase() ? `(${p.province.trim()})` : ''
  const line2 = [place, prov].filter(Boolean).join(' ')
  if (line2) out.push(line2)
  if (p.country && p.country !== 'ES') out.push(countryName(p.country))
  if (withContact) {
    if (p.email.trim()) out.push(p.email.trim())
    if (p.phone.trim()) out.push(p.phone.trim())
  }
  return out
}

const vatLabel = (v: VatCode): string => (v === 'E' ? 'Exenta' : v === 'NS' ? 'No sujeta' : `${v} %`)

export function buildView(doc: Doc, accent: string, logo?: string): DocView {
  const isQuote = doc.kind === 'quote'
  const t = computeTotals(doc)
  const used = doc.lines.map((l, i) => ({ l, r: t.lines[i] })).filter(({ l }) => l.description.trim() || l.unitPrice.trim())

  const meta: [string, string][] = [['Número', doc.number], ['Fecha', fmtDate(doc.issueDate)]]
  if (isQuote && doc.validUntil) meta.push(['Válido hasta', fmtDate(doc.validUntil)])
  if (!isQuote && doc.operationDate) meta.push(['Fecha de operación', fmtDate(doc.operationDate)])
  if (!isQuote && doc.dueDate) meta.push(['Vencimiento', fmtDate(doc.dueDate)])

  const totals: TotalRow[] = []
  if (t.discountTotal !== 0) {
    totals.push({ label: 'Importe bruto', value: formatMoney(t.grossTotal), kind: 'muted' })
    totals.push({ label: 'Descuentos', value: formatMoney(-t.discountTotal), kind: 'muted' })
  }
  totals.push({ label: 'Base imponible', value: formatMoney(t.baseTotal) })
  for (const g of t.groups) {
    if (g.vat === 'E') totals.push({ label: `Exenta de IVA (base ${formatMoney(g.baseCents)})`, value: formatMoney(0), kind: 'muted' })
    else if (g.vat === 'NS') totals.push({ label: `No sujeta a IVA (base ${formatMoney(g.baseCents)})`, value: formatMoney(0), kind: 'muted' })
    else totals.push({ label: `IVA ${g.rate} % s/ ${formatMoney(g.baseCents)}`, value: formatMoney(g.taxCents) })
  }
  if (t.irpfCents !== 0) totals.push({ label: `Retención IRPF ${formatPlainNumber(t.irpfRate, 2)} %`, value: formatMoney(-t.irpfCents) })
  totals.push({ label: isQuote ? 'TOTAL PRESUPUESTADO' : 'TOTAL', value: formatMoney(t.total), kind: 'total' })

  const details = formatPaymentDetails(doc.paymentDetails)
  const due = !isQuote ? fmtDate(doc.dueDate) : ''
  const payment: PaymentView | null = (doc.paymentMethod || details) ? { method: doc.paymentMethod ? PAYMENT_LABELS[doc.paymentMethod] : '', details, due } : null

  const title = isQuote ? 'PRESUPUESTO' : doc.simplified ? 'FACTURA SIMPLIFICADA' : 'FACTURA'
  const recipientEmpty = !doc.recipient.name.trim() && doc.simplified
  return {
    isQuote,
    title,
    tag: isQuote ? 'Documento no fiscal · no es una factura' : '',
    number: doc.number,
    accent,
    logo,
    meta,
    issuer: { name: doc.issuer.name.trim(), lines: partyLines(doc.issuer) },
    recipientLabel: isQuote ? 'Presupuesto para' : 'Cliente',
    recipient: { name: recipientEmpty ? 'Cliente (factura simplificada)' : doc.recipient.name.trim(), lines: partyLines(doc.recipient) },
    head: ['Descripción', 'Cant.', 'Precio', 'Dto.', 'IVA', 'Importe'],
    rows: used.map(({ l, r }) => [
      l.description.trim(),
      formatPlainNumber(l.quantity, 3),
      formatPrice(l.unitPrice || '0'),
      l.discount.trim() && l.discount.trim() !== '0' ? `${formatPlainNumber(l.discount, 2)} %` : '',
      vatLabel(l.vat),
      formatAmount(r.netCents),
    ]),
    totals,
    exemptionNote: t.hasExempt ? doc.exemptionNote.trim() : '',
    payment,
    notesTitle: isQuote ? 'Condiciones y notas' : 'Notas',
    notes: doc.notes.trim(),
    footer: isQuote ? 'Presupuesto sin valor de factura. Los importes están expresados en euros.' : 'Importes expresados en euros.',
  }
}
