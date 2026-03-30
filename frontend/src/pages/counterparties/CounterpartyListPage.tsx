import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { motion, AnimatePresence } from 'framer-motion'
import { Plus, Search, Users, X, Building2, Pencil, Trash2 } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import { customersApi, type CreateCustomerRequest, type UpdateCustomerRequest, type CustomerSummary } from '../../api/counterparties'
import { useAuthStore } from '../../store/authStore'

const createSchema = z.object({
  name:         z.string().min(1, 'Obligatorio'),
  tradeName:    z.string().optional(),
  taxId:        z.string().min(9, 'NIF/CIF debe tener 9 caracteres').max(9),
  email:        z.string().email('Email no válido').optional().or(z.literal('')),
  phone:        z.string().optional(),
  address:      z.string().optional(),
  city:         z.string().optional(),
  postalCode:   z.string().optional(),
  provinceCode: z.string().optional(),
})

const editSchema = z.object({
  name:         z.string().min(1, 'Obligatorio'),
  tradeName:    z.string().optional(),
  email:        z.string().email('Email no válido').optional().or(z.literal('')),
  phone:        z.string().optional(),
  address:      z.string().optional(),
  city:         z.string().optional(),
  postalCode:   z.string().optional(),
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
        <div className="bg-white rounded-2xl shadow-xl border border-gray-100/80 w-full max-w-md pointer-events-auto overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-50">
            <h2 className="text-[15px] font-semibold text-gray-900">{title}</h2>
            <button
              onClick={onClose}
              className="h-7 w-7 flex items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700 transition-colors"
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
      <div className="grid grid-cols-3 gap-3">
        <Input label="CP" placeholder="28001" {...register('postalCode')} />
        <Input label="Ciudad" placeholder="Madrid" {...register('city')} />
        <Input label="Provincia (cód.)" placeholder="MA" {...register('provinceCode')} />
      </div>
    </>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function CounterpartyListPage() {
  const queryClient = useQueryClient()
  const issuerId    = useAuthStore((s) => s.user?.tenantId ?? '')

  const [search, setSearch]       = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [editCustomer, setEditCustomer] = useState<CustomerSummary | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<CustomerSummary | null>(null)

  // ── Data ──────────────────────────────────────────────────────────────────
  const { data: customers = [], isLoading } = useQuery({
    queryKey: ['customers', 'list', issuerId, search],
    queryFn:  () => customersApi.list({ issuerId, search: search || undefined }),
    enabled:  !!issuerId,
    staleTime: 15_000,
  })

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
      <div className="flex items-start justify-between mb-8">
        <div>
          <h1 className="text-[28px] font-semibold tracking-tight text-gray-900">Clientes</h1>
          <p className="text-[15px] text-gray-400 mt-1">
            {customers.length ? `${customers.length} clientes` : 'Tu libreta de contactos'}
          </p>
        </div>
        <Button onClick={() => setShowCreate(true)}>
          <Plus className="h-4 w-4" />
          Nuevo cliente
        </Button>
      </div>

      {/* Search */}
      <div className="relative max-w-xs mb-6">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por nombre o NIF..."
          className="w-full h-9 pl-9 pr-4 rounded-xl border border-gray-200 bg-white text-[13.5px] placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all"
        />
      </div>

      {/* List */}
      {isLoading ? (
        <div className="card">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="flex items-center gap-4 px-6 py-4 border-b border-gray-50 last:border-0 animate-pulse">
              <div className="h-9 w-9 rounded-xl bg-gray-100 flex-shrink-0" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3 bg-gray-100 rounded-full w-32" />
                <div className="h-2.5 bg-gray-50 rounded-full w-20" />
              </div>
            </div>
          ))}
        </div>
      ) : !customers.length ? (
        <div className="card flex flex-col items-center justify-center py-24 text-center">
          <div className="h-16 w-16 rounded-3xl bg-gray-50 flex items-center justify-center mb-5">
            <Users className="h-8 w-8 text-gray-200" />
          </div>
          <h3 className="text-[16px] font-semibold text-gray-900 mb-1.5">
            {search ? 'Sin resultados' : 'Aún no hay clientes'}
          </h3>
          <p className="text-[13.5px] text-gray-400 max-w-[200px] leading-relaxed mb-6">
            {search ? 'Prueba con otro nombre o NIF.' : 'Añade tu primer cliente para poder facturarle.'}
          </p>
          {!search && (
            <Button size="sm" onClick={() => setShowCreate(true)}>
              <Plus className="h-4 w-4" />
              Crear cliente
            </Button>
          )}
        </div>
      ) : (
        <div className="card overflow-hidden">
          {customers.map((c, i) => (
            <motion.div
              key={c.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: i * 0.03 }}
              className="group flex items-center gap-4 px-6 py-4 hover:bg-gray-50/80 transition-colors border-b border-gray-50 last:border-0"
            >
              <div className="h-9 w-9 rounded-xl bg-blue-50 flex items-center justify-center flex-shrink-0">
                <Building2 className="h-[18px] w-[18px] text-blue-600" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[13.5px] font-medium text-gray-900 truncate">
                  {c.tradeName || c.name}
                </p>
                <p className="text-[12px] text-gray-400 mt-0.5 font-mono">{c.taxId}</p>
              </div>
              <div className="text-right flex-shrink-0 mr-2">
                {c.city  && <p className="text-[12px] text-gray-500">{c.city}</p>}
                {c.email && <p className="text-[12px] text-gray-400 mt-0.5">{c.email}</p>}
              </div>
              {/* Row actions — visible on hover */}
              <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                <button
                  onClick={() => openEdit(c)}
                  title="Editar cliente"
                  className="h-8 w-8 flex items-center justify-center rounded-lg text-gray-400 hover:bg-blue-50 hover:text-blue-600 transition-colors"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => setDeleteTarget(c)}
                  title="Eliminar cliente"
                  className="h-8 w-8 flex items-center justify-center rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </motion.div>
          ))}
        </div>
      )}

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
              <div className="px-3.5 py-2.5 rounded-xl bg-gray-50 border border-gray-100">
                <p className="text-[11px] text-gray-400 font-medium mb-0.5">NIF / CIF (no modificable)</p>
                <p className="text-[13.5px] font-mono text-gray-700">{editCustomer.taxId}</p>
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
              <div className="flex justify-end gap-3 pt-2">
                <Button type="button" variant="secondary" onClick={() => setEditCustomer(null)}>
                  Cancelar
                </Button>
                <Button type="submit" loading={updateMutation.isPending}>
                  Guardar cambios
                </Button>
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
    </div>
  )
}
