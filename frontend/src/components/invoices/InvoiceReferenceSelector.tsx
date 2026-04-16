import { useState, useRef } from 'react'
import { Search, FileText, Check } from 'lucide-react'
import { clsx } from 'clsx'
import { useQuery } from '@tanstack/react-query'
import { invoicesApi } from '../../api/invoices'
import { useAuthStore } from '../../store/authStore'
import { formatEuro, formatDate } from '../../utils/formatters'
import type { InvoiceSummary } from '../../types/invoice.types'

interface Props {
  value?: InvoiceSummary | null
  onChange: (invoice: InvoiceSummary | null) => void
  error?: string
}

const RECTIFIABLE_STATUSES = ['Issued', 'Submitted', 'Accepted', 'AcceptedWithWarnings']

export function InvoiceReferenceSelector({ value, onChange, error }: Props) {
  const issuerId = useAuthStore((s) => s.user?.tenantId ?? '')
  const [open, setOpen]     = useState(false)
  const [search, setSearch] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const { data, isLoading } = useQuery({
    queryKey: ['invoices', 'reference-selector', issuerId, search],
    queryFn:  () => invoicesApi.list({ issuerId, search: search || undefined, pageSize: 50 }),
    enabled:  !!issuerId && open,
    staleTime: 15_000,
  })

  const invoices = (data?.items ?? []).filter((i) =>
    RECTIFIABLE_STATUSES.includes(i.status)
  )

  const openDropdown = () => {
    setOpen(true)
    setTimeout(() => inputRef.current?.focus(), 50)
  }

  return (
    <div className="relative">
      {/* Trigger */}
      <button
        type="button"
        onClick={openDropdown}
        className={clsx(
          'w-full h-12 flex items-center justify-between px-3.5 rounded-xl border text-sm text-left transition-all',
          'hover:border-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400',
          error ? 'border-red-300 bg-red-50/30' : 'border-gray-200 bg-white',
          value ? 'text-gray-900' : 'text-gray-400'
        )}
      >
        {value ? (
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-7 w-7 rounded-lg bg-blue-50 flex items-center justify-center flex-shrink-0">
              <FileText className="h-3.5 w-3.5 text-blue-600" />
            </div>
            <div className="min-w-0">
              <span className="font-semibold text-gray-900 font-mono text-[13px]">
                {value.invoiceNumber ? `${value.seriesCode}-${value.invoiceNumber}` : 'Sin número'}
              </span>
              <span className="text-gray-400 text-[12px] ml-2">{value.customerName}</span>
            </div>
          </div>
        ) : (
          <span className="text-[13px]">Buscar factura a rectificar...</span>
        )}
        <Search className="h-4 w-4 text-gray-400 flex-shrink-0 ml-2" />
      </button>

      {/* Dropdown */}
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute top-full left-0 right-0 mt-1.5 z-20 bg-white rounded-xl border border-gray-200 shadow-xl overflow-hidden">
            {/* Search input */}
            <div className="p-2 border-b border-gray-100">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
                <input
                  ref={inputRef}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Número de factura o cliente..."
                  className="w-full h-9 pl-8 pr-3 text-[13px] bg-gray-50 rounded-lg border-0 focus:outline-none placeholder:text-gray-400"
                />
              </div>
            </div>

            {/* Results */}
            <div className="max-h-60 overflow-y-auto py-1">
              {isLoading ? (
                <div className="px-4 py-6 text-center">
                  <div className="inline-block h-4 w-4 border-2 border-blue-600/30 border-t-blue-600 rounded-full animate-spin" />
                </div>
              ) : !invoices.length ? (
                <div className="px-4 py-6 text-center">
                  <p className="text-[13px] text-gray-500">
                    {search ? 'Sin resultados.' : 'No hay facturas emitidas para rectificar.'}
                  </p>
                </div>
              ) : (
                invoices.map((inv) => (
                  <button
                    key={inv.id}
                    type="button"
                    onClick={() => { onChange(inv); setOpen(false); setSearch('') }}
                    className={clsx(
                      'w-full flex items-center justify-between px-3.5 py-3 text-sm hover:bg-gray-50 transition-colors',
                      value?.id === inv.id && 'bg-blue-50'
                    )}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-8 w-8 rounded-lg bg-gray-50 flex items-center justify-center flex-shrink-0">
                        <FileText className="h-3.5 w-3.5 text-gray-400" />
                      </div>
                      <div className="text-left min-w-0">
                        <p className="font-semibold text-gray-900 font-mono text-[13px]">
                          {inv.invoiceNumber ? `${inv.seriesCode}-${inv.invoiceNumber}` : 'Sin número'}
                        </p>
                        <p className="text-[12px] text-gray-400 mt-0.5 truncate">
                          {inv.customerName} · {formatDate(inv.issueDate)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 flex-shrink-0 ml-3">
                      <span className="text-[13px] font-semibold text-gray-700 tabular-nums">
                        {formatEuro(inv.totalAmount)}
                      </span>
                      {value?.id === inv.id && <Check className="h-4 w-4 text-blue-600" />}
                    </div>
                  </button>
                ))
              )}
            </div>

            {/* Helper text */}
            <div className="border-t border-gray-100 px-4 py-2">
              <p className="text-[11px] text-gray-400">
                Solo se muestran facturas emitidas. Las borradores no son rectificables.
              </p>
            </div>
          </div>
        </>
      )}

      {error && <p className="mt-1.5 text-[12px] text-red-600">{error}</p>}
    </div>
  )
}
