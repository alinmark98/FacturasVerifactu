import { useRef } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { invoicesApi, type ListInvoicesParams, type CreateInvoicePayload } from '../api/invoices'
import { useAuthStore } from '../store/authStore'

const QUERY_KEYS = {
  all:    ['invoices'] as const,
  list:   (params: ListInvoicesParams) => ['invoices', 'list', params] as const,
  detail: (id: string)  => ['invoices', 'detail', id] as const,
  ledger: (issuerId: string) => ['invoices', 'ledger', issuerId] as const,
}

export function useInvoices(extra: Omit<ListInvoicesParams, 'issuerId'> = {}) {
  const issuerId = useAuthStore((s) => s.user?.tenantId ?? '')
  const params: ListInvoicesParams = { issuerId, ...extra }

  return useQuery({
    queryKey: QUERY_KEYS.list(params),
    queryFn:  () => invoicesApi.list(params),
    enabled:  !!issuerId,
    staleTime: 20_000,
  })
}

export function useInvoice(id: string) {
  return useQuery({
    queryKey: QUERY_KEYS.detail(id),
    queryFn:  () => invoicesApi.getById(id),
    enabled:  !!id,
  })
}

export function useCreateInvoice() {
  const queryClient = useQueryClient()
  // One key per form session — survives retries after network failure, rotates on success
  const idempotencyKey = useRef(crypto.randomUUID())
  return useMutation({
    mutationFn: (payload: CreateInvoicePayload) =>
      invoicesApi.create(payload, idempotencyKey.current),
    onSuccess: () => {
      idempotencyKey.current = crypto.randomUUID()
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.all })
    },
  })
}

export function usePromoteToProforma() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => invoicesApi.promoteToProforma(id),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.detail(id) })
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.all })
    },
  })
}

export function useIssueInvoice() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => invoicesApi.issue(id),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.detail(id) })
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.all })
    },
  })
}

export function useSubmitInvoice() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => invoicesApi.submitToVeriFactu(id),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.detail(id) })
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.all })
    },
  })
}

export function useCancelInvoice() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      invoicesApi.cancel(id, reason),
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.detail(id) })
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.all })
    },
  })
}

export function useVoidInvoice() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => invoicesApi.voidInvoice(id),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.detail(id) })
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.all })
    },
  })
}

export function useDuplicateInvoice() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => invoicesApi.duplicate(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.all })
    },
  })
}

export const LEDGER_PAGE_SIZE = 50

// CA-003: cursor-based ledger hook. afterSequence=0 fetches the first page.
export function useVeriFactuLedger(afterSequence = 0) {
  const issuerId = useAuthStore((s) => s.user?.tenantId ?? '')
  return useQuery({
    queryKey: [...QUERY_KEYS.ledger(issuerId), afterSequence],
    queryFn:  () => invoicesApi.getLedger({ issuerId, afterSequence, pageSize: LEDGER_PAGE_SIZE }),
    enabled:  !!issuerId,
    placeholderData: (prev) => prev,
  })
}
