/**
 * Exportación / importación de copias de seguridad (JSON versionado).
 * La importación NUNCA confía en el archivo: cada campo se coacciona a su tipo esperado, se descartan
 * registros ilegibles y se informa de ello. Por defecto se FUSIONA sin destruir nada; "reemplazar" es opt-in.
 */
import { bumpCounter, findNumberClash } from '../domain/numbering'
import { EMPTY_PARTY, type AppData, type Client, type Concept, type Doc, type Line, type Party, type PaymentMethod, type Settings, type VatCode } from '../domain/types'
import { defaultSettings } from './defaults'

export const APP_ID = 'presupuestos-facturas-lite'
export const SCHEMA_VERSION = 1

export interface BackupFile { app: string; schemaVersion: number; exportedAt: string; data: AppData }

export function buildBackup(data: AppData): BackupFile {
  return { app: APP_ID, schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), data }
}

// ── Coerción segura ─────────────────────────────────────────────────────────
const str = (v: unknown, max = 5000): string => (typeof v === 'string' ? v.slice(0, max) : typeof v === 'number' ? String(v) : '')
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback)
const VATS: readonly VatCode[] = ['21', '10', '4', '0', 'E', 'NS']
const PAYS: readonly PaymentMethod[] = ['', 'transfer', 'cash', 'card', 'bizum', 'other']
const isoDate = (v: unknown): string => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '')
const isoTs = (v: unknown, fb: string): string => (typeof v === 'string' && !isNaN(Date.parse(v)) ? v : fb)

function party(v: unknown): Party {
  const o = isObj(v) ? v : {}
  return {
    name: str(o.name, 200), taxId: str(o.taxId, 40), address: str(o.address, 300), postalCode: str(o.postalCode, 12),
    city: str(o.city, 100), province: str(o.province, 100), country: str(o.country, 2).toUpperCase() || EMPTY_PARTY.country,
    email: str(o.email, 200), phone: str(o.phone, 40),
  }
}

function line(v: unknown): Line | null {
  if (!isObj(v)) return null
  return {
    id: str(v.id, 80) || crypto.randomUUID(), description: str(v.description, 1000), quantity: str(v.quantity, 30) || '1',
    unitPrice: str(v.unitPrice, 30), discount: str(v.discount, 10), vat: oneOf(v.vat, VATS, '21'),
  }
}

function doc(v: unknown): Doc | null {
  if (!isObj(v) || !str(v.id, 80)) return null
  const kind = v.kind === 'invoice' ? 'invoice' : v.kind === 'quote' ? 'quote' : null
  if (!kind) return null
  const now = new Date().toISOString()
  const lines = (Array.isArray(v.lines) ? v.lines : []).map(line).filter((l): l is Line => l !== null)
  const status = oneOf(v.status, ['draft', 'generated', 'issued'] as const, 'draft')
  return {
    id: str(v.id, 80), kind, status: kind === 'quote' && status === 'issued' ? 'generated' : status,
    number: str(v.number, 60), issueDate: isoDate(v.issueDate), validUntil: isoDate(v.validUntil), dueDate: isoDate(v.dueDate),
    operationDate: isoDate(v.operationDate), simplified: v.simplified === true, issuer: party(v.issuer), recipient: party(v.recipient),
    lines, irpf: str(v.irpf, 10), exemptionNote: str(v.exemptionNote, 500), paymentMethod: oneOf(v.paymentMethod, PAYS, ''),
    paymentDetails: str(v.paymentDetails, 500), notes: str(v.notes, 5000),
    quoteOutcome: oneOf(v.quoteOutcome, ['pending', 'accepted', 'rejected'] as const, 'pending'),
    sourceQuoteId: str(v.sourceQuoteId, 80) || undefined, createdAt: isoTs(v.createdAt, now), updatedAt: isoTs(v.updatedAt, now),
    downloadedAt: typeof v.downloadedAt === 'string' ? isoTs(v.downloadedAt, now) : undefined,
    issuedAt: typeof v.issuedAt === 'string' ? isoTs(v.issuedAt, now) : undefined,
  }
}

