/**
 * Numeración local. Es correlativa SOLO en este navegador: no hay servidor que impida que otro
 * dispositivo reutilice números. El contador (settings.counters) nunca retrocede, así que borrar
 * un documento no libera su número.
 */
import type { Doc, DocKind, NumberingConfig, Settings } from './types'

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function seriesKey(kind: DocKind, cfg: NumberingConfig, year: number): string {
  return `${kind}:${cfg.prefix}${cfg.includeYear ? year : ''}`
}

export function formatNumber(cfg: NumberingConfig, year: number, seq: number): string {
  return `${cfg.prefix}${cfg.includeYear ? year + '-' : ''}${String(seq).padStart(cfg.padding, '0')}`
}

/** Extrae el correlativo de un número si encaja con la serie indicada; null si no encaja. */
export function parseSeq(number: string, cfg: NumberingConfig, year: number): number | null {
  const re = new RegExp(`^${escapeRe(cfg.prefix)}${cfg.includeYear ? year + '-' : ''}(\\d+)$`)
  const m = re.exec(number.trim())
  return m ? Number(m[1]) : null
}

export const cfgFor = (s: Settings, kind: DocKind): NumberingConfig =>
  kind === 'invoice' ? s.invoiceNumbering : s.quoteNumbering

const yearOf = (iso: string): number => Number(iso.slice(0, 4)) || new Date().getFullYear()

/** Siguiente número libre: máximo entre el contador y lo ya existente en la serie, +1. */
export function nextNumber(s: Settings, docs: Doc[], kind: DocKind, issueDate: string): string {
  const cfg = cfgFor(s, kind)
  const year = yearOf(issueDate)
  let max = s.counters[seriesKey(kind, cfg, year)] ?? 0
  for (const d of docs) {
    if (d.kind !== kind) continue
    const seq = parseSeq(d.number, cfg, year)
    if (seq !== null && seq > max) max = seq
  }
  return formatNumber(cfg, year, max + 1)
}

/** Devuelve el contador actualizado tras emitir/generar un documento con este número. */
export function bumpCounter(s: Settings, kind: DocKind, number: string, issueDate: string): Settings {
  const cfg = cfgFor(s, kind)
  const year = yearOf(issueDate)
  const seq = parseSeq(number, cfg, year)
  if (seq === null) return s
  const key = seriesKey(kind, cfg, year)
  if ((s.counters[key] ?? 0) >= seq) return s
  return { ...s, counters: { ...s.counters, [key]: seq } }
}

const norm = (n: string) => n.trim().toLowerCase()

/** Otro documento del mismo tipo (y no borrador) que ya usa ese número. */
export function findNumberClash(docs: Doc[], doc: Pick<Doc, 'id' | 'kind' | 'number'>): Doc | undefined {
  return docs.find((d) => d.id !== doc.id && d.kind === doc.kind && d.status !== 'draft' && norm(d.number) === norm(doc.number))
}
