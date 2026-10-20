/**
 * "Inteligencia" local: todo se deriva de los documentos que el usuario ya ha guardado.
 * Sin catálogo precargado, sin servicios externos, sin datos de ejemplo.
 */
import { partyFromClient, uid } from '../domain/docs'
import { normalizeTaxId } from '../domain/nif'
import type { AppData, Client, Concept, Doc, DocKind, Party } from '../domain/types'

export const norm = (s: string): string =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

/** 3 = empieza por la consulta, 2 = una palabra empieza por ella, 1 = la contiene, 0 = no coincide. */
function matchScore(haystack: string, q: string): number {
  if (!q) return 1
  if (haystack.startsWith(q)) return 3
  if (haystack.split(' ').some((w) => w.startsWith(q))) return 2
  return haystack.includes(q) ? 1 : 0
}

const recency = (iso: string): number => Math.max(0, 1 - (Date.now() - Date.parse(iso)) / (365 * 86400000))

export function suggestClients(clients: Client[], query: string, limit = 6): Client[] {
  const q = norm(query)
  return clients
    .map((c) => {
      const m = Math.max(matchScore(norm(c.name), q), q.length >= 3 ? matchScore(norm(c.taxId), q) : 0)
      return { c, score: m * 10 + Math.min(c.uses, 10) * 0.3 + recency(c.lastUsedAt) }
    })
    .filter((x) => x.score >= 10 || (!q && x.score > 0))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.c)
}

export function suggestConcepts(concepts: Concept[], query: string, limit = 6): Concept[] {
  const q = norm(query)
  return concepts
    .map((c) => ({ c, score: matchScore(c.key, q) * 10 + Math.min(c.uses, 10) * 0.5 + recency(c.lastUsedAt) * 2 }))
    .filter((x) => x.score >= 10)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.c)
}

/** Notas/condiciones más repetidas para el tipo de documento. */
export function commonNotes(docs: Doc[], kind: DocKind, limit = 3): string[] {
  const counts = new Map<string, number>()
  for (const d of docs) if (d.kind === kind && d.notes.trim()) counts.set(d.notes.trim(), (counts.get(d.notes.trim()) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([n]) => n)
}

export function lastDocForRecipient(docs: Doc[], recipient: Party, kind?: DocKind): Doc | undefined {
  const tax = normalizeTaxId(recipient.taxId)
  const name = norm(recipient.name)
  return docs
    .filter((d) => (!kind || d.kind === kind) && (tax ? normalizeTaxId(d.recipient.taxId) === tax : name !== '' && norm(d.recipient.name) === name))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
}

/** ¿El texto escrito en "nombre" coincide exactamente con un cliente guardado distinto del actual? */
export function findExistingClient(clients: Client[], p: Party): Client | undefined {
  const tax = normalizeTaxId(p.taxId)
  if (tax) return clients.find((c) => normalizeTaxId(c.taxId) === tax)
  const n = norm(p.name)
  return n ? clients.find((c) => !c.taxId && norm(c.name) === n && c.postalCode.trim() === p.postalCode.trim()) : undefined
}

/** Registra cliente y conceptos del documento guardado. Función pura: devuelve las colecciones nuevas. */
export function learnFromDoc(data: AppData, doc: Doc): Pick<AppData, 'clients' | 'concepts'> {
  const now = new Date().toISOString()
  let clients = data.clients
  const r = doc.recipient
  if (r.name.trim()) {
    const existing = findExistingClient(clients, r)
    const fields = { ...r, lastUsedAt: now, lastDocId: doc.id }
    clients = existing
      ? clients.map((c) => (c.id === existing.id ? { ...c, ...fields, uses: c.uses + 1 } : c))
      : [...clients, { ...fields, id: uid(), uses: 1 }]
  }
  const concepts = [...data.concepts]
  const seen = new Set<string>()
  for (const l of doc.lines) {
    const key = norm(l.description)
    if (!key || !l.unitPrice.trim() || seen.has(key)) continue
    seen.add(key)
    const rec: Concept = { key, description: l.description.trim(), unitPrice: l.unitPrice, quantity: l.quantity, discount: l.discount, vat: l.vat, lastUsedAt: now, uses: 1 }
    const i = concepts.findIndex((c) => c.key === key)
    if (i >= 0) concepts[i] = { ...rec, uses: concepts[i].uses + 1 }
    else concepts.push(rec)
  }
  return { clients, concepts }
}

export { partyFromClient }
