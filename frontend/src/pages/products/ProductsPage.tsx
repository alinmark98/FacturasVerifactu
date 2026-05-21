import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { motion, AnimatePresence } from 'framer-motion'
import { Plus, Search, Package, Pencil, Trash2, X, ChevronLeft, ChevronRight } from 'lucide-react'

const PAGE_SIZE = 25
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import { productsApi, type CreateProductRequest, type UpdateProductRequest, type ProductSummary } from '../../api/products'
import { useAuthStore } from '../../store/authStore'
import { formatEuro } from '../../utils/formatters'
import { useDebounce } from '../../hooks/useDebounce'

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
        <div className="bg-surface rounded-2xl shadow-xl border border-outline-variant/10 w-full max-w-lg pointer-events-auto overflow-hidden max-h-[90vh] flex flex-col">
          <div className="flex items-center justify-between px-6 py-4 border-b border-outline-variant/5 flex-shrink-0">
            <h2 className="text-[15px] font-semibold text-on-surface">{title}</h2>
            <button
              onClick={onClose}
              className="h-7 w-7 flex items-center justify-center rounded-lg text-on-surface-variant/60 hover:bg-surface-container hover:text-on-surface transition-colors"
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
        <label className="text-[13px] font-medium text-on-surface-variant">
          Descripción <span className="text-on-surface-variant/50 font-normal">(opcional)</span>
        </label>
        <textarea
          rows={2}
          placeholder="Descripción que aparecerá en la línea de factura/presupuesto"
          className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant/20 bg-surface text-[13px] text-on-surface placeholder:text-outline/50 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all resize-none"
          {...register('description')}
        />
        <p className="text-[11px] text-on-surface-variant/60">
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
          <label className="text-[13px] font-medium text-on-surface-variant">Unidad</label>
          <div className="relative">
            <input
              list="unit-suggestions"
              placeholder="Unidad"
              className="w-full h-10 px-3.5 rounded-lg border border-outline-variant/20 bg-surface text-[13px] text-on-surface placeholder:text-outline/50 hover:border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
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
          <label className="text-[13px] font-medium text-on-surface-variant">
            Tipo de IVA <span className="text-red-500">*</span>
          </label>
          <select
            {...register('taxRate')}
            className="w-full h-10 px-3.5 rounded-lg border border-outline-variant/20 bg-surface text-[13px] text-on-surface hover:border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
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

  const [search, setSearch]             = useState('')
  const debouncedSearch                 = useDebounce(search, 300)
  const [page, setPage]                 = useState(1)
  const [showCreate, setShowCreate]     = useState(false)
  const [editProduct, setEditProduct]   = useState<ProductSummary | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ProductSummary | null>(null)

  // ── Data ──────────────────────────────────────────────────────────────────
  const { data, isLoading } = useQuery({
    queryKey:  ['products', 'list', issuerId, debouncedSearch, page],
    queryFn:   () => productsApi.listPaged({ issuerId, search: debouncedSearch || undefined, page, pageSize: PAGE_SIZE }),
    enabled:   !!issuerId,
    staleTime: 15_000,
    placeholderData: (prev) => prev,
  })

  const products   = data?.items      ?? []
  const totalCount = data?.total      ?? 0
  const totalPages = data?.totalPages ?? 1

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
      <div className="mb-6 sm:mb-8">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-[2.75rem] font-semibold tracking-[-0.04em] leading-none text-on-surface">Productos</h1>
            <p className="text-[13px] sm:text-[15px] text-on-surface-variant mt-1.5 sm:mt-2">
              {isLoading
                ? 'Cargando catálogo...'
                : products.length
                ? `${totalCount} ${totalCount === 1 ? 'producto' : 'productos'} en tu catálogo`
                : 'Tu catálogo de productos y servicios'}
            </p>
          </div>
          <button
            onClick={() => setShowCreate(true)}
            className="hidden sm:flex items-center gap-2 bg-primary text-white font-semibold px-5 py-2.5 rounded-full shadow-sm hover:brightness-110 transition-all text-sm shrink-0"
          >
            <Plus className="h-4 w-4" />
            Nuevo producto
          </button>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="sm:hidden mt-3 w-full flex items-center justify-center gap-2 bg-primary text-white font-semibold h-11 rounded-full shadow-sm hover:brightness-110 transition-all text-sm"
        >
          <Plus className="h-4 w-4" />
          Nuevo producto
        </button>
      </div>

      {/* Search */}
      <div className="relative w-full sm:max-w-sm mb-6">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-on-surface-variant" />
        <input
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1) }}
          placeholder="Buscar por nombre, ref. o descripción..."
          className="w-full h-10 pl-10 pr-4 rounded-xl border-none bg-surface-container-lowest text-[13.5px] text-on-surface placeholder:text-outline/50 focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all shadow-[0_2px_8px_rgba(0,0,0,0.04)]"
        />
      </div>

      {/* Hint banner */}
      {!isLoading && products.length > 0 && !debouncedSearch && (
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
        <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/5">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="flex items-center gap-4 px-6 py-4 border-b border-outline-variant/5 last:border-0 animate-pulse">
              <div className="h-9 w-9 rounded-xl bg-surface-container flex-shrink-0" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3 bg-surface-container rounded-full w-40" />
                <div className="h-2.5 bg-surface-container rounded-full w-24" />
              </div>
              <div className="h-4 bg-surface-container rounded-full w-16" />
            </div>
          ))}
        </div>
      ) : !products.length ? (
        <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/5 flex flex-col items-center justify-center py-16 sm:py-24 text-center">
          <div className="h-16 w-16 rounded-3xl bg-surface-container flex items-center justify-center mb-5">
            <Package className="h-8 w-8 text-on-surface-variant/30" />
          </div>
          <h3 className="text-[16px] font-semibold text-on-surface mb-1.5">
            {search ? 'Sin resultados' : 'Tu catálogo está vacío'}
          </h3>
          <p className="text-[13.5px] text-on-surface-variant max-w-[240px] leading-relaxed mb-6">
            {debouncedSearch
              ? 'Prueba con otro nombre o referencia.'
              : 'Añade tus productos y servicios para reutilizarlos en presupuestos y facturas.'}
          </p>
          {!debouncedSearch && (
            <button
              onClick={() => setShowCreate(true)}
              className="flex items-center gap-2 bg-primary text-white font-semibold px-5 py-2.5 rounded-full text-sm hover:brightness-110 transition-all"
            >
              <Plus className="h-4 w-4" />
              Crear producto
            </button>
          )}
        </div>
      ) : (
        <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/5 overflow-hidden">
          {/* Table header */}
          <div className="hidden sm:grid grid-cols-[1fr_100px_80px_80px_72px] gap-4 px-6 py-2.5 bg-surface-container/40 border-b border-outline-variant/10 text-[11px] font-semibold text-on-surface-variant uppercase tracking-wider">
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
              className="group grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_100px_80px_80px_72px] gap-4 items-center px-6 py-4 hover:bg-surface-container-low transition-colors border-b border-outline-variant/5 last:border-0"
            >
              {/* Product info */}
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-9 w-9 rounded-xl bg-primary-fixed flex items-center justify-center flex-shrink-0">
                  <Package className="h-[18px] w-[18px] text-on-primary-fixed-variant" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-[13.5px] font-medium text-on-surface truncate">{p.name}</p>
                    {p.sku && (
                      <span className="text-[10px] font-mono text-on-surface-variant bg-surface-container px-1.5 py-0.5 rounded flex-shrink-0">
                        {p.sku}
                      </span>
                    )}
                  </div>
                  {p.description
                    ? <p className="text-[12px] text-on-surface-variant truncate mt-0.5">{p.description}</p>
                    : <p className="text-[12px] text-on-surface-variant/50 mt-0.5">{p.unit}</p>
                  }
                </div>
              </div>

              {/* Price */}
              <div className="flex items-center justify-end gap-0.5">
                <span className="text-[13.5px] font-semibold text-on-surface tabular-nums">
                  {formatEuro(p.unitPrice)}
                </span>
                <span className="text-[11px] text-on-surface-variant">/{p.unit}</span>
              </div>

              {/* Tax badge */}
              <div className="hidden sm:flex items-center justify-end">
                <TaxBadge rate={p.taxRate} />
              </div>

              {/* Discount */}
              <div className="hidden sm:flex items-center justify-end">
                {p.discountRate > 0
                  ? <span className="text-[13px] text-on-surface-variant">{p.discountRate}%</span>
                  : <span className="text-[13px] text-on-surface-variant/30">—</span>
                }
              </div>

              {/* Row actions */}
              <div className="flex items-center gap-1 justify-end opacity-0 group-hover:opacity-100 transition-opacity">
                <button
                  onClick={() => openEdit(p)}
                  title="Editar producto"
                  className="h-8 w-8 flex items-center justify-center rounded-lg text-on-surface-variant hover:bg-primary-fixed hover:text-on-primary-fixed-variant transition-colors"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => setDeleteTarget(p)}
                  title="Eliminar producto"
                  className="h-8 w-8 flex items-center justify-center rounded-lg text-on-surface-variant hover:bg-error-container hover:text-on-error-container transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {totalPages > 1 && <div className="sm:hidden h-16" />}

      {/* Pagination */}
      <ProductPagination
        page={page}
        totalPages={totalPages}
        totalCount={totalCount}
        pageSize={PAGE_SIZE}
        onPrev={() => setPage((p) => Math.max(1, p - 1))}
        onNext={() => setPage((p) => Math.min(totalPages, p + 1))}
      />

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

