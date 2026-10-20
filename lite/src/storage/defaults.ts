import { EMPTY_PARTY, type AppData, type Settings } from '../domain/types'

/** Valores neutros: no se inventa ningún dato fiscal. Los prefijos de serie son solo una convención editable. */
export function defaultSettings(): Settings {
  return {
    issuer: { ...EMPTY_PARTY },
    accent: '#1d4ed8',
    quoteNumbering: { prefix: 'P-', includeYear: true, padding: 4 },
    invoiceNumbering: { prefix: 'F-', includeYear: true, padding: 4 },
    counters: {},
    quoteValidityDays: null,
    paymentDueDays: null,
    defaultVat: '21',
    defaultIrpf: '',
    defaultPaymentMethod: '',
    defaultPaymentDetails: '',
    onboardingDone: false,
  }
}

export const emptyData = (): AppData => ({ settings: defaultSettings(), docs: [], clients: [], concepts: [] })
