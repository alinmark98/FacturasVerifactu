import { newDocument } from '../src/domain/docs'
import type { Doc, Line, VatCode } from '../src/domain/types'
import { defaultSettings } from '../src/storage/defaults'

export const settings = () => {
  const s = defaultSettings()
  s.issuer = { name: 'Taller Ñandú S.L.', taxId: 'B12345674', address: 'Calle Mayor 1', postalCode: '28001', city: 'Madrid', province: 'Madrid', country: 'ES', email: 'a@b.es', phone: '' }
  s.onboardingDone = true
  return s
}

export const line = (description: string, quantity: string, unitPrice: string, vat: VatCode = '21', discount = ''): Line =>
  ({ id: Math.random().toString(36).slice(2), description, quantity, unitPrice, discount, vat })

export function mkDoc(kind: 'quote' | 'invoice', lines: Line[], extra: Partial<Doc> = {}): Doc {
  const d = newDocument(kind, settings(), [])
  return { ...d, lines, ...extra }
}
