import { useQuery } from '@tanstack/react-query'
import { analyticsApi } from '../api/analytics'

export function useRevenueAnalytics(year: number, granularity: 'monthly' | 'quarterly') {
  return useQuery({
    queryKey:  ['analytics', 'revenue', year, granularity],
    queryFn:   () => analyticsApi.revenue(year, granularity),
    staleTime: 60_000,
  })
}

export function useTaxEstimation(year: number, quarter: number) {
  return useQuery({
    queryKey:  ['analytics', 'tax', year, quarter],
    queryFn:   () => analyticsApi.tax(year, quarter),
    staleTime: 60_000,
    enabled:   quarter >= 1 && quarter <= 4,
  })
}

export function useInvoiceStatusAnalytics(dateFrom: string, dateTo: string) {
  return useQuery({
    queryKey:  ['analytics', 'invoices', dateFrom, dateTo],
    queryFn:   () => analyticsApi.invoices(dateFrom, dateTo),
    staleTime: 60_000,
  })
}

export function useCustomerAnalytics(dateFrom: string, dateTo: string, topN = 10) {
  return useQuery({
    queryKey:  ['analytics', 'customers', dateFrom, dateTo, topN],
    queryFn:   () => analyticsApi.customers(dateFrom, dateTo, topN),
    staleTime: 60_000,
  })
}
