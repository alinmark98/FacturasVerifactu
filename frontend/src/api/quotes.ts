import { apiClient } from './client'
import type { QuoteDetail, QuoteListResponse, CreateQuotePayload, UpdateQuotePayload } from '../types/quote.types'
import { getLogoFromCache, saveLogoToCache, clearLogoCache } from '../utils/logoCache'

export interface IssuerProfile {
  id:           string
  taxId:        string
  name:         string
  tradeName?:   string
  address:      string
  postalCode:   string
  city:         string
  provinceCode: string
  countryCode:  string
  email:        string
  phone?:       string
  iban?:        string
}

const _profileCache = new Map<string, IssuerProfile>()

export interface ListQuotesParams {
  issuerId: string
  page?: number
  pageSize?: number
  status?: string
  search?: string
  dateFrom?: string
  dateTo?: string
}

export const quotesApi = {
  list: async (params: ListQuotesParams): Promise<QuoteListResponse> => {
    const { data } = await apiClient.get('/quotes', { params })
    return data
  },

  getById: async (id: string): Promise<QuoteDetail> => {
    const { data } = await apiClient.get(`/quotes/${id}`)
    return data
  },

  create: async (payload: CreateQuotePayload): Promise<QuoteDetail> => {
    const { data } = await apiClient.post('/quotes', payload)
    return data
  },

  update: async (id: string, payload: UpdateQuotePayload): Promise<QuoteDetail> => {
    const { data } = await apiClient.put(`/quotes/${id}`, payload)
    return data
  },

  send: async (id: string): Promise<QuoteDetail> => {
    const { data } = await apiClient.post(`/quotes/${id}/send`)
    return data
  },

  accept: async (id: string): Promise<QuoteDetail> => {
    const { data } = await apiClient.post(`/quotes/${id}/accept`)
    return data
  },

  reject: async (id: string): Promise<QuoteDetail> => {
    const { data } = await apiClient.post(`/quotes/${id}/reject`)
    return data
  },

  cancel: async (id: string): Promise<void> => {
    await apiClient.post(`/quotes/${id}/cancel`)
  },

  delete: async (id: string): Promise<void> => {
    await apiClient.delete(`/quotes/${id}`)
  },

  convertToInvoice: async (id: string, seriesCode = 'F'): Promise<{ id: string }> => {
    const { data } = await apiClient.post(`/quotes/${id}/convert-to-invoice`, {
      seriesCode,
      invoiceType: 'F1',
    })
    return data
  },
}

export const issuerApi = {
  /**
   * Returns the logo data URL.
   * Checks localStorage first — network request only on cache miss.
   * Typical result: 0 ms (cache hit) vs ~200 ms + 2 MB (old behaviour).
   */
  getLogo: async (issuerId: string): Promise<{ logoBase64: string | null }> => {
    const cached = getLogoFromCache(issuerId)
    if (cached) return { logoBase64: cached }

    const { data } = await apiClient.get(`/issuers/${issuerId}/logo`)

    if (data.logoBase64) saveLogoToCache(issuerId, data.logoBase64)

    return data
  },

  /**
   * Uploads (or removes) the logo and keeps the cache in sync.
   * The caller must have already compressed the image with compressLogo().
   */
  setLogo: async (issuerId: string, logoBase64: string | null): Promise<void> => {
    await apiClient.put(`/issuers/${issuerId}/logo`, { logoBase64 })

    if (logoBase64) {
      saveLogoToCache(issuerId, logoBase64)
    } else {
      clearLogoCache(issuerId)
    }
  },

  getProfile: async (issuerId: string): Promise<IssuerProfile> => {
    if (_profileCache.has(issuerId)) return _profileCache.get(issuerId)!
    const { data } = await apiClient.get(`/issuers/${issuerId}`)
    _profileCache.set(issuerId, data)
    return data
  },

  invalidateProfileCache: (issuerId: string): void => {
    _profileCache.delete(issuerId)
  },
}
