import { nextNumber } from './numbering'
import { EMPTY_PARTY, type Client, type Doc, type DocKind, type Line, type Party, type Settings } from './types'

export const uid = (): string =>
  (globalThis.crypto?.randomUUID?.() ?? `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`)

export const todayIso = (): string => {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + days))
  return dt.toISOString().slice(0, 10)
}

export const newLine = (s: Settings): Line => ({
  id: uid(), description: '', quantity: '1', unitPrice: '', discount: '', vat: s.defaultVat,
})

export function newDocument(kind: DocKind, s: Settings, docs: Doc[]): Doc {
  const issueDate = todayIso()
  const now = new Date().toISOString()
  return {
    id: uid(),
    kind,
    status: 'draft',
    number: nextNumber(s, docs, kind, issueDate),
    issueDate,
    validUntil: kind === 'quote' && s.quoteValidityDays ? addDays(issueDate, s.quoteValidityDays) : '',
    dueDate: kind === 'invoice' && s.paymentDueDays ? addDays(issueDate, s.paymentDueDays) : '',
    operationDate: '',
    simplified: false,
    issuer: { ...s.issuer },
    recipient: { ...EMPTY_PARTY },
    lines: [newLine(s)],
    irpf: s.defaultIrpf,
    exemptionNote: '',
    paymentMethod: s.defaultPaymentMethod,
    paymentDetails: s.defaultPaymentDetails,
    notes: '',
    quoteOutcome: 'pending',
    createdAt: now,
    updatedAt: now,
  }
}

const cloneLines = (lines: Line[]): Line[] => lines.map((l) => ({ ...l, id: uid() }))

/** Copia como nuevo borrador del mismo tipo, con número y fechas nuevos. */
export function duplicateDocument(src: Doc, s: Settings, docs: Doc[]): Doc {
  const base = newDocument(src.kind, s, docs)
  return {
    ...base,
    issuer: { ...s.issuer },
    recipient: { ...src.recipient },
    lines: cloneLines(src.lines),
    irpf: src.irpf,
    exemptionNote: src.exemptionNote,
    simplified: src.simplified,
    paymentMethod: src.paymentMethod,
    paymentDetails: src.paymentDetails,
    notes: src.notes,
  }
}

/** Factura nueva (borrador) a partir de un presupuesto. No modifica el presupuesto. */
export function quoteToInvoice(quote: Doc, s: Settings, docs: Doc[]): Doc {
  const base = newDocument('invoice', s, docs)
  return {
    ...base,
    issuer: { ...s.issuer },
    recipient: { ...quote.recipient },
    lines: cloneLines(quote.lines),
    irpf: quote.irpf,
    exemptionNote: quote.exemptionNote,
    paymentMethod: quote.paymentMethod || base.paymentMethod,
    paymentDetails: quote.paymentDetails || base.paymentDetails,
    notes: '', // las condiciones del presupuesto no se arrastran a la factura
    sourceQuoteId: quote.id,
  }
}

export const partyFromClient = (c: Client): Party => ({
  name: c.name, taxId: c.taxId, address: c.address, postalCode: c.postalCode,
  city: c.city, province: c.province, country: c.country, email: c.email, phone: c.phone,
})

export const isPartyEmpty = (p: Party): boolean => !p.name && !p.taxId && !p.address && !p.email
