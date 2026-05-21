import { apiClient } from './client'

export interface ProductSummary {
  id:           string
  issuerId:     string
  name:         string
  description?: string
  sku?:         string
  unitPrice:    number
  unit:         string
  taxType:      'IVA' | 'IGIC' | 'IPSI'
  taxRate:      number
  discountRate: number
  isActive:     boolean
  createdAt:    string
}

export interface CreateProductRequest {
  issuerId:     string
  name:         string
  unitPrice?:   number
  unit?:        string
  taxType?:     string
  taxRate?:     number
  discountRate?: number
  description?: string
  sku?:         string
}

export interface UpdateProductRequest {
  name:         string
  unitPrice:    number
  unit:         string
  taxType?:     string
  taxRate:      number
  discountRate: number
  description?: string
  sku?:         string
}

export interface PagedProducts {
  items:      ProductSummary[]
  total:      number
  page:       number
  pageSize:   number
  totalPages: number
}

export const productsApi = {
  list: async (params: { issuerId: string; search?: string }): Promise<ProductSummary[]> => {
    const { data } = await apiClient.get<ProductSummary[]>('/products', { params })
    return data
  },

  listPaged: async (params: { issuerId: string; search?: string; page: number; pageSize: number }): Promise<PagedProducts> => {
    const { data } = await apiClient.get('/products', { params })
    return { ...data, totalPages: Math.ceil(data.total / data.pageSize) }
  },

  getById: async (id: string): Promise<ProductSummary> => {
    const { data } = await apiClient.get<ProductSummary>(`/products/${id}`)
    return data
  },

  create: async (payload: CreateProductRequest): Promise<ProductSummary> => {
    const { data } = await apiClient.post<ProductSummary>('/products', payload)
    return data
  },

  update: async (id: string, payload: UpdateProductRequest): Promise<ProductSummary> => {
    const { data } = await apiClient.put<ProductSummary>(`/products/${id}`, payload)
    return data
  },

  delete: async (id: string): Promise<void> => {
    await apiClient.delete(`/products/${id}`)
  },
}
