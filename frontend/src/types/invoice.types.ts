// Matches backend InvoiceStatus enum
export type InvoiceStatus = 'Draft' | 'Proforma' | 'Issued' | 'Submitted' | 'Accepted' | 'Rejected' | 'Cancelled' | 'Voided' | 'Rectified'

// Matches backend InvoiceType enum (AEAT VeriFactu types)
export type InvoiceType = 'F1' | 'F2' | 'F3' | 'R1' | 'R2' | 'R3' | 'R4' | 'R5'

// Matches backend TaxType enum (Spanish tax regimes)
export type TaxType = 'IVA' | 'IGIC' | 'IPSI'

export interface InvoiceLineSummary {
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
  withholdingRate?: number
}

export interface VeriFactuInfo {
  hash: string
  previousHash: string
  generatedAt: string
  aeatCode?: string
}

// Matches backend InvoiceListDto
export interface InvoiceSummary {
  id: string
  invoiceNumber: string | null  // null while Draft — assigned on emission
  seriesCode: string
  invoiceType: InvoiceType
  status: InvoiceStatus
  issueDate: string
  totalAmount: number
  totalTaxableBase: number
  totalTaxAmount: number
  currencyCode: string
  createdAt: string
  customerName: string
  customerTaxId: string
}

// Matches backend InvoiceDto
export interface InvoiceDetail {
  id: string
  issuerId: string
  customerId: string
  seriesCode: string
  invoiceNumber: string | null  // null while Draft — assigned on emission
  invoiceType: InvoiceType
  status: InvoiceStatus
  issueDate: string
  operationDate?: string
  currencyCode: string
  exchangeRate: number
  totalTaxableBase: number
  totalTaxAmount: number
  totalAmount: number
  notes?: string
  rectifiedInvoiceId?: string
  rectificationReason?: string
  createdAt: string
  lines: InvoiceLineSummary[]
  customerName: string
  customerTaxId: string
  customerAddress:    string
  customerPostalCode: string
  customerCity:       string
  aeatRejectionError?: string | null  // Raw AEAT response JSON, present when status is Rejected/Error
}

// Matches backend PaginatedInvoicesDto
export interface PaginatedList<T> {
  items: T[]
  page: number
  pageSize: number
  totalCount: number
  totalPages: number
}

export interface InvoiceStats {
  totalIssuedThisMonth: number
  totalAmountThisMonth: number
  pendingInvoices: number
  acceptedByAeat: number
}

export interface PaginatedInvoicesResponse extends PaginatedList<InvoiceSummary> {
  stats: InvoiceStats
}

// VeriFactu ledger entry — matches backend LedgerEntryDto
export interface LedgerEntry {
  recordId: string
  invoiceId: string
  fullNumber: string
  customerName: string
  customerTaxId: string
  issueDate: string
  totalAmount: number
  status: InvoiceStatus
  recordType: string
  sequenceNumber: number
  contentHash: string
  previousHash: string
  submissionState: string
  submittedAt?: string
  aeatCsv?: string
  createdAt: string
  aeatResponseJson?: string | null  // Full AEAT response — populated on Rejected/Error/Accepted
}

// CA-003: Cursor-based ledger page response — matches backend LedgerPageDto
export interface LedgerPage {
  items: LedgerEntry[]
  nextCursor: number | null
  hasMore: boolean
}
