import { apiClient } from './client'
import type { InvoiceDetail, InvoiceSummary, PaginatedList } from '../types/invoice.types'

export interface ListInvoicesParams {
  page?: number
  pageSize?: number
  status?: string
  search?: string
  from?: string
  to?: string
}

export const invoicesApi = {
  list: async (params: ListInvoicesParams = {}): Promise<PaginatedList<InvoiceSummary> & { stats?: any }> => {
    const { data } = await apiClient.get('/invoices', { params })
    return data
  },

  getById: async (id: string): Promise<InvoiceDetail> => {
    const { data } = await apiClient.get(`/invoices/${id}`)
    return data
  },

  create: async (payload: any): Promise<string> => {
    const { data } = await apiClient.post('/invoices', payload)
    return data.id
  },

  issue: async (id: string): Promise<{ hash: string; issuedAt: string }> => {
    const { data } = await apiClient.post(`/invoices/${id}/issue`)
    return data
  },

  submitToVeriFactu: async (id: string) => {
    const { data } = await apiClient.post(`/invoices/${id}/submit`)
    return data
  },

  cancel: async (id: string, reason: string) => {
    await apiClient.post(`/invoices/${id}/cancel`, { reason })
  },

  getXml: async (id: string): Promise<string> => {
    const { data } = await apiClient.get(`/invoices/${id}/xml`, {
      headers: { Accept: 'application/xml' },
      responseType: 'text',
    })
    return data
  },

  getLedger: async (params: { page?: number; pageSize?: number; from?: string; to?: string } = {}) => {
    const { data } = await apiClient.get('/invoices/ledger', { params })
    return data
  },
}
