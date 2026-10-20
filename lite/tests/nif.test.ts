import { describe, expect, it } from 'vitest'
import { isValidIban, isValidSpanishTaxId } from '../src/domain/nif'

describe('NIF/CIF/NIE', () => {
  it('válidos', () => {
    for (const v of ['12345678Z', '00000000T', 'X1234567L', 'Y1234567X', 'B12345674', 'A58818501', 'Q2826000H', '12.345.678-z'])
      expect(isValidSpanishTaxId(v), v).toBe(true)
  })
  it('inválidos', () => {
    for (const v of ['12345678A', 'B12345679', 'X1234567A', '1234', '', 'ABCDEFGHI']) expect(isValidSpanishTaxId(v), v).toBe(false)
  })
  it('IBAN', () => {
    expect(isValidIban('ES91 2100 0418 4502 0005 1332')).toBe(true)
    expect(isValidIban('ES91 2100 0418 4502 0005 1333')).toBe(false)
  })
})
