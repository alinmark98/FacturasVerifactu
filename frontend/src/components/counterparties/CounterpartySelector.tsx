import { useState, useRef } from 'react'
import { Search, Plus, Check } from 'lucide-react'
import { clsx } from 'clsx'
import { useQuery } from '@tanstack/react-query'
import { apiClient } from '../../api/client'
import { useNavigate } from 'react-router-dom'

interface Props {
  value?: string
  onChange: (id: string) => void
  error?: string
}

interface CounterpartySummary {
  id: string
  displayName: string
  nif: string
  city: string
}

export function CounterpartySelector({ value, onChange, error }: Props) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const { data } = useQuery({
    queryKey: ['counterparties', 'selector', search],
    queryFn: async (): Promise<CounterpartySummary[]> => {
      const { data } = await apiClient.get('/counterparties', {
        params: { search, pageSize: 8 },
      })
      return data.items
    },
    staleTime: 10_000,
  })

  const selected = data?.find((c) => c.id === value)

  return (
    <div className="relative">
      {/* Trigger */}
      <button
        type="button"
        onClick={() => { setOpen(true); setTimeout(() => inputRef.current?.focus(), 50) }}
        className={clsx(
          'w-full h-10 flex items-center justify-between px-3.5 rounded-lg border text-sm text-left transition-all duration-150',
          'hover:border-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400',
          error ? 'border-red-300' : 'border-gray-200',
          selected ? 'text-gray-900' : 'text-gray-400'
        )}
      >
        {selected ? (
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-medium truncate">{selected.displayName}</span>
            <span className="text-gray-400 text-xs flex-shrink-0">{selected.nif}</span>
          </div>
        ) : (
          'Seleccionar cliente...'
        )}
        <Search className="h-4 w-4 text-gray-400 flex-shrink-0 ml-2" />
      </button>

      {/* Dropdown */}
      {open && (
        <>
          {/* Backdrop */}
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />

          <div className="absolute top-full left-0 right-0 mt-1.5 z-20 bg-white rounded-xl border border-gray-200 shadow-lg overflow-hidden">
            {/* Search input */}
            <div className="p-2 border-b border-gray-100">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
                <input
                  ref={inputRef}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por nombre o NIF..."
                  className="w-full h-9 pl-8 pr-3 text-sm bg-gray-50 rounded-lg border-0 focus:outline-none focus:ring-0 placeholder:text-gray-400"
                />
              </div>
            </div>

            {/* Results */}
            <div className="max-h-56 overflow-y-auto py-1">
              {!data?.length ? (
                <div className="px-3 py-4 text-center">
                  <p className="text-sm text-gray-500">No se encontraron clientes.</p>
                  <button
                    type="button"
                    onClick={() => { setOpen(false); navigate('/counterparties') }}
                    className="mt-2 flex items-center gap-1.5 text-sm text-blue-600 font-medium hover:text-blue-700 mx-auto"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Crear nuevo cliente
                  </button>
                </div>
              ) : (
                data.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => { onChange(c.id); setOpen(false) }}
                    className={clsx(
                      'w-full flex items-center justify-between px-3 py-2.5 text-sm hover:bg-gray-50 transition-colors',
                      c.id === value && 'bg-blue-50'
                    )}
                  >
                    <div className="text-left min-w-0">
                      <p className="font-medium text-gray-900 truncate">{c.displayName}</p>
                      <p className="text-xs text-gray-400 mt-0.5">{c.nif} · {c.city}</p>
                    </div>
                    {c.id === value && <Check className="h-4 w-4 text-blue-600 flex-shrink-0" />}
                  </button>
                ))
              )}
            </div>

            {/* Footer: create new */}
            <div className="border-t border-gray-100 px-3 py-2">
              <button
                type="button"
                onClick={() => { setOpen(false); navigate('/counterparties') }}
                className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                Nuevo cliente
              </button>
            </div>
          </div>
        </>
      )}

      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  )
}
