import { apiClient } from './client'
import type {
  InvoiceDetail,
  InvoiceSummary,
  PaginatedInvoicesResponse,
  LedgerEntry,
  LedgerPage,
} from '../types/invoice.types'

export interface ListInvoicesParams {
  issuerId: string
  page?: number
  pageSize?: number
  status?: string
  search?: string
  dateFrom?: string   // ISO date string  e.g. "2025-01-01"
  dateTo?: string     // ISO date string  e.g. "2025-12-31"
}

export interface CreateInvoiceLinePayload {
  description: string
  quantity: number
  unitPriceWithoutTax: number
  taxType: string       // 'IVA' | 'IGIC' | 'IPSI'
  taxRate: number
  discountRate?: number
  withholdingRate?: number
}

export interface CreateInvoicePayload {
  issuerId: string
  customerId: string
  seriesCode: string
  // invoiceNumber intentionally absent: the backend assigns it atomically
  invoiceType: string   // 'F1' | 'F2' | ...
  issueDate: string
  lines: CreateInvoiceLinePayload[]
  notes?: string
  currencyCode?: string
  rectifiedInvoiceId?: string
  rectificationReason?: string
  rectificationMethod?: string  // 'Substitution' | 'Differences'
}

export const invoicesApi = {
  list: async (params: ListInvoicesParams): Promise<PaginatedInvoicesResponse> => {
    const { data } = await apiClient.get('/invoices', { params })
    return data
  },

  getById: async (id: string): Promise<InvoiceDetail> => {
    const { data } = await apiClient.get(`/invoices/${id}`)
    return data
  },

  create: async (payload: CreateInvoicePayload, idempotencyKey?: string): Promise<InvoiceDetail> => {
    const key = idempotencyKey ?? crypto.randomUUID()
    const { data } = await apiClient.post('/invoices', payload, {
      headers: { 'Idempotency-Key': key },
    })
    return data
  },

  promoteToProforma: async (id: string): Promise<void> => {
    await apiClient.post(`/invoices/${id}/promote-to-proforma`)
  },

  issue: async (id: string): Promise<{ invoiceId: string; contentHash: string; issuedAt: string }> => {
    const { data } = await apiClient.post(`/invoices/${id}/issue`)
    return data
  },

  submitToVeriFactu: async (id: string) => {
    const { data } = await apiClient.post(`/invoices/${id}/submit`)
    return data
  },

  cancel: async (id: string, reason: string): Promise<void> => {
    await apiClient.post(`/invoices/${id}/cancel`, { reason })
  },

  voidInvoice: async (id: string): Promise<void> => {
    await apiClient.delete(`/invoices/${id}`)
  },

  getXml: async (id: string): Promise<string> => {
    const { data } = await apiClient.get(`/invoices/${id}/xml`, {
      headers: { Accept: 'application/xml' },
      responseType: 'text',
    })
    return data
  },

  getLedger: async (params: { issuerId: string; afterSequence?: number; pageSize?: number }): Promise<LedgerPage> => {
    const { data } = await apiClient.get('/invoices/ledger', { params })
    return data
  },

  // Returns the VeriFactu QR as a base64 PNG string, or null if not available
  // (draft invoices have no VeriFactu hash yet).
  duplicate: async (id: string): Promise<InvoiceDetail> => {
    const key = crypto.randomUUID()
    const { data } = await apiClient.post(`/invoices/${id}/duplicate`, {}, {
      headers: { 'Idempotency-Key': key },
    })
    return data
  },

  getQrBase64: async (id: string): Promise<string | null> => {
    try {
      const { data } = await apiClient.get(`/invoices/${id}/qr`, {
        responseType: 'arraybuffer',
      })
      const bytes = new Uint8Array(data as ArrayBuffer)
      let binary = ''
      bytes.forEach((b) => { binary += String.fromCharCode(b) })
      return `data:image/png;base64,${btoa(binary)}`
    } catch {
      return null
    }
  },
}
