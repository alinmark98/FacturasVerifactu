/** Modelo de datos. Importes y porcentajes se guardan como texto (lo tecleado) para no perder precisión;
 *  todo el cálculo se hace en céntimos enteros (ver money.ts / calc.ts). */

export type DocKind = 'quote' | 'invoice'
/** draft: editable. generated: presupuesto con PDF creado. issued: factura marcada como emitida por el usuario (bloqueada). */
export type DocStatus = 'draft' | 'generated' | 'issued'
export type QuoteOutcome = 'pending' | 'accepted' | 'rejected'
/** Códigos de IVA: porcentaje, E = exenta, NS = no sujeta. */
export type VatCode = '21' | '10' | '4' | '0' | 'E' | 'NS'
export type PaymentMethod = '' | 'transfer' | 'cash' | 'card' | 'bizum' | 'other'

export interface Party {
  name: string
  taxId: string
  address: string
  postalCode: string
  city: string
  province: string
  country: string // ISO-3166 alpha-2
  email: string
  phone: string
}

export interface Line {
  id: string
  description: string
  quantity: string // hasta 3 decimales
  unitPrice: string // hasta 4 decimales, sin IVA
  discount: string // % hasta 2 decimales
  vat: VatCode
}

export interface Doc {
  id: string
  kind: DocKind
  status: DocStatus
  /** Número completo tal y como se imprime (p. ej. "F-2026-0007"). */
  number: string
  issueDate: string // YYYY-MM-DD
  validUntil: string // presupuestos
  dueDate: string // facturas
  operationDate: string // facturas, si difiere de la fecha de expedición
  simplified: boolean // factura simplificada (sin destinatario obligatorio)
  issuer: Party // copia del emisor en el momento de crear el documento
  recipient: Party
  lines: Line[]
  irpf: string // % de retención, "" o "0" si no hay
  exemptionNote: string // causa de exención / no sujeción
  paymentMethod: PaymentMethod
  paymentDetails: string
  notes: string
  quoteOutcome: QuoteOutcome // solo presupuestos; lo decide el usuario
  sourceQuoteId?: string // factura creada desde un presupuesto
  createdAt: string
  updatedAt: string
  downloadedAt?: string
  issuedAt?: string
}

export interface Client extends Party {
  id: string
  uses: number
  lastUsedAt: string
  lastDocId?: string
}

export interface Concept {
  key: string // descripción normalizada
  description: string
  unitPrice: string
  quantity: string
  discount: string
  vat: VatCode
  uses: number
  lastUsedAt: string
}

export interface NumberingConfig {
  prefix: string // p. ej. "F-"
  includeYear: boolean // si true, la serie se reinicia cada año
  padding: number
}

export interface Settings {
  issuer: Party
  logo?: string // data URL JPEG/PNG comprimido
  accent: string // color hex del PDF
  quoteNumbering: NumberingConfig
  invoiceNumbering: NumberingConfig
  /** Último correlativo usado por serie (clave = "<kind>:<prefijo><año>"). Nunca baja. */
  counters: Record<string, number>
  quoteValidityDays: number | null
  paymentDueDays: number | null
  defaultVat: VatCode
  defaultIrpf: string
  defaultPaymentMethod: PaymentMethod
  defaultPaymentDetails: string
  onboardingDone: boolean
  lastBackupAt?: string
}

export interface AppData {
  settings: Settings
  docs: Doc[]
  clients: Client[]
  concepts: Concept[]
}

export const EMPTY_PARTY: Party = {
  name: '', taxId: '', address: '', postalCode: '', city: '', province: '', country: 'ES', email: '', phone: '',
}

export const VAT_OPTIONS: { code: VatCode; label: string }[] = [
  { code: '21', label: '21 %' },
  { code: '10', label: '10 %' },
  { code: '4', label: '4 %' },
  { code: '0', label: '0 %' },
  { code: 'E', label: 'Exenta' },
  { code: 'NS', label: 'No sujeta' },
]

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  '': 'Sin especificar', transfer: 'Transferencia bancaria', cash: 'Efectivo', card: 'Tarjeta', bizum: 'Bizum', other: 'Otro',
}
