import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Plus, Search, Users, X, Building2, Pencil, Trash2, FileText, ChevronLeft, ChevronRight, EyeOff } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import { customersApi, type CreateCustomerRequest, type UpdateCustomerRequest, type CustomerSummary } from '../../api/counterparties'
import { useAuthStore } from '../../store/authStore'
import { useDebounce } from '../../hooks/useDebounce'
import { taxIdSchema, optionalPostalCodeSchema, optionalPhoneSchema } from '../../utils/validators'

const PAGE_SIZE = 25

const createSchema = z.object({
  name:         z.string().min(1, 'Obligatorio').max(200, 'Máximo 200 caracteres'),
  tradeName:    z.string().optional(),
  taxId:        taxIdSchema,
  email:        z.string().email('Email no válido').optional().or(z.literal('')),
  phone:        optionalPhoneSchema,
  address:      z.string().optional(),
  city:         z.string().optional(),
  postalCode:   optionalPostalCodeSchema,
  provinceCode: z.string().optional(),
})

const editSchema = z.object({
  name:         z.string().min(1, 'Obligatorio').max(200, 'Máximo 200 caracteres'),
  tradeName:    z.string().optional(),
  email:        z.string().email('Email no válido').optional().or(z.literal('')),
  phone:        optionalPhoneSchema,
  address:      z.string().optional(),
  city:         z.string().optional(),
  postalCode:   optionalPostalCodeSchema,
  provinceCode: z.string().optional(),
})

type CreateFormValues = z.infer<typeof createSchema>
type EditFormValues   = z.infer<typeof editSchema>

// ── Modal shell ───────────────────────────────────────────────────────────────
function ModalShell({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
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
        <div className="bg-surface rounded-2xl shadow-xl border border-outline-variant/10 w-full max-w-md pointer-events-auto overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-outline-variant/5">
            <h2 className="text-[15px] font-semibold text-on-surface">{title}</h2>
            <button
              onClick={onClose}
              className="h-7 w-7 flex items-center justify-center rounded-lg text-on-surface-variant/60 hover:bg-surface-container hover:text-on-surface transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {children}
        </div>
      </motion.div>
    </>
  )
}

