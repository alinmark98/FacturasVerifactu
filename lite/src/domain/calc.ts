/**
 * Cálculo de totales. Reglas (documentadas también en LIMITACIONES.md):
 *  1. Importe bruto de línea = cantidad × precio unitario (exacto, sin redondear).
 *  2. Descuento de línea (%) se aplica sobre el bruto; la base de la línea se redondea UNA vez a céntimos (half-up).
 *  3. El descuento mostrado = bruto redondeado − base (así bruto − descuento = base siempre cuadra al céntimo).
 *  4. La cuota de IVA se calcula por tipo sobre la SUMA de bases de ese tipo (no línea a línea) y se redondea una vez.
 *  5. La retención de IRPF se calcula sobre la base imponible total y se redondea una vez.
 *  6. Total = base + cuotas de IVA − retención.
 */
import { parseScaled, roundDiv, toCents } from './money'
import type { Doc, Line, VatCode } from './types'

export interface LineResult {
  grossCents: number
  discountCents: number
  netCents: number
  valid: boolean
}

export interface VatGroup {
  vat: VatCode
  rate: number // % (0 para E / NS)
  baseCents: number
  taxCents: number
}

export interface Totals {
  lines: LineResult[]
  groups: VatGroup[]
  grossTotal: number
  discountTotal: number
  baseTotal: number
  vatTotal: number
  irpfRate: string
  irpfCents: number
  total: number
  hasExempt: boolean
}

export const vatRate = (v: VatCode): number => (v === 'E' || v === 'NS' ? 0 : Number(v))

export function computeLine(l: Line): LineResult {
  const q = parseScaled(l.quantity, 3)
  const p = parseScaled(l.unitPrice, 4)
  const dRaw = l.discount.trim() === '' ? 0n : parseScaled(l.discount, 2)
  if (q === null || p === null || dRaw === null) return { grossCents: 0, discountCents: 0, netCents: 0, valid: false }
  const d = dRaw < 0n ? 0n : dRaw > 10000n ? 10000n : dRaw
  const gross = q * p // escala 1e7
  const net = gross * (10000n - d) // escala 1e11
  const grossCents = toCents(roundDiv(gross, 10n ** 5n))
  const netCents = toCents(roundDiv(net, 10n ** 9n))
  return { grossCents, discountCents: grossCents - netCents, netCents, valid: true }
}

export function computeTotals(doc: Pick<Doc, 'lines' | 'irpf'>): Totals {
  const lines = doc.lines.map(computeLine)
  const byVat = new Map<VatCode, bigint>()
  let hasExempt = false
  doc.lines.forEach((l, i) => {
    byVat.set(l.vat, (byVat.get(l.vat) ?? 0n) + BigInt(lines[i].netCents))
    if (l.vat === 'E' || l.vat === 'NS') hasExempt = true
  })
  const order: VatCode[] = ['21', '10', '4', '0', 'E', 'NS']
  const groups: VatGroup[] = order
    .filter((v) => byVat.has(v))
    .map((v) => {
      const base = byVat.get(v)!
      const rate = vatRate(v)
      return { vat: v, rate, baseCents: toCents(base), taxCents: toCents(roundDiv(base * BigInt(rate), 100n)) }
    })
  const baseTotal = groups.reduce((a, g) => a + g.baseCents, 0)
  const vatTotal = groups.reduce((a, g) => a + g.taxCents, 0)
  const irpfScaled = doc.irpf.trim() === '' ? 0n : parseScaled(doc.irpf, 2) ?? 0n
  const irpfCents = irpfScaled > 0n ? toCents(roundDiv(BigInt(baseTotal) * irpfScaled, 10000n)) : 0
  return {
    lines,
    groups,
    grossTotal: lines.reduce((a, l) => a + l.grossCents, 0),
    discountTotal: lines.reduce((a, l) => a + l.discountCents, 0),
    baseTotal,
    vatTotal,
    irpfRate: irpfScaled > 0n ? doc.irpf : '0',
    irpfCents,
    total: baseTotal + vatTotal - irpfCents,
    hasExempt,
  }
}
