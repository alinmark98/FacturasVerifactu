import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { quotesApi, type ListQuotesParams } from '../api/quotes'
import { useAuthStore } from '../store/authStore'
import type { CreateQuotePayload, UpdateQuotePayload } from '../types/quote.types'

const QUERY_KEYS = {
  all:    ['quotes'] as const,
  list:   (params: ListQuotesParams) => ['quotes', 'list', params] as const,
  detail: (id: string) => ['quotes', 'detail', id] as const,
}

export function useQuotes(extra: Omit<ListQuotesParams, 'issuerId'> = {}) {
  const issuerId = useAuthStore((s) => s.user?.tenantId ?? '')
  const params: ListQuotesParams = { issuerId, ...extra }

  return useQuery({
    queryKey: QUERY_KEYS.list(params),
    queryFn:  () => quotesApi.list(params),
    enabled:  !!issuerId,
    staleTime: 20_000,
  })
}

export function useQuote(id: string) {
  return useQuery({
    queryKey: QUERY_KEYS.detail(id),
    queryFn:  () => quotesApi.getById(id),
    enabled:  !!id,
  })
}

export function useCreateQuote() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateQuotePayload) => quotesApi.create(payload),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: QUERY_KEYS.all }),
  })
}

export function useUpdateQuote() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateQuotePayload }) =>
      quotesApi.update(id, payload),
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.detail(id) })
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.all })
    },
  })
}

export function useSendQuote() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => quotesApi.send(id),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.detail(id) })
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.all })
    },
  })
}

export function useAcceptQuote() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => quotesApi.accept(id),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.detail(id) })
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.all })
    },
  })
}

export function useRejectQuote() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => quotesApi.reject(id),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.detail(id) })
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.all })
    },
  })
}

export function useCancelQuote() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => quotesApi.cancel(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: QUERY_KEYS.all }),
  })
}

export function useDeleteQuote() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => quotesApi.delete(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: QUERY_KEYS.all }),
  })
}