// ── Address fields shared by both forms ───────────────────────────────────────
function AddressFields({ register }: { register: any }) {
  return (
    <>
      <Input label="Dirección" placeholder="Calle Mayor, 1" {...register('address')} />
      <div className="grid grid-cols-3 sm:grid-cols-3 gap-3">
        <Input label="CP" placeholder="28001" {...register('postalCode')} />
        <Input label="Ciudad" placeholder="Madrid" {...register('city')} />
        <Input label="Provincia" placeholder="MA" {...register('provinceCode')} />
      </div>
    </>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function CounterpartyListPage() {
  const queryClient = useQueryClient()
  const issuerId    = useAuthStore((s) => s.user?.tenantId ?? '')
  const navigate    = useNavigate()

  const [search, setSearch]             = useState('')
  const debouncedSearch                 = useDebounce(search, 300)
  const [page, setPage]                 = useState(1)
  const [showCreate, setShowCreate]     = useState(false)
  const [editCustomer, setEditCustomer] = useState<CustomerSummary | null>(null)
  const [deleteTarget,    setDeleteTarget]    = useState<CustomerSummary | null>(null)
  const [anonymizeTarget, setAnonymizeTarget] = useState<CustomerSummary | null>(null)

  // ── Data ──────────────────────────────────────────────────────────────────
  const { data, isLoading } = useQuery({
    queryKey: ['customers', 'list', issuerId, debouncedSearch, page],
    queryFn:  () => customersApi.listPaged({ issuerId, search: debouncedSearch || undefined, page, pageSize: PAGE_SIZE }),
    enabled:  !!issuerId,
    staleTime: 15_000,
    placeholderData: (prev) => prev,
  })

  const customers   = data?.items      ?? []
  const totalCount  = data?.total      ?? 0
  const totalPages  = data?.totalPages ?? 1

  // ── Mutations ─────────────────────────────────────────────────────────────
  const createMutation = useMutation({
    mutationFn: (payload: CreateCustomerRequest) => customersApi.create(payload),
    onSuccess:  () => {
      queryClient.invalidateQueries({ queryKey: ['customers'] })
      setShowCreate(false)
      createForm.reset()
    },
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateCustomerRequest }) =>
      customersApi.update(id, payload),
    onSuccess:  () => {
      queryClient.invalidateQueries({ queryKey: ['customers'] })
      setEditCustomer(null)
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => customersApi.delete(id),
    onSuccess:  () => {
      queryClient.invalidateQueries({ queryKey: ['customers'] })
      setDeleteTarget(null)
    },
  })

  const anonymizeMutation = useMutation({
    mutationFn: (id: string) => customersApi.anonymize(id),
    onSuccess:  () => {
      queryClient.invalidateQueries({ queryKey: ['customers'] })
      setAnonymizeTarget(null)
      setEditCustomer(null)
    },
  })

  // ── Create form ───────────────────────────────────────────────────────────
  const createForm = useForm<CreateFormValues>({ resolver: zodResolver(createSchema) })

  const onCreateSubmit = (values: CreateFormValues) => {
    createMutation.mutate({
      issuerId,
      taxId:        values.taxId,
      name:         values.name,
      tradeName:    values.tradeName   || undefined,
      email:        values.email       || undefined,
      phone:        values.phone       || undefined,
      address:      values.address     || undefined,
      city:         values.city        || undefined,
      postalCode:   values.postalCode  || undefined,
      provinceCode: values.provinceCode || undefined,
      countryCode:  'ESP',
    })
  }

  // ── Edit form ─────────────────────────────────────────────────────────────
  const editForm = useForm<EditFormValues>({ resolver: zodResolver(editSchema) })

  const openEdit = (c: CustomerSummary) => {
    setEditCustomer(c)
    editForm.reset({
      name:         c.name,
      tradeName:    c.tradeName   ?? '',
      email:        c.email       ?? '',
      phone:        c.phone       ?? '',
      address:      c.address     ?? '',
      city:         c.city        ?? '',
      postalCode:   c.postalCode  ?? '',
      provinceCode: c.provinceCode ?? '',
    })
  }

  const onEditSubmit = (values: EditFormValues) => {
    if (!editCustomer) return
    updateMutation.mutate({
      id: editCustomer.id,
      payload: {
        name:         values.name,
        tradeName:    values.tradeName   || undefined,
        email:        values.email       || undefined,
        phone:        values.phone       || undefined,
        address:      values.address     || undefined,
        city:         values.city        || undefined,
        postalCode:   values.postalCode  || undefined,
        provinceCode: values.provinceCode || undefined,
      },
    })
  }

  return (
    <div>
      {/* Header */}
      <div className="mb-6 sm:mb-8">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-[2.75rem] font-semibold tracking-[-0.04em] leading-none text-on-surface">Clientes</h1>
            <p className="text-[13px] sm:text-[15px] text-on-surface-variant mt-1.5 sm:mt-2">
              {totalCount ? `${totalCount} clientes` : 'Tu libreta de contactos'}
            </p>
          </div>
          <button
            onClick={() => setShowCreate(true)}
            className="hidden sm:flex items-center gap-2 bg-primary text-white font-semibold px-5 py-2.5 rounded-full shadow-sm hover:brightness-110 transition-all text-sm shrink-0"
          >
            <Plus className="h-4 w-4" />
            Nuevo cliente
          </button>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="sm:hidden mt-3 w-full flex items-center justify-center gap-2 bg-primary text-white font-semibold h-11 rounded-full shadow-sm hover:brightness-110 transition-all text-sm"
        >
          <Plus className="h-4 w-4" />
          Nuevo cliente
        </button>
      </div>

      {/* Search */}
      <div className="relative w-full sm:max-w-sm mb-6">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-on-surface-variant" />
        <input
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1) }}
          placeholder="Buscar por nombre o NIF..."
          className="w-full h-10 pl-10 pr-4 rounded-xl border-none bg-surface-container-lowest text-[13.5px] text-on-surface placeholder:text-outline/50 focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all shadow-[0_2px_8px_rgba(0,0,0,0.04)]"
        />
      </div>

      {/* Table */}
      {isLoading ? (
        <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/5 overflow-hidden">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="border-b border-outline-variant/5 last:border-0 animate-pulse">
              {/* Desktop */}
              <div className="hidden sm:grid grid-cols-[2.5rem_1fr_8rem_1fr_7rem] items-center gap-4 px-5 py-4">
                <div className="h-9 w-9 rounded-xl bg-surface-container" />
                <div className="h-3 bg-surface-container rounded-full w-36" />
                <div className="h-3 bg-surface-container rounded-full w-20" />
                <div className="h-3 bg-surface-container rounded-full w-32" />
                <div className="h-3 bg-surface-container rounded-full w-16 ml-auto" />
              </div>
              {/* Mobile */}
              <div className="sm:hidden flex items-center gap-3 px-4 py-3.5">
                <div className="h-9 w-9 rounded-xl bg-surface-container flex-shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3 bg-surface-container rounded-full w-36" />
                  <div className="h-2.5 bg-surface-container rounded-full w-20" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : !customers.length ? (
        <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/5 flex flex-col items-center justify-center py-16 sm:py-24 text-center">
          <div className="h-16 w-16 rounded-3xl bg-surface-container flex items-center justify-center mb-5">
            <Users className="h-8 w-8 text-on-surface-variant/30" />
          </div>
          <h3 className="text-[16px] font-semibold text-on-surface mb-1.5">
            {search ? 'Sin resultados' : 'Aún no hay clientes'}
          </h3>
          <p className="text-[13.5px] text-on-surface-variant max-w-[200px] leading-relaxed mb-6">
            {search ? 'Prueba con otro nombre o NIF.' : 'Añade tu primer cliente para poder facturarle.'}
          </p>
          {!search && (
            <button
              onClick={() => setShowCreate(true)}
              className="flex items-center gap-2 bg-primary text-white font-semibold px-5 py-2.5 rounded-full text-sm hover:brightness-110 transition-all"
            >
              <Plus className="h-4 w-4" />
              Crear cliente
            </button>
          )}
        </div>
      ) : (
        <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/5 overflow-hidden">
          {/* Header */}
          <div className="hidden sm:grid grid-cols-[2.5rem_1fr_8rem_1fr_7rem] items-center gap-4 px-5 py-3 border-b border-outline-variant/10">
            <div />
            {['Cliente', 'NIF', 'Ciudad · Email', 'Acciones'].map((h) => (
              <span key={h} className="text-[0.6875rem] font-bold uppercase tracking-wider text-on-surface-variant last:text-right">
                {h}
              </span>
            ))}
          </div>

          {customers.map((c, i) => (
            <motion.div
              key={c.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: i * 0.03 }}
              className="group border-b border-outline-variant/5 last:border-0 hover:bg-surface-container-low transition-colors"
            >
              {/* Desktop row */}
              <div className="hidden sm:grid grid-cols-[2.5rem_1fr_8rem_1fr_7rem] items-center gap-4 px-5 py-3.5">
                <div className="h-9 w-9 rounded-xl bg-primary-fixed flex items-center justify-center flex-shrink-0">
                  <Building2 className="h-[18px] w-[18px] text-on-primary-fixed-variant" />
                </div>
                <div className="min-w-0">
                  <p className="text-[13.5px] font-medium text-on-surface truncate">{c.tradeName || c.name}</p>
                  {c.tradeName && <p className="text-[11.5px] text-on-surface-variant truncate">{c.name}</p>}
                </div>
                <span className="text-[12.5px] font-mono text-on-surface-variant">{c.taxId}</span>
                <div className="min-w-0">
                  {c.city  && <p className="text-[12.5px] text-on-surface-variant truncate">{c.city}</p>}
                  {c.email && <p className="text-[11.5px] text-on-surface-variant/70 truncate">{c.email}</p>}
                </div>
                <div className="flex items-center gap-1 justify-end opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={() => navigate(`/invoices/new?customerId=${c.id}`)}
                    title="Nueva factura"
                    className="h-8 w-8 flex items-center justify-center rounded-lg text-on-surface-variant hover:bg-primary-fixed hover:text-on-primary-fixed-variant transition-colors"
                  >
                    <FileText className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => openEdit(c)}
                    title="Editar"
                    className="h-8 w-8 flex items-center justify-center rounded-lg text-on-surface-variant hover:bg-primary-fixed hover:text-on-primary-fixed-variant transition-colors"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => setDeleteTarget(c)}
                    title="Eliminar"
                    className="h-8 w-8 flex items-center justify-center rounded-lg text-on-surface-variant hover:bg-error-container hover:text-on-error-container transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Mobile row */}
              <div className="sm:hidden flex items-center gap-3 px-4 py-3.5">
                <div className="h-9 w-9 rounded-xl bg-primary-fixed flex items-center justify-center flex-shrink-0">
                  <Building2 className="h-[18px] w-[18px] text-on-primary-fixed-variant" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[13.5px] font-medium text-on-surface truncate">{c.tradeName || c.name}</p>
                  <p className="text-[12px] text-on-surface-variant font-mono mt-0.5">{c.taxId}</p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={(e) => { e.stopPropagation(); navigate(`/invoices/new?customerId=${c.id}`) }}
                    title="Nueva factura"
                    className="h-8 w-8 flex items-center justify-center rounded-lg text-on-surface-variant hover:bg-primary-fixed hover:text-on-primary-fixed-variant transition-colors"
                  >
                    <FileText className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); openEdit(c) }}
                    title="Editar"
                    className="h-8 w-8 flex items-center justify-center rounded-lg text-on-surface-variant hover:bg-surface-container transition-colors"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); setDeleteTarget(c) }}
                    title="Eliminar"
                    className="h-8 w-8 flex items-center justify-center rounded-lg text-on-surface-variant hover:bg-error-container hover:text-on-error-container transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {totalPages > 1 && <div className="sm:hidden h-16" />}

      {/* Pagination */}
      <CustomerPagination
        page={page}
        totalPages={totalPages}
        totalCount={totalCount}
        pageSize={PAGE_SIZE}
        onPrev={() => setPage((p) => Math.max(1, p - 1))}
        onNext={() => setPage((p) => Math.min(totalPages, p + 1))}
      />

      {/* ── Create modal ────────────────────────────────────────────────────── */}
      <AnimatePresence>
        {showCreate && (
          <ModalShell title="Nuevo cliente" onClose={() => setShowCreate(false)}>
            <form onSubmit={createForm.handleSubmit(onCreateSubmit)} className="p-6 space-y-4">
              {createMutation.error && (
                <p className="text-[13px] text-red-600 bg-red-50 rounded-xl px-3.5 py-2.5">
                  Error al guardar. ¿Está el servidor activo?
                </p>
              )}
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="Razón social"
                  placeholder="Empresa S.L."
                  required
                  error={createForm.formState.errors.name?.message}
                  {...createForm.register('name')}
                />
                <Input
                  label="Nombre comercial"
                  placeholder="Empresa"
                  error={createForm.formState.errors.tradeName?.message}
                  {...createForm.register('tradeName')}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="NIF / CIF"
                  placeholder="B12345678"
                  required
                  error={createForm.formState.errors.taxId?.message}
                  {...createForm.register('taxId')}
                />
                <Input
                  label="Email"
                  type="email"
                  placeholder="info@empresa.es"
                  error={createForm.formState.errors.email?.message}
                  {...createForm.register('email')}
                />
              </div>
              <AddressFields register={createForm.register} />
              <div className="flex justify-end gap-3 pt-2">
                <Button type="button" variant="secondary" onClick={() => setShowCreate(false)}>
                  Cancelar
                </Button>
                <Button type="submit" loading={createMutation.isPending}>
                  Guardar cliente
                </Button>
              </div>
            </form>
          </ModalShell>
        )}
      </AnimatePresence>

      {/* ── Edit modal ──────────────────────────────────────────────────────── */}
      <AnimatePresence>
        {editCustomer && (
          <ModalShell title="Editar cliente" onClose={() => setEditCustomer(null)}>
            <form onSubmit={editForm.handleSubmit(onEditSubmit)} className="p-6 space-y-4">
              {updateMutation.error && (
                <p className="text-[13px] text-red-600 bg-red-50 rounded-xl px-3.5 py-2.5">
                  Error al guardar los cambios.
                </p>
              )}
              {/* taxId is read-only — fiscal identifier cannot be changed */}
              <div className="px-3.5 py-2.5 rounded-xl bg-surface-container border border-outline-variant/10">
                <p className="text-[11px] text-on-surface-variant/60 font-medium mb-0.5">NIF / CIF (no modificable)</p>
                <p className="text-[13.5px] font-mono text-on-surface">{editCustomer.taxId}</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="Razón social"
                  placeholder="Empresa S.L."
                  required
                  error={editForm.formState.errors.name?.message}
                  {...editForm.register('name')}
                />
                <Input
                  label="Nombre comercial"
                  placeholder="Empresa"
                  error={editForm.formState.errors.tradeName?.message}
                  {...editForm.register('tradeName')}
                />
              </div>
              <Input
                label="Email"
                type="email"
                placeholder="info@empresa.es"
                error={editForm.formState.errors.email?.message}
                {...editForm.register('email')}
              />
              <AddressFields register={editForm.register} />
              <div className="flex items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setAnonymizeTarget(editCustomer)}
                  className="flex items-center gap-1.5 text-[12px] text-on-surface-variant/60 hover:text-error transition-colors"
                  title="RGPD Art. 17 — Derecho al olvido"
                >
                  <EyeOff className="h-3.5 w-3.5" />
                  Anonimizar (RGPD)
                </button>
                <div className="flex gap-3">
                  <Button type="button" variant="secondary" onClick={() => setEditCustomer(null)}>
                    Cancelar
                  </Button>
                  <Button type="submit" loading={updateMutation.isPending}>
                    Guardar cambios
                  </Button>
                </div>
              </div>
            </form>
          </ModalShell>
        )}
      </AnimatePresence>

      {/* ── Delete confirm ──────────────────────────────────────────────────── */}
      <ConfirmDialog
        open={!!deleteTarget}
        title="Eliminar cliente"
        message={`¿Estás seguro de que quieres eliminar a "${deleteTarget?.tradeName || deleteTarget?.name}"? Esta acción no se puede deshacer.`}
        confirmLabel="Eliminar"
        variant="danger"
        loading={deleteMutation.isPending}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* ── Anonymize confirm (GDPR Art. 17) ───────────────────────────────── */}
      <ConfirmDialog
        open={!!anonymizeTarget}
        title="Anonimizar cliente (RGPD Art. 17)"
        message={`Todos los datos personales de "${anonymizeTarget?.tradeName || anonymizeTarget?.name}" (nombre, email, teléfono, dirección) serán reemplazados por valores anónimos. Las facturas asociadas se conservarán con referencia anónima.\n\nEsta acción es irreversible.`}
        confirmLabel="Anonimizar"
        variant="danger"
        loading={anonymizeMutation.isPending}
        onConfirm={() => anonymizeTarget && anonymizeMutation.mutate(anonymizeTarget.id)}
        onCancel={() => setAnonymizeTarget(null)}
      />
    </div>
  )
}

// ── Pagination ────────────────────────────────────────────────────────────────

function CustomerPagination({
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
