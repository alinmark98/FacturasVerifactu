import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { motion, AnimatePresence } from 'framer-motion'
import { Plus, Search, Package, Pencil, Trash2, X } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import { productsApi, type CreateProductRequest, type UpdateProductRequest, type ProductSummary } from '../../api/products'
import { useAuthStore } from '../../store/authStore'
import { formatEuro } from '../../utils/formatters'

// ── VAT options (Spanish rates) ───────────────────────────────────────────────
const VAT_OPTIONS = [
  { value: 21,  label: '21% — General' },
  { value: 10,  label: '10% — Reducido' },
  { value: 4,   label: '4% — Superreducido' },
  { value: 0,   label: '0% — Exento' },
]

const UNIT_SUGGESTIONS = [
  'Unidad', 'Hora', 'Día', 'Mes', 'Servicio',
  'Kg', 'g', 'Litro', 'ml', 'm', 'm²', 'm³',
]

// ── Schemas ───────────────────────────────────────────────────────────────────
const productSchema = z.object({
  name:         z.string().min(1, 'El nombre es obligatorio').max(250),
  description:  z.string().max(500).optional(),
  sku:          z.string().max(100).optional(),
  unitPrice:    z.coerce.number().min(0, 'El precio no puede ser negativo'),
  unit:         z.string().min(1, 'Obligatorio').max(50),
  taxRate:      z.coerce.number().refine((v) => [0, 4, 10, 21].includes(v), 'IVA inválido'),
  discountRate: z.coerce.number().min(0).max(100).default(0),
})
type ProductFormValues = z.infer<typeof productSchema>

// ── Modal shell (same pattern as CounterpartyListPage) ───────────────────────
function ModalShell({
  title, onClose, children,
}: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <>
      <motion.div
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        className="fixed inset-0 z-40 bg-black/20 backdrop-blur-sm"
        onClick={onClose}
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 12 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none"
      >
        <div className="bg-white rounded-2xl shadow-xl border border-gray-100/80 w-full max-w-lg pointer-events-auto overflow-hidden max-h-[90vh] flex flex-col">
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-50 flex-shrink-0">
            <h2 className="text-[15px] font-semibold text-gray-900">{title}</h2>
            <button
              onClick={onClose}
              className="h-7 w-7 flex items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700 transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="overflow-y-auto flex-1">{children}</div>
        </div>
      </motion.div>
    </>
  )
}

// ── Product form (shared by create and edit) ──────────────────────────────────
function ProductForm({
  form,
  onSubmit,
  isPending,
  onCancel,
  submitLabel,
}: {
  form:        ReturnType<typeof useForm<ProductFormValues>>
  onSubmit:    (v: ProductFormValues) => void
  isPending:   boolean
  onCancel:    () => void
  submitLabel: string
}) {
  const { register, handleSubmit, formState: { errors }, setValue, watch } = form
  const selectedUnit = watch('unit')

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="p-6 space-y-5">
      {/* Name */}
      <Input
        label="Nombre del producto / servicio"
        placeholder="Ej: Consultoría web, Pack diseño, Silla ergonómica..."
        required
        error={errors.name?.message}
        {...register('name')}
      />

      {/* Description */}
      <div className="space-y-1.5">
        <label className="text-[13px] font-medium text-gray-700">
          Descripción <span className="text-gray-400 font-normal">(opcional)</span>
        </label>
        <textarea
          rows={2}
          placeholder="Descripción que aparecerá en la línea de factura/presupuesto"
          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all resize-none"
          {...register('description')}
        />
        <p className="text-[11px] text-gray-400">
          Si se deja vacía, se usará el nombre como descripción de línea.
        </p>
      </div>

      {/* SKU + Unit row */}
      <div className="grid grid-cols-2 gap-3">
        <Input
          label="Ref. / SKU"
          placeholder="P-001 (opcional)"
          hint="Código interno de referencia"
          error={errors.sku?.message}
          {...register('sku')}
        />
        <div className="space-y-1.5">
          <label className="text-[13px] font-medium text-gray-700">Unidad</label>
          <div className="relative">
            <input
              list="unit-suggestions"
              placeholder="Unidad"
              className="w-full h-10 px-3.5 rounded-lg border border-gray-200 bg-white text-sm text-gray-900 placeholder:text-gray-400 hover:border-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all"
              {...register('unit')}
            />
            <datalist id="unit-suggestions">
              {UNIT_SUGGESTIONS.map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
          </div>
          {errors.unit && <p className="text-[11px] text-red-600">{errors.unit.message}</p>}
        </div>
      </div>

      {/* Price + VAT row */}
      <div className="grid grid-cols-2 gap-3">
        <Input
          label="Precio sin IVA"
          type="number"
          step="0.0001"
          min="0"
          placeholder="0,00"
          suffix="€"
          required
          error={errors.unitPrice?.message}
          {...register('unitPrice')}
        />
        <div className="space-y-1.5">
          <label className="text-[13px] font-medium text-gray-700">
            Tipo de IVA <span className="text-red-500">*</span>
          </label>
          <select
            {...register('taxRate')}
            className="w-full h-10 px-3.5 rounded-lg border border-gray-200 bg-white text-sm text-gray-900 hover:border-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all"
          >
            {VAT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Discount */}
      <Input
        label="Descuento por defecto"
        type="number"
        step="0.01"
        min="0"
        max="100"
        placeholder="0"
        suffix="%"
        hint="Opcional — se puede modificar al añadir a una línea"
        error={errors.discountRate?.message}
        {...register('discountRate')}
      />

      {/* Actions */}
      <div className="flex justify-end gap-3 pt-2 border-t border-gray-50">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" loading={isPending}>
          {submitLabel}
        </Button>
      </div>
    </form>
  )
}