// ── Pagination ────────────────────────────────────────────────────────────────

function ProductPagination({
  page, totalPages, totalCount, pageSize, onPrev, onNext,
}: {
  page: number; totalPages: number; totalCount: number
  pageSize: number; onPrev: () => void; onNext: () => void
}) {
  if (!Number.isFinite(totalPages) || totalPages <= 1) return null
  const from = Math.min((page - 1) * pageSize + 1, totalCount)
  const to   = Math.min(page * pageSize, totalCount)
  return (
    <>
      {/* Desktop */}
      <div className="hidden sm:flex items-center justify-between mt-4 text-[13px] text-on-surface-variant">
        <span>Mostrando {from}–{to} de {totalCount}</span>
        <div className="flex items-center gap-1">
          <button onClick={onPrev} disabled={page <= 1}
            className="flex items-center gap-1 px-3 py-1.5 rounded-xl hover:bg-surface-container transition-colors disabled:opacity-30 disabled:cursor-not-allowed font-medium">
            <ChevronLeft className="h-4 w-4" /> Anterior
          </button>
          <span className="px-3 py-1.5 rounded-xl bg-surface-container font-semibold text-on-surface text-[12px]">
            {page} / {totalPages}
          </span>
          <button onClick={onNext} disabled={page >= totalPages}
            className="flex items-center gap-1 px-3 py-1.5 rounded-xl hover:bg-surface-container transition-colors disabled:opacity-30 disabled:cursor-not-allowed font-medium">
            Siguiente <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Mobile — fixed above bottom nav */}
      <div
        className="sm:hidden fixed inset-x-0 z-30 flex items-center justify-between px-4 py-2 bg-white/90 backdrop-blur-xl border-t border-slate-200/60"
        style={{ bottom: 'calc(4rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <button onClick={onPrev} disabled={page <= 1}
          className="flex items-center gap-1.5 h-9 px-4 rounded-xl bg-surface-container text-[13px] font-semibold text-on-surface disabled:opacity-30 disabled:cursor-not-allowed transition-colors">
          <ChevronLeft className="h-4 w-4" /> Anterior
        </button>
        <span className="text-[12px] font-semibold text-on-surface-variant">{page} / {totalPages}</span>
        <button onClick={onNext} disabled={page >= totalPages}
          className="flex items-center gap-1.5 h-9 px-4 rounded-xl bg-surface-container text-[13px] font-semibold text-on-surface disabled:opacity-30 disabled:cursor-not-allowed transition-colors">
          Siguiente <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </>
  )
}
