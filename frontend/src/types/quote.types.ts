export type QuoteStatus = 'Draft' | 'Sent' | 'Accepted' | 'Rejected' | 'Cancelled'
export type TaxType = 'IVA' | 'IGIC' | 'IPSI'

export interface QuoteLineSummary {
  id: string
  lineNumber: number
  description: string
  quantity: number
  unitPriceWithoutTax: number
  discountRate: number
  discountAmount: number
  grossAmount: number
  taxableBase: number
  taxType: TaxType
  taxRate: number
  taxAmount: number
  totalAmount: number
}

export interface QuoteDetail {
  id: string
  issuerId: string
  customerId: string
  seriesCode: string
  quoteNumber: string
  status: QuoteStatus
  issueDate: string
  expiryDate: string | null
  operationDate: string | null
  currencyCode: string
  exchangeRate: number
  totalTaxableBase: number
  totalTaxAmount: number
  totalAmount: number
  notes: string | null
  createdAt: string
  lines: QuoteLineSummary[]
  customerName: string
  customerTaxId: string
  customerAddress: string
  customerPostalCode: string
  customerCity: string
}

export interface QuoteSummary {
  id: string
  quoteNumber: string
  seriesCode: string
  status: QuoteStatus
  issueDate: string
  expiryDate: string | null
  totalAmount: number
  currencyCode: string
  createdAt: string
  customerName: string
  customerTaxId: string
}

export interface QuoteListResponse {
  items: QuoteSummary[]
  page: number
  pageSize: number
  totalCount: number
  totalPages: number
}

export interface CreateQuoteLinePayload {
  description: string
  quantity: number
  unitPriceWithoutTax: number
  taxType: TaxType
  taxRate: number
  discountRate?: number
}

export interface CreateQuotePayload {
  issuerId: string
  customerId: string
  seriesCode: string
  quoteNumber: string
  issueDate: string
  lines: CreateQuoteLinePayload[]
  expiryDate?: string
  operationDate?: string
  currencyCode?: string
  exchangeRate?: number
  notes?: string
}

export interface UpdateQuotePayload {
  customerId: string
  seriesCode: string
  quoteNumber: string
  issueDate: string
  lines: CreateQuoteLinePayload[]
  expiryDate?: string
  operationDate?: string
  currencyCode?: string
  exchangeRate?: number
  notes?: string
}
