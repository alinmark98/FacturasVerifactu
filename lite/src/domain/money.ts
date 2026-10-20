/**
 * Aritmética monetaria exacta.
 *
 * Nunca se multiplica con float: las cadenas tecleadas se convierten a enteros escalados (BigInt) y
 * solo el resultado final se redondea a céntimos (half-up, alejándose de cero en negativos).
 *   cantidad → 3 decimales (×1e3)   precio → 4 decimales (×1e4)   descuento % → 2 decimales (×1e2)
 */

const POW10 = (n: number): bigint => 10n ** BigInt(n)

/** Cociente redondeado half-up (simétrico respecto a cero). d debe ser > 0. */
export function roundDiv(n: bigint, d: bigint): bigint {
  const neg = n < 0n
  const abs = neg ? -n : n
  const q = (abs * 2n + d) / (2n * d)
  return neg ? -q : q
}

/**
 * "1.234,5" | "1234.5" | "-3" → entero escalado a `decimals` decimales. null si no es un número válido.
 * Si aparecen coma y punto, el último es el separador decimal. Un único separador es decimal.
 * Varios puntos (o varias comas) solo se aceptan como separador de miles en grupos de 3 dígitos.
 */
export function parseScaled(input: string, decimals: number): bigint | null {
  let s = input.trim().replace(/\s/g, '')
  if (s === '') return null
  const commas = (s.match(/,/g) ?? []).length
  const dots = (s.match(/\./g) ?? []).length
  if (commas > 0 && dots > 0) {
    const decSep = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.'
    const thouSep = decSep === ',' ? '.' : ','
    if (s.split(decSep).length > 2) return null
    s = s.split(thouSep).join('')
    if (decSep === ',') s = s.replace(',', '.')
  } else if (commas > 1 || dots > 1) {
    const sep = commas > 1 ? ',' : '.'
    const body = s.replace(/^[+-]/, '')
    if (!/^\d{1,3}(?:[.,]\d{3})+$/.test(body) || body.includes(sep === ',' ? '.' : ',')) return null
    s = s.split(sep).join('')
  } else if (commas === 1) {
    s = s.replace(',', '.')
  }
  const m = /^([+-]?)(\d*)(?:\.(\d*))?$/.exec(s)
  if (!m || (m[2] === '' && (m[3] ?? '') === '')) return null
  const sign = m[1] === '-' ? -1n : 1n
  const frac = m[3] ?? ''
  const kept = frac.slice(0, decimals).padEnd(decimals, '0')
  let value = BigInt(m[2] || '0') * POW10(decimals) + BigInt(kept || '0')
  if (frac.length > decimals && frac.charCodeAt(decimals) >= 53) value += 1n // dígito ≥ 5 → half-up
  return sign * value
}

export const isValidNumber = (s: string): boolean => parseScaled(s, 4) !== null

const group = (digits: string): string => digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.')

/** Céntimos → "1.234,56". Agrupa miles siempre (Intl es-ES no agrupa números de 4 cifras). */
export function formatAmount(cents: number): string {
  const neg = cents < 0
  const abs = Math.abs(Math.round(cents))
  return `${neg ? '-' : ''}${group(String(Math.floor(abs / 100)))},${String(abs % 100).padStart(2, '0')}`
}

export const formatMoney = (cents: number): string => `${formatAmount(cents)} €`

/** Número tecleado → texto de visualización con coma decimal y sin ceros finales. */
export function formatPlainNumber(s: string, maxDecimals: number): string {
  const v = parseScaled(s, maxDecimals)
  if (v === null) return s
  const neg = v < 0n
  const abs = neg ? -v : v
  const base = POW10(maxDecimals)
  const frac = (abs % base).toString().padStart(maxDecimals, '0').replace(/0+$/, '')
  return `${neg ? '-' : ''}${group((abs / base).toString())}${frac ? ',' + frac : ''}`
}

/** bigint de céntimos → number, comprobando que es entero seguro. */
export function toCents(n: bigint): number {
  const lim = BigInt(Number.MAX_SAFE_INTEGER)
  if (n > lim || n < -lim) throw new RangeError('Importe fuera de rango')
  return Number(n)
}

/** Precio unitario para mostrar: mínimo 2 y máximo 4 decimales ("12,50", "0,0375"). */
export function formatPrice(s: string): string {
  const v = parseScaled(s, 4)
  if (v === null) return s
  const neg = v < 0n
  const abs = neg ? -v : v
  let frac = (abs % 10000n).toString().padStart(4, '0').replace(/0+$/, '')
  frac = frac.padEnd(2, '0')
  return `${neg ? '-' : ''}${group((abs / 10000n).toString())},${frac}`
}
