import { apiClient } from './client'

// ── Response types (mirror backend DTOs) ─────────────────────────────────────

export interface RevenuePeriodDto {
  period:         string
  revenue:        number
  vatCollected:   number
  irpfWithheld:   number
  totalInvoiced:  number
  invoiceCount:   number
}

export interface RevenueComparisonDto {
  current:    RevenuePeriodDto
  previous:   RevenuePeriodDto | null
  growthRate: number
}

export interface RevenueAnalyticsDto {
  periods:    RevenuePeriodDto[]
  comparison: RevenueComparisonDto
}

export interface VatBreakdownDto {
  rate:   number
  base:   number
  amount: number
}

export interface Modelo303Dto {
  year:               number
  quarter:            number
  vatDevengado:       VatBreakdownDto[]
  totalVatDevengado:  number
  totalVatDeducible:  number
  resultado:          number
}

export interface Modelo130Dto {
  year:                 number
  quarter:              number
  ingresosTrimestre:    number
  ingresosYtd:          number
  gastosYtd:            number
  rendimientoNetoYtd:   number
  retencionesYtd:       number
  cuotaEstimada:        number
  dueDate:              string
}

export interface TaxEstimationDto {
  modelo303:               Modelo303Dto
  modelo130:               Modelo130Dto
  irpfWithheldThisQuarter: number
}

export interface InvoiceStatusCountDto {
  count:  number
  amount: number
}

export interface InvoiceStatusAnalyticsDto {
  draft:              InvoiceStatusCountDto
  issued:             InvoiceStatusCountDto
  submitted:          InvoiceStatusCountDto
  accepted:           InvoiceStatusCountDto
  rejected:           InvoiceStatusCountDto
  cancelled:          InvoiceStatusCountDto
  totalCount:         number
  totalAmount:        number
  lateRatio:          number
  avgDaysToAcceptance: number
}

export interface CustomerRevenueDto {
  customerId:   string
  customerName: string
  customerTaxId: string
  revenue:      number
  percentage:   number
  invoiceCount: number
  avgInvoice:   number
  isNew:        boolean
}

export interface CustomerAnalyticsDto {
  topCustomers:       CustomerRevenueDto[]
  totalCustomers:     number
  newCustomers:       number
  returningCustomers: number
  totalRevenue:       number
  topCustomer:        CustomerRevenueDto | null
}

// ── API calls ─────────────────────────────────────────────────────────────────

export const analyticsApi = {
  revenue: async (year: number, granularity: 'monthly' | 'quarterly'): Promise<RevenueAnalyticsDto> => {
    const { data } = await apiClient.get('/analytics/revenue', { params: { year, granularity } })
    return data
  },

  tax: async (year: number, quarter: number): Promise<TaxEstimationDto> => {
    const { data } = await apiClient.get('/analytics/tax', { params: { year, quarter } })
    return data
  },

  invoices: async (dateFrom: string, dateTo: string): Promise<InvoiceStatusAnalyticsDto> => {
    const { data } = await apiClient.get('/analytics/invoices', { params: { dateFrom, dateTo } })
    return data
  },

  customers: async (dateFrom: string, dateTo: string, topN = 10): Promise<CustomerAnalyticsDto> => {
    const { data } = await apiClient.get('/analytics/customers', { params: { dateFrom, dateTo, topN } })
    return data
  },
}
