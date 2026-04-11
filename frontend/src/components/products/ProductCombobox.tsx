/**
 * ProductCombobox
 *
 * Drop-in replacement for the description <Input> in line-item rows.
 * Renders a normal text input with a subtle catalog icon on the right.
 * Clicking the icon opens a floating panel where the user can search
 * and pick a product from their catalog.
 *
 * When a product is selected:
 *  1. The description text is set to product.description ?? product.name
 *  2. onProductSelect fires so the parent can fill unitPrice, taxRate, discountRate
 *
 * The user can still type freely — the field is never "locked" to products.
 */
import { useState, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Search, Package } from 'lucide-react'
import { clsx } from 'clsx'
import { productsApi, type ProductSummary } from '../../api/products'
import { useAuthStore } from '../../store/authStore'
import { formatEuro } from '../../utils/formatters'

interface Props {
  value:            string
  onChange:         (val: string) => void
  onProductSelect:  (product: ProductSummary) => void
  error?:           string
  placeholder?:     string
}

export function ProductCombobox({
  value,
  onChange,
  onProductSelect,
  error,
  placeholder = 'Descripción del servicio',
}: Props) {
  const issuerId            = useAuthStore((s) => s.user?.tenantId ?? '')
  const [open, setOpen]     = useState(false)
  const [search, setSearch] = useState('')
  const searchRef           = useRef<HTMLInputElement>(null)

  const { data: products = [], isFetching } = useQuery({
    queryKey:  ['products', 'combobox', issuerId, search],
    queryFn:   () => productsApi.list({ issuerId, search: search || undefined }),
    enabled:   open && !!issuerId,
    staleTime: 30_000,
  })

  const handleOpen = () => {
    setOpen(true)
    // Focus the search input after the panel mounts
    setTimeout(() => searchRef.current?.focus(), 60)
  }

  const handleSelect = (product: ProductSummary) => {
    // Set the description text from the product
    onChange(product.description ?? product.name)
    // Fire callback so the parent can fill other line fields
    onProductSelect(product)
    setOpen(false)
    setSearch('')
  }

  return (
    <div className="relative w-full">
      {/* Description text input + catalog button */}
      <div className={clsx(
        'flex items-center h-12 rounded-xl border bg-surface-container-lowest transition-all',
        error ? 'border-error' : 'border-outline-variant/20',
        open  ? 'ring-2 ring-primary/20 border-primary' : 'focus-within:ring-2 focus-within:ring-primary/20 focus-within:border-primary',
      )}>
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 min-w-0 h-full px-3.5 bg-transparent text-[13px] text-on-surface placeholder:text-outline/50 outline-none"
        />
        {/* Catalog picker button */}
        <button
          type="button"
          onClick={handleOpen}
          title="Seleccionar producto del catálogo"
          className={clsx(
            'h-full w-10 flex items-center justify-center rounded-r-xl border-l transition-colors flex-shrink-0',
            'border-outline-variant/20 text-on-surface-variant/40 hover:text-primary hover:bg-primary/5',
          )}
          tabIndex={-1}
        >
          <Package className="h-4 w-4" />
        </button>
      </div>

      {error && <p className="mt-1 text-[11px] text-error px-0.5">{error}</p>}

      {/* Floating product picker panel */}
      {open && (
        <>
          {/* Click-away backdrop */}
          <div
            className="fixed inset-0 z-30"
            onClick={() => { setOpen(false); setSearch('') }}
          />

          <div className="absolute top-full left-0 right-0 mt-1.5 z-40 bg-white rounded-xl border border-gray-200 shadow-lg overflow-hidden">
            {/* Search */}
            <div className="p-2 border-b border-gray-100">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
                <input
                  ref={searchRef}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar producto por nombre o ref..."
                  className="w-full h-9 pl-8 pr-3 text-sm bg-gray-50 rounded-lg border-0 focus:outline-none focus:ring-0 placeholder:text-gray-400"
                />
              </div>
            </div>

            {/* Results */}
            <div className="max-h-64 overflow-y-auto">
              {isFetching && !products.length ? (
                <div className="px-3 py-4 space-y-2">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="flex items-center gap-3 animate-pulse">
                      <div className="h-8 w-8 rounded-lg bg-gray-100 flex-shrink-0" />
                      <div className="flex-1 space-y-1.5">
                        <div className="h-2.5 bg-gray-100 rounded-full w-32" />
                        <div className="h-2 bg-gray-50 rounded-full w-20" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : !products.length ? (
                <div className="px-4 py-6 text-center">
                  <Package className="h-8 w-8 text-gray-200 mx-auto mb-2" />
                  <p className="text-sm text-gray-500 mb-1">
                    {search ? 'No hay productos que coincidan' : 'Tu catálogo está vacío'}
                  </p>
                  <p className="text-xs text-gray-400">
                    Añade productos en{' '}
                    <a
                      href="/products"
                      className="text-blue-600 font-medium hover:underline"
                      onClick={(e) => { e.stopPropagation(); setOpen(false) }}
                    >
                      Productos
                    </a>
                  </p>
                </div>
              ) : (
                <div className="py-1">
                  {products.map((product) => (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => handleSelect(product)}
                      className="w-full flex items-center gap-3 px-3 py-2.5 hover:bg-gray-50 transition-colors text-left"
                    >
                      {/* Product icon */}
                      <div className="h-8 w-8 rounded-lg bg-blue-50 flex items-center justify-center flex-shrink-0">
                        <Package className="h-4 w-4 text-blue-600" />
                      </div>

                      {/* Product info */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-[13px] font-medium text-gray-900 truncate">
                            {product.name}
                          </p>
                          {product.sku && (
                            <span className="text-[10px] font-mono text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded flex-shrink-0">
                              {product.sku}
                            </span>
                          )}
                        </div>
                        {product.description && (
                          <p className="text-[11px] text-gray-400 truncate mt-0.5">
                            {product.description}
                          </p>
                        )}
                      </div>

                      {/* Price + tax */}
                      <div className="text-right flex-shrink-0">
                        <p className="text-[13px] font-semibold text-gray-900 tabular-nums">
                          {formatEuro(product.unitPrice)}
                        </p>
                        <p className="text-[10px] text-gray-400 mt-0.5">
                          {product.unit} · {product.taxRate}% {product.taxType}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Footer hint */}
            <div className="border-t border-gray-100 px-3 py-2">
              <p className="text-[11px] text-gray-400">
                Seleccionar un producto rellena precio e impuestos automáticamente
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