function client(v: unknown): Client | null {
  if (!isObj(v) || !str(v.id, 80)) return null
  const p = party(v)
  if (!p.name) return null
  return { ...p, id: str(v.id, 80), uses: Math.max(0, Number(v.uses) || 0), lastUsedAt: isoTs(v.lastUsedAt, new Date().toISOString()), lastDocId: str(v.lastDocId, 80) || undefined }
}

function concept(v: unknown): Concept | null {
  if (!isObj(v) || !str(v.key, 1000) || !str(v.description, 1000)) return null
  return {
    key: str(v.key, 1000), description: str(v.description, 1000), unitPrice: str(v.unitPrice, 30), quantity: str(v.quantity, 30) || '1',
    discount: str(v.discount, 10), vat: oneOf(v.vat, VATS, '21'), uses: Math.max(0, Number(v.uses) || 0), lastUsedAt: isoTs(v.lastUsedAt, new Date().toISOString()),
  }
}

const numbering = (v: unknown, fb: Settings['invoiceNumbering']) => {
  const o = isObj(v) ? v : {}
  const pad = Number(o.padding)
  return { prefix: str(o.prefix, 12), includeYear: o.includeYear === undefined ? fb.includeYear : o.includeYear === true, padding: pad >= 1 && pad <= 8 ? Math.floor(pad) : fb.padding }
}

function settings(v: unknown): Settings {
  const d = defaultSettings()
  const o = isObj(v) ? v : {}
  const counters: Record<string, number> = {}
  if (isObj(o.counters)) for (const [k, n] of Object.entries(o.counters)) if (Number.isFinite(Number(n)) && Number(n) >= 0) counters[k.slice(0, 80)] = Math.floor(Number(n))
  const days = (x: unknown) => (Number.isFinite(Number(x)) && Number(x) > 0 && Number(x) < 1000 ? Math.floor(Number(x)) : null)
  return {
    issuer: party(o.issuer), logo: typeof o.logo === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(o.logo) && o.logo.length < 400000 ? o.logo : undefined,
    accent: typeof o.accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(o.accent) ? o.accent : d.accent,
    quoteNumbering: numbering(o.quoteNumbering, d.quoteNumbering), invoiceNumbering: numbering(o.invoiceNumbering, d.invoiceNumbering),
    counters, quoteValidityDays: days(o.quoteValidityDays), paymentDueDays: days(o.paymentDueDays),
    defaultVat: oneOf(o.defaultVat, VATS, '21'), defaultIrpf: str(o.defaultIrpf, 10), defaultPaymentMethod: oneOf(o.defaultPaymentMethod, PAYS, ''),
    defaultPaymentDetails: str(o.defaultPaymentDetails, 500), onboardingDone: o.onboardingDone === true, lastBackupAt: typeof o.lastBackupAt === 'string' ? isoTs(o.lastBackupAt, '') || undefined : undefined,
  }
}

// ── Migraciones: version N → N+1. Añadir aquí al subir SCHEMA_VERSION. ───────
const MIGRATIONS: Record<number, (data: Record<string, unknown>) => Record<string, unknown>> = {}

export class ImportError extends Error {}

export interface ParsedBackup { data: AppData; discarded: number; fromVersion: number; exportedAt: string }

