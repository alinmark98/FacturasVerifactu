export type InvoiceStatus = 'Draft' | 'Issued' | 'Submitted' | 'Accepted' | 'Rejected' | 'Cancelled'
export type InvoiceType = 'Standard' | 'Simplified' | 'RectificationLegal' | 'RectificationCalc' | 'RectificationReturn'

export interface InvoiceLineSummary {
  id: string
  lineNumber: number
  description: string
  quantity: number
  unitPrice: number
  vatRate: number
  discountPercent: number
  netAmount: number
  vatAmount: number
  totalAmount: number
}

export interface VeriFactuInfo {
  hash: string
  previousHash: string
  generatedAt: string
  aeatCode?: string
}

export interface InvoiceSummary {
  id: string
  fullNumber: string
  series: string
  number: string
  issueDate: string
  dueDate?: string
  counterpartyName: string
  counterpartyNif: string
  status: InvoiceStatus
  type: InvoiceType
  totalNetAmount: number
  totalVatAmount: number
  totalAmount: number
}

export interface InvoiceDetail extends InvoiceSummary {
  operationDate?: string
  counterpartyAddress?: string
  notes?: string
  paymentTerms?: string
  lines: InvoiceLineSummary[]
  veriFactu?: VeriFactuInfo
  issuedAt?: string
  submittedAt?: string
}

export interface PaginatedList<T> {
  items: T[]
  page: number
  pageSize: number
  totalCount: number
  totalPages: number
}
