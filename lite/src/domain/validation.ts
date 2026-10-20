/**
 * Validación en dos niveles:
 *  - errors: impiden EMITIR/GENERAR (faltan datos que el Reglamento de facturación exige, o el dato es imposible).
 *  - warnings: sugerencias heurísticas; nunca bloquean.
 * `field` identifica el campo para mostrar el mensaje junto a él.
 */
import { computeTotals } from './calc'
import { isValidEmail, isValidSpanishTaxId } from './nif'
import { findNumberClash } from './numbering'
import { parseScaled } from './money'
import type { Doc, Party } from './types'

export interface Issue { field: string; message: string }
export interface Validation { errors: Issue[]; warnings: Issue[] }

const SIMPLIFIED_LIMIT_CENTS = 40000 // 400 € IVA incluido (art. 4 RD 1619/2012)

function partyIssues(p: Party, prefix: string, label: string, requireFull: boolean, errors: Issue[], warnings: Issue[], requireName = true) {
  if (requireName && !p.name.trim()) errors.push({ field: `${prefix}.name`, message: `Indica el nombre o razón social ${label}.` })
  if (requireFull) {
    if (!p.taxId.trim()) errors.push({ field: `${prefix}.taxId`, message: `Falta el NIF/identificador fiscal ${label}.` })
    if (!p.address.trim()) errors.push({ field: `${prefix}.address`, message: `Falta el domicilio ${label}.` })
  }
  if (p.taxId.trim() && p.country === 'ES' && !isValidSpanishTaxId(p.taxId))
    warnings.push({ field: `${prefix}.taxId`, message: 'El NIF/CIF no supera la comprobación del dígito de control. Revísalo (si es correcto, puedes continuar).' })
  if (p.email.trim() && !isValidEmail(p.email)) warnings.push({ field: `${prefix}.email`, message: 'El correo no parece válido.' })
  if (p.country === 'ES' && p.postalCode.trim() && !/^(0[1-9]|[1-4]\d|5[0-2])\d{3}$/.test(p.postalCode.trim()))
    warnings.push({ field: `${prefix}.postalCode`, message: 'Código postal español no válido (01000–52999).' })
}

export function validateDocument(doc: Doc, all: Doc[]): Validation {
  const errors: Issue[] = []
  const warnings: Issue[] = []
  const isInvoice = doc.kind === 'invoice'
  const totals = computeTotals(doc)

  // Emisor
  partyIssues(doc.issuer, 'issuer', 'del emisor', isInvoice, errors, warnings)
  if (!isInvoice && !doc.issuer.taxId.trim()) warnings.push({ field: 'issuer.taxId', message: 'Falta tu NIF; conviene que aparezca en el presupuesto.' })

  // Destinatario
  const needRecipientFull = isInvoice && !doc.simplified
  partyIssues(doc.recipient, 'recipient', 'del cliente', needRecipientFull, errors, warnings, !(isInvoice && doc.simplified))

  // Cabecera
  if (!doc.number.trim()) errors.push({ field: 'number', message: 'Falta el número del documento.' })
  if (!doc.issueDate) errors.push({ field: 'issueDate', message: 'Falta la fecha de emisión.' })
  const clash = doc.number.trim() ? findNumberClash(all, doc) : undefined
  if (clash)
    (isInvoice ? errors : warnings).push({ field: 'number', message: `Ya existe ${isInvoice ? 'una factura' : 'un presupuesto'} con el número ${doc.number}. Cambia el número.` })
  if (doc.kind === 'quote' && doc.validUntil && doc.issueDate && doc.validUntil < doc.issueDate)
    errors.push({ field: 'validUntil', message: 'La fecha de validez es anterior a la fecha de emisión.' })
  if (isInvoice && doc.dueDate && doc.issueDate && doc.dueDate < doc.issueDate)
    warnings.push({ field: 'dueDate', message: 'El vencimiento es anterior a la fecha de emisión.' })
  if (doc.issueDate) {
    const days = (Date.parse(doc.issueDate) - Date.now()) / 86400000
    if (days > 60) warnings.push({ field: 'issueDate', message: 'La fecha de emisión está muy en el futuro.' })
    if (days < -400) warnings.push({ field: 'issueDate', message: 'La fecha de emisión tiene más de un año.' })
  }

  // Líneas
  const filled = doc.lines.filter((l) => l.description.trim() || l.unitPrice.trim())
  if (filled.length === 0) errors.push({ field: 'lines', message: 'Añade al menos un concepto con descripción e importe.' })
  doc.lines.forEach((l, i) => {
    const touched = l.description.trim() || l.unitPrice.trim()
    if (!touched) return
    if (!l.description.trim()) errors.push({ field: `line.${i}.description`, message: 'Falta la descripción.' })
    if (parseScaled(l.quantity, 3) === null) errors.push({ field: `line.${i}.quantity`, message: 'Cantidad no válida.' })
    else if (parseScaled(l.quantity, 3) === 0n) warnings.push({ field: `line.${i}.quantity`, message: 'La cantidad es 0: el concepto no suma importe.' })
    if (parseScaled(l.unitPrice, 4) === null) errors.push({ field: `line.${i}.unitPrice`, message: 'Indica un precio válido (puede ser 0).' })
    if (l.discount.trim()) {
      const d = parseScaled(l.discount, 2)
      if (d === null || d < 0n || d > 10000n) errors.push({ field: `line.${i}.discount`, message: 'El descuento debe estar entre 0 y 100 %.' })
    }
  })
  if (doc.irpf.trim()) {
    const r = parseScaled(doc.irpf, 2)
    if (r === null || r < 0n || r > 10000n) errors.push({ field: 'irpf', message: 'La retención debe estar entre 0 y 100 %.' })
  }
  if (totals.hasExempt && !doc.exemptionNote.trim())
    (isInvoice ? errors : warnings).push({ field: 'exemptionNote', message: 'Hay conceptos exentos o no sujetos: indica la causa (artículo/motivo) para que conste en el documento.' })
  if (totals.total < 0) warnings.push({ field: 'lines', message: 'El total es negativo. Si es un abono o rectificación, comprueba que es lo que quieres.' })
  if (totals.total === 0 && filled.length > 0) warnings.push({ field: 'lines', message: 'El total del documento es 0 €.' })
  if (isInvoice && doc.simplified) {
    if (totals.baseTotal + totals.vatTotal > SIMPLIFIED_LIMIT_CENTS)
      warnings.push({ field: 'simplified', message: 'Una factura simplificada solo es posible, con carácter general, hasta 400 € (IVA incluido). Revisa si debes emitir factura completa.' })
  }

  // Duplicado probable
  const dup = all.find((d) => d.id !== doc.id && d.kind === doc.kind && d.recipient.name.trim() !== '' &&
    d.recipient.name.trim().toLowerCase() === doc.recipient.name.trim().toLowerCase() &&
    d.issueDate === doc.issueDate && computeTotals(d).total === totals.total && totals.total !== 0)
  if (dup) warnings.push({ field: 'duplicate', message: `Parece duplicado de ${dup.number}: mismo cliente, fecha e importe.` })

  return { errors, warnings }
}

export const issueFor = (v: Validation, field: string): Issue | undefined =>
  v.errors.find((i) => i.field === field) ?? v.warnings.find((i) => i.field === field)