// ── Tax rate badge ────────────────────────────────────────────────────────────
function TaxBadge({ rate }: { rate: number }) {
  const color = rate === 21
    ? 'bg-blue-50 text-blue-700'
    : rate === 10
    ? 'bg-green-50 text-green-700'
    : rate === 4
    ? 'bg-yellow-50 text-yellow-700'
    : 'bg-gray-100 text-gray-500'

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${color}`}>
      {rate}% IVA
    </span>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function ProductsPage() {
  const queryClient = useQueryClient()
  const issuerId    = useAuthStore((s) => s.user?.tenantId ?? '')

  const [search, setSearch]         = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [editProduct, setEditProduct] = useState<ProductSummary | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ProductSummary | null>(null)

  // ── Data ──────────────────────────────────────────────────────────────────
  const { data: products = [], isLoading } = useQuery({
    queryKey:  ['products', 'list', issuerId, search],
    queryFn:   () => productsApi.list({ issuerId, search: search || undefined }),
    enabled:   !!issuerId,
    staleTime: 15_000,
  })

  // ── Mutations ─────────────────────────────────────────────────────────────
  const createMutation = useMutation({
    mutationFn: (payload: CreateProductRequest) => productsApi.create(payload),
    onSuccess:  () => {
      queryClient.invalidateQueries({ queryKey: ['products'] })
      setShowCreate(false)
      createForm.reset()
    },
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateProductRequest }) =>
      productsApi.update(id, payload),
    onSuccess:  () => {
      queryClient.invalidateQueries({ queryKey: ['products'] })
      setEditProduct(null)
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => productsApi.delete(id),
    onSuccess:  () => {
      queryClient.invalidateQueries({ queryKey: ['products'] })
      setDeleteTarget(null)
    },
  })

  // ── Create form ───────────────────────────────────────────────────────────
  const createForm = useForm<ProductFormValues>({
    resolver: zodResolver(productSchema),
    defaultValues: { unit: 'Unidad', taxRate: 21, discountRate: 0 },
  })

  const onCreateSubmit = (values: ProductFormValues) => {
    createMutation.mutate({
      issuerId,
      name:         values.name,
      description:  values.description  || undefined,
      sku:          values.sku          || undefined,
      unitPrice:    values.unitPrice,
      unit:         values.unit,
      taxType:      'IVA',
      taxRate:      values.taxRate,
      discountRate: values.discountRate ?? 0,
    })
  }

  // ── Edit form ─────────────────────────────────────────────────────────────
  const editForm = useForm<ProductFormValues>({ resolver: zodResolver(productSchema) })

  const openEdit = (p: ProductSummary) => {
    setEditProduct(p)
    editForm.reset({
      name:         p.name,
      description:  p.description  ?? '',
      sku:          p.sku          ?? '',
      unitPrice:    p.unitPrice,
      unit:         p.unit,
      taxRate:      p.taxRate,
      discountRate: p.discountRate,
    })
  }

  const onEditSubmit = (values: ProductFormValues) => {
    if (!editProduct) return
    updateMutation.mutate({
      id: editProduct.id,
      payload: {
        name:         values.name,
        description:  values.description || undefined,
        sku:          values.sku          || undefined,
        unitPrice:    values.unitPrice,
        unit:         values.unit,
        taxType:      'IVA',
        taxRate:      values.taxRate,
        discountRate: values.discountRate ?? 0,
      },
    })
  }

  return (
    <div>
      {/* Header */}
      <div className="flex items-start justify-between mb-8">
        <div>
          <h1 className="text-[28px] font-semibold tracking-tight text-gray-900">Productos</h1>
          <p className="text-[15px] text-gray-400 mt-1">
            {isLoading
              ? 'Cargando catálogo...'
              : products.length
              ? `${products.length} ${products.length === 1 ? 'producto' : 'productos'} en tu catálogo`
              : 'Tu catálogo de productos y servicios'}
          </p>
        </div>
        <Button onClick={() => setShowCreate(true)}>
          <Plus className="h-4 w-4" />
          Nuevo producto
        </Button>
      </div>

      {/* Search */}
      <div className="relative max-w-xs mb-6">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por nombre, ref. o descripción..."
          className="w-full h-9 pl-9 pr-4 rounded-xl border border-gray-200 bg-white text-[13.5px] placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all"
        />
      </div>

      {/* Hint banner */}
      {!isLoading && products.length > 0 && !search && (
        <div className="mb-4 flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-blue-50 border border-blue-100 text-[12px] text-blue-700">
          <Package className="h-4 w-4 flex-shrink-0" />
          <span>
            Al crear una línea en un presupuesto o factura, haz clic en{' '}
            <span className="inline-flex items-center gap-1 font-semibold">
              <Package className="h-3 w-3" /> el icono de catálogo
            </span>
            {' '}para seleccionar un producto y rellenar los datos automáticamente.
          </span>
        </div>
      )}

      {/* List */}
      {isLoading ? (
        <div className="card">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="flex items-center gap-4 px-6 py-4 border-b border-gray-50 last:border-0 animate-pulse">
              <div className="h-9 w-9 rounded-xl bg-gray-100 flex-shrink-0" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3 bg-gray-100 rounded-full w-40" />
                <div className="h-2.5 bg-gray-50 rounded-full w-24" />
              </div>
              <div className="h-4 bg-gray-100 rounded-full w-16" />
            </div>
          ))}
        </div>
      ) : !products.length ? (
        <div className="card flex flex-col items-center justify-center py-24 text-center">
          <div className="h-16 w-16 rounded-3xl bg-gray-50 flex items-center justify-center mb-5">
            <Package className="h-8 w-8 text-gray-200" />
          </div>
          <h3 className="text-[16px] font-semibold text-gray-900 mb-1.5">
            {search ? 'Sin resultados' : 'Tu catálogo está vacío'}
          </h3>
          <p className="text-[13.5px] text-gray-400 max-w-[240px] leading-relaxed mb-6">
            {search
              ? 'Prueba con otro nombre o referencia.'
              : 'Añade tus productos y servicios para reutilizarlos en presupuestos y facturas.'}
          </p>
          {!search && (
            <Button size="sm" onClick={() => setShowCreate(true)}>
              <Plus className="h-4 w-4" />
              Crear producto
            </Button>
          )}
        </div>
      ) : (
        <div className="card overflow-hidden">
          {/* Table header */}
          <div className="hidden sm:grid grid-cols-[1fr_100px_80px_80px_72px] gap-4 px-6 py-2.5 bg-gray-50/80 border-b border-gray-100 text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
            <span>Producto</span>
            <span className="text-right">Precio</span>
            <span className="text-right">IVA</span>
            <span className="text-right">Descuento</span>
            <span />
          </div>

          {products.map((p, i) => (
            <motion.div
              key={p.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: i * 0.025 }}
              className="group grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_100px_80px_80px_72px] gap-4 items-center px-6 py-4 hover:bg-gray-50/80 transition-colors border-b border-gray-50 last:border-0"
            >
              {/* Product info */}
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-9 w-9 rounded-xl bg-blue-50 flex items-center justify-center flex-shrink-0">
                  <Package className="h-[18px] w-[18px] text-blue-600" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-[13.5px] font-medium text-gray-900 truncate">{p.name}</p>
                    {p.sku && (
                      <span className="text-[10px] font-mono text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded flex-shrink-0">
                        {p.sku}
                      </span>
                    )}
                  </div>
                  {p.description
                    ? <p className="text-[12px] text-gray-400 truncate mt-0.5">{p.description}</p>
                    : <p className="text-[12px] text-gray-300 mt-0.5">{p.unit}</p>
                  }
                </div>
              </div>

              {/* Price */}
              <div className="flex items-center justify-end gap-0.5">
                <span className="text-[13.5px] font-semibold text-gray-900 tabular-nums">
                  {formatEuro(p.unitPrice)}
                </span>
                <span className="text-[11px] text-gray-400">/{p.unit}</span>
              </div>

              {/* Tax badge */}
              <div className="hidden sm:flex items-center justify-end">
                <TaxBadge rate={p.taxRate} />
              </div>

              {/* Discount */}
              <div className="hidden sm:flex items-center justify-end">
                {p.discountRate > 0
                  ? <span className="text-[13px] text-gray-600">{p.discountRate}%</span>
                  : <span className="text-[13px] text-gray-300">—</span>
                }
              </div>

              {/* Row actions */}
              <div className="flex items-center gap-1 justify-end opacity-0 group-hover:opacity-100 transition-opacity">
                <button
                  onClick={() => openEdit(p)}
                  title="Editar producto"
                  className="h-8 w-8 flex items-center justify-center rounded-lg text-gray-400 hover:bg-blue-50 hover:text-blue-600 transition-colors"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => setDeleteTarget(p)}
                  title="Eliminar producto"
                  className="h-8 w-8 flex items-center justify-center rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {/* ── Create modal ──────────────────────────────────────────────────────── */}
      <AnimatePresence>
        {showCreate && (
          <ModalShell title="Nuevo producto" onClose={() => setShowCreate(false)}>
            {createMutation.error && (
              <div className="mx-6 mt-4 text-[13px] text-red-600 bg-red-50 rounded-xl px-3.5 py-2.5">
                Error al guardar. Revisa los datos e inténtalo de nuevo.
              </div>
            )}
            <ProductForm
              form={createForm}
              onSubmit={onCreateSubmit}
              isPending={createMutation.isPending}
              onCancel={() => setShowCreate(false)}
              submitLabel="Guardar producto"
            />
          </ModalShell>
        )}
      </AnimatePresence>

      {/* ── Edit modal ────────────────────────────────────────────────────────── */}
      <AnimatePresence>
        {editProduct && (
          <ModalShell title="Editar producto" onClose={() => setEditProduct(null)}>
            {updateMutation.error && (
              <div className="mx-6 mt-4 text-[13px] text-red-600 bg-red-50 rounded-xl px-3.5 py-2.5">
                Error al guardar los cambios.
              </div>
            )}
            <ProductForm
              form={editForm}
              onSubmit={onEditSubmit}
              isPending={updateMutation.isPending}
              onCancel={() => setEditProduct(null)}
              submitLabel="Guardar cambios"
            />
          </ModalShell>
        )}
      </AnimatePresence>

      {/* ── Delete confirm ────────────────────────────────────────────────────── */}
      <ConfirmDialog
        open={!!deleteTarget}
        title="Eliminar producto"
        message={`¿Seguro que quieres eliminar "${deleteTarget?.name}"? Las facturas y presupuestos existentes no se verán afectados.`}
        confirmLabel="Eliminar"
        variant="danger"
        loading={deleteMutation.isPending}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}
