import { describe, expect, it } from 'vitest'
import { computeTotals } from '../src/domain/calc'
import { formatAmount, formatMoney, formatPlainNumber, formatPrice, parseScaled, roundDiv } from '../src/domain/money'
import { line } from './helpers'

const T = (lines: ReturnType<typeof line>[], irpf = '') => computeTotals({ lines, irpf })

describe('parseScaled', () => {
  it('acepta coma, punto y miles', () => {
    expect(parseScaled('1.234,5', 2)).toBe(123450n)
    expect(parseScaled('1,234.5', 2)).toBe(123450n)
    expect(parseScaled('1234.567', 2)).toBe(123457n) // half-up
    expect(parseScaled('1.234.567', 0)).toBe(1234567n)
    expect(parseScaled('-0,5', 1)).toBe(-5n)
    expect(parseScaled('12,5', 3)).toBe(12500n)
  })
  it('rechaza basura', () => {
    for (const s of ['', ' ', 'abc', '1,2,3', '1..2', '--1', '12a', '1.23.4', ',']) expect(parseScaled(s, 2), s).toBeNull()
  })
})

describe('redondeo', () => {
  it('half-up simétrico', () => {
    expect(roundDiv(5n, 10n)).toBe(1n)
    expect(roundDiv(4n, 10n)).toBe(0n)
    expect(roundDiv(-5n, 10n)).toBe(-1n)
    expect(roundDiv(-4n, 10n)).toBe(0n)
  })
})

describe('formato', () => {
  it('agrupa miles también en 4 cifras', () => {
    expect(formatAmount(123456)).toBe('1.234,56')
    expect(formatAmount(-5)).toBe('-0,05')
    expect(formatMoney(100000000)).toBe('1.000.000,00 €')
    expect(formatPrice('12.5')).toBe('12,50')
    expect(formatPrice('0,0375')).toBe('0,0375')
    expect(formatPlainNumber('1,500', 3)).toBe('1,5')
  })
})

describe('totales', () => {
  it('una línea 21 %', () => {
    expect(T([line('a', '1', '100')])).toMatchObject({ baseTotal: 10000, vatTotal: 2100, total: 12100 })
  })
  it('evita errores de float', () => {
    expect(T([line('a', '3', '0.1', '0')]).baseTotal).toBe(30)
    expect(T([line('a', '3', '19.99')]).baseTotal).toBe(5997)
    expect(T([line('a', '1.005', '1000', '0')]).baseTotal).toBe(100500)
  })
  it('cantidades fraccionarias y precios con 4 decimales', () => {
    expect(T([line('h', '2.5', '33.3333', '0')]).baseTotal).toBe(8333) // 83,33325 → 83,33
    expect(T([line('p', '1000', '0.0375', '0')]).baseTotal).toBe(3750)
    expect(T([line('p', '0.333', '10', '0')]).baseTotal).toBe(333) // 3,33
  })
  it('descuento: bruto − descuento = base', () => {
    const t = T([line('a', '3', '33.33', '21', '12.5')])
    // bruto 99,99; neto = 99,99 × 0,875 = 87,49125 → 87,49
    expect(t.lines[0]).toMatchObject({ grossCents: 9999, netCents: 8749, discountCents: 1250 })
    expect(t.discountTotal).toBe(1250)
  })
  it('descuento 100 % deja la línea a 0', () => {
    expect(T([line('a', '2', '50', '21', '100')]).total).toBe(0)
  })
  it('varios tipos de IVA: un grupo por tipo', () => {
    const t = T([line('d', '1', '200', '10'), line('e', '1', '50', '4'), line('f', '1', '30', 'E'), line('g', '1', '20', 'NS'), line('a', '1', '100')])
    expect(t.groups.map((g) => [g.vat, g.baseCents, g.taxCents])).toEqual([
      ['21', 10000, 2100], ['10', 20000, 2000], ['4', 5000, 200], ['E', 3000, 0], ['NS', 2000, 0],
    ])
    expect(t.baseTotal).toBe(40000)
    expect(t.vatTotal).toBe(4300)
    expect(t.hasExempt).toBe(true)
  })
  it('el IVA se redondea por grupo, no por línea', () => {
    // 10 líneas de 0,05 € al 21 %: por línea → 10 × 0,01 = 0,10; por grupo → 0,50 × 21 % = 0,105 → 0,11
    const t = T(Array.from({ length: 10 }, () => line('x', '1', '0.05')))
    expect(t.groups[0]).toMatchObject({ baseCents: 50, taxCents: 11 })
  })
  it('retención IRPF sobre la base total', () => {
    const t = T([line('a', '1', '1000'), line('b', '1', '500', '10')], '15')
    expect(t).toMatchObject({ baseTotal: 150000, vatTotal: 21000 + 5000, irpfCents: 22500, total: 150000 + 26000 - 22500 })
    expect(T([line('a', '1', '1000')], '7').irpfCents).toBe(7000)
    expect(T([line('a', '1', '333.33')], '15').irpfCents).toBe(5000) // 49,9995 → 50,00
  })
  it('importes elevados', () => {
    const t = T([line('a', '1', '99999999.99')])
    expect(t.baseTotal).toBe(9999999999)
    expect(t.vatTotal).toBe(2100000000) // 20.999.999,9979 → 21.000.000,00
    expect(t.total).toBe(9999999999 + 2100000000)
  })
  it('importes negativos (abonos / líneas de descuento)', () => {
    expect(T([line('a', '1', '100'), line('desc', '1', '-20')])).toMatchObject({ baseTotal: 8000, vatTotal: 1680, total: 9680 })
    expect(T([line('a', '-1', '10.005', '0')]).baseTotal).toBe(-1001)
  })
  it('línea inválida no suma', () => {
    const t = T([line('a', 'x', '10')])
    expect(t.lines[0].valid).toBe(false)
    expect(t.total).toBe(0)
  })
})
