import { apiClient } from './client'

// Mirrors backend CustomerResponseDto
export interface CustomerSummary {
  id: string
  issuerId: string
  taxId: string
  name: string
  tradeName?: string
  address: string
  postalCode: string
  city: string
  provinceCode: string
  countryCode: string
  email?: string
  phone?: string
  isActive: boolean
  createdAt: string
}

// Mirrors backend CreateCustomerDto
export interface CreateCustomerRequest {
  issuerId: string
  taxId: string
  name: string
  tradeName?: string
  email?: string
  phone?: string
  address?: string
  city?: string
  postalCode?: string
  provinceCode?: string
  countryCode?: string
}

// Mirrors backend UpdateCustomerDto
export interface UpdateCustomerRequest {
  name: string
  tradeName?: string
  email?: string
  phone?: string
  address?: string
  city?: string
  postalCode?: string
  provinceCode?: string
}

export interface PagedCustomers {
  items:      CustomerSummary[]
  total:      number
  page:       number
  pageSize:   number
  totalPages: number
}

export const customersApi = {
  list: async (params: { issuerId: string; search?: string }) => {
    const { data } = await apiClient.get('/customers', { params })
    return data as CustomerSummary[]
  },

  listPaged: async (params: { issuerId: string; search?: string; page: number; pageSize: number }): Promise<PagedCustomers> => {
    const { data } = await apiClient.get('/customers', { params })
    return { ...data, totalPages: Math.ceil(data.total / data.pageSize) }
  },

  getById: async (id: string): Promise<CustomerSummary> => {
    const { data } = await apiClient.get(`/customers/${id}`)
    return data
  },

  create: async (payload: CreateCustomerRequest): Promise<CustomerSummary> => {
    const { data } = await apiClient.post('/customers', payload)
    return data
  },

  update: async (id: string, payload: UpdateCustomerRequest): Promise<CustomerSummary> => {
    const { data } = await apiClient.put(`/customers/${id}`, payload)
    return data
  },

  delete: async (id: string): Promise<void> => {
    await apiClient.delete(`/customers/${id}`)
  },

  anonymize: async (id: string): Promise<void> => {
    await apiClient.post(`/customers/${id}/anonymize`)
  },
}
