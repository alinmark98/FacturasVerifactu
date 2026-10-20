/** Validación de NIF/NIE/CIF españoles con dígito de control. */

const DNI_LETTERS = 'TRWAGMYFPDXBNJZSQVHLCKE'
const CIF_CONTROL = 'JABCDEFGHI'

export const normalizeTaxId = (v: string): string => v.toUpperCase().replace(/[\s.-]/g, '')

export function isValidSpanishTaxId(raw: string): boolean {
  const v = normalizeTaxId(raw)
  if (/^\d{8}[A-Z]$/.test(v)) return DNI_LETTERS[Number(v.slice(0, 8)) % 23] === v[8]
  if (/^[XYZ]\d{7}[A-Z]$/.test(v)) {
    const n = Number('XYZ'.indexOf(v[0]) + v.slice(1, 8))
    return DNI_LETTERS[n % 23] === v[8]
  }
  if (/^[ABCDEFGHJNPQRSUVW]\d{7}[0-9A-J]$/.test(v)) {
    const digits = v.slice(1, 8)
    let sum = 0
    for (let i = 0; i < 7; i++) {
      const d = Number(digits[i])
      if (i % 2 === 0) { const x = d * 2; sum += Math.floor(x / 10) + (x % 10) } else sum += d
    }
    const control = (10 - (sum % 10)) % 10
    const last = v[8]
    const letterOnly = 'PQRSNW'.includes(v[0]) || /^[KLM]/.test(v[0])
    const numberOnly = 'ABEH'.includes(v[0])
    if (letterOnly) return last === CIF_CONTROL[control]
    if (numberOnly) return last === String(control)
    return last === String(control) || last === CIF_CONTROL[control]
  }
  if (/^[KLM]\d{7}[A-Z]$/.test(v)) return DNI_LETTERS[Number(v.slice(1, 8)) % 23] === v[8]
  return false
}

export function isValidIban(raw: string): boolean {
  const v = raw.replace(/\s/g, '').toUpperCase()
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(v)) return false
  const rearranged = v.slice(4) + v.slice(0, 4)
  let rem = 0
  for (const ch of rearranged) {
    const code = ch >= 'A' ? String(ch.charCodeAt(0) - 55) : ch
    for (const d of code) rem = (rem * 10 + Number(d)) % 97
  }
  return rem === 1
}

export const isValidEmail = (v: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)
