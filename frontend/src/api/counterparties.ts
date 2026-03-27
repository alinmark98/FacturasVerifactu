import { apiClient } from './client'

export interface CounterpartySummary {
  id: string
  displayName: string
  nif: string
  city: string
  email?: string
  phone?: string
}

export interface CounterpartyDetail extends CounterpartySummary {
  legalName: string
  address?: string
  postalCode?: string
  province?: string
  country: string
  isActive: boolean
  createdAt: string
}

export interface CreateCounterpartyRequest {
  legalName: string
  displayName: string
  nif: string
  email?: string
  phone?: string
  address?: string
  city?: string
  postalCode?: string
  province?: string
  country?: string
}

export const counterpartiesApi = {
  list: async (params: { search?: string; page?: number; pageSize?: number } = {}) => {
    const { data } = await apiClient.get('/counterparties', { params })
    return data as { items: CounterpartySummary[]; totalCount: number; page: number; totalPages: number }
  },

  getById: async (id: string): Promise<CounterpartyDetail> => {
    const { data } = await apiClient.get(`/counterparties/${id}`)
    return data
  },

  create: async (payload: CreateCounterpartyRequest): Promise<string> => {
    const { data } = await apiClient.post('/counterparties', payload)
    return data.id
  },

  update: async (id: string, payload: Partial<CreateCounterpartyRequest>): Promise<void> => {
    await apiClient.put(`/counterparties/${id}`, payload)
  },
}