export function parseBackup(text: string): ParsedBackup {
  let raw: unknown
  try { raw = JSON.parse(text) } catch { throw new ImportError('El archivo no es un JSON válido. ¿Es una copia exportada desde esta aplicación?') }
  if (!isObj(raw) || raw.app !== APP_ID) throw new ImportError('Este archivo no es una copia de seguridad de esta aplicación.')
  const version = Number(raw.schemaVersion)
  if (!Number.isInteger(version) || version < 1) throw new ImportError('El archivo no indica una versión de copia válida.')
  if (version > SCHEMA_VERSION) throw new ImportError(`La copia es de una versión más reciente (v${version}) que esta aplicación (v${SCHEMA_VERSION}). Actualiza la aplicación e inténtalo de nuevo.`)
  if (!isObj(raw.data)) throw new ImportError('La copia no contiene datos.')
  let data = raw.data
  for (let v = version; v < SCHEMA_VERSION; v++) data = (MIGRATIONS[v] ?? ((x) => x))(data)

  const docsIn = Array.isArray(data.docs) ? data.docs : []
  const clientsIn = Array.isArray(data.clients) ? data.clients : []
  const conceptsIn = Array.isArray(data.concepts) ? data.concepts : []
  const docs = docsIn.map(doc).filter((d): d is Doc => d !== null)
  const clients = clientsIn.map(client).filter((c): c is Client => c !== null)
  const concepts = conceptsIn.map(concept).filter((c): c is Concept => c !== null)
  const discarded = docsIn.length - docs.length + clientsIn.length - clients.length + conceptsIn.length - concepts.length
  return { data: { settings: settings(data.settings), docs, clients, concepts }, discarded, fromVersion: version, exportedAt: isoTs(raw.exportedAt, '') }
}

export interface MergeResult { data: AppData; addedDocs: number; updatedDocs: number; skippedDocs: number; conflicts: string[]; addedClients: number; addedConcepts: number }

/** Fusión no destructiva: lo existente se conserva; del archivo se añade lo que falta o es más reciente. */
export function mergeData(current: AppData, incoming: AppData): MergeResult {
  const docs = [...current.docs]
  let addedDocs = 0, updatedDocs = 0, skippedDocs = 0
  const conflicts: string[] = []
  for (const inc of incoming.docs) {
    const idx = docs.findIndex((d) => d.id === inc.id)
    if (idx >= 0) {
      if (docs[idx].status === 'issued' && inc.updatedAt <= docs[idx].updatedAt) { skippedDocs++; continue }
      if (inc.updatedAt > docs[idx].updatedAt && docs[idx].status !== 'issued') { docs[idx] = inc; updatedDocs++ } else skippedDocs++
      continue
    }
    if (inc.status !== 'draft' && findNumberClash(docs, inc)) {
      conflicts.push(`${inc.number} (${inc.kind === 'invoice' ? 'factura' : 'presupuesto'}) ya existe con otro contenido: no se importa.`)
      skippedDocs++
      continue
    }
    docs.push(inc); addedDocs++
  }
  const clientKey = (c: Client) => (c.taxId ? 't:' + c.taxId.toUpperCase().replace(/\W/g, '') : 'n:' + c.name.toLowerCase().trim() + '|' + c.postalCode)
  const clients = [...current.clients]
  const keys = new Set(clients.map(clientKey))
  let addedClients = 0
  for (const c of incoming.clients) if (!keys.has(clientKey(c)) && !clients.some((x) => x.id === c.id)) { clients.push(c); keys.add(clientKey(c)); addedClients++ }
  const concepts = [...current.concepts]
  let addedConcepts = 0
  for (const c of incoming.concepts) {
    const i = concepts.findIndex((x) => x.key === c.key)
    if (i < 0) { concepts.push(c); addedConcepts++ } else if (c.lastUsedAt > concepts[i].lastUsedAt) concepts[i] = { ...c, uses: Math.max(c.uses, concepts[i].uses) }
  }
  // Contadores: se conserva el mayor de cada serie para no reutilizar números.
  let st: Settings = current.settings
  const counters = { ...st.counters }
  for (const [k, n] of Object.entries(incoming.settings.counters)) counters[k] = Math.max(counters[k] ?? 0, n)
  st = { ...st, counters }
  for (const d of docs) if (d.status !== 'draft') st = bumpCounter(st, d.kind, d.number, d.issueDate)
  if (!st.issuer.name && incoming.settings.issuer.name) st = { ...st, issuer: incoming.settings.issuer, logo: st.logo ?? incoming.settings.logo, onboardingDone: true }
  return { data: { settings: st, docs, clients, concepts }, addedDocs, updatedDocs, skippedDocs, conflicts, addedClients, addedConcepts }
}

export function backupFileName(): string {
  return `copia-facturas-${new Date().toISOString().slice(0, 10)}.json`
}
