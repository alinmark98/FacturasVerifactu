import { useState, useEffect, useCallback, useMemo } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useForm, useFieldArray, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { motion, AnimatePresence } from 'framer-motion'
import { Trash2, CheckCircle2, FileText, X, AlertTriangle, Loader2 } from 'lucide-react'
import { Icon } from '../../components/ui/Icon'
import { Input } from '../../components/ui/Input'
import { Button } from '../../components/ui/Button'
import { CounterpartySelector } from '../../components/counterparties/CounterpartySelector'
import { ProductCombobox } from '../../components/products/ProductCombobox'
import { InvoiceReferenceSelector } from '../../components/invoices/InvoiceReferenceSelector'
import { useCreateInvoice } from '../../hooks/useInvoices'
import { invoicesApi } from '../../api/invoices'
import { useAuthStore } from '../../store/authStore'
import { formatEuro, formatDate } from '../../utils/formatters'
import { isPlanUpgradeError, planErrorMessage } from '../../utils/planGate'
import PlanUpgradeBanner from '../../components/ui/PlanUpgradeBanner'
import type { TaxType, InvoiceSummary } from '../../types/invoice.types'

function rateToTaxType(_rate: number): TaxType { return 'IVA' }

// ── Invoice type options ──────────────────────────────────────────────────────

type InvoiceCategory = 'standard' | 'simplified' | 'rectifying'

const CATEGORY_OPTIONS: { value: InvoiceCategory; label: string; description: string }[] = [
  { value: 'standard',   label: 'Estándar',      description: 'Factura completa (F1)' },
  { value: 'simplified', label: 'Simplificada',  description: 'Para operaciones ≤ 400 € (F2)' },
  { value: 'rectifying', label: 'Rectificativa', description: 'Corrige una factura emitida' },
]

const RECTIFY_TYPE_OPTIONS: { value: string; label: string; hint: string }[] = [
  { value: 'R1', label: 'Error en la factura',        hint: 'Datos incorrectos, NIF erróneo, importe equivocado...' },
  { value: 'R2', label: 'Cliente en concurso',         hint: 'Deudor declarado en concurso de acreedores (Art. 80.1)' },
  { value: 'R3', label: 'Impago incobrable',           hint: 'Crédito total o parcialmente incobrable (Art. 80.2)' },
  { value: 'R4', label: 'Corrección de simplificada',  hint: 'Sustitución o corrección de una factura simplificada' },
]

// ── Zod schema ────────────────────────────────────────────────────────────────

const lineSchema = z.object({
  description:  z.string().min(1, 'Obligatorio'),
  quantity:     z.coerce.number().positive('Cantidad > 0'),
  unitPrice:    z.coerce.number().min(0),
  vatRate:      z.coerce.number().refine((v) => [0, 4, 10, 21].includes(v), 'IVA inválido'),
  discountRate: z.coerce.number().min(0).max(100).default(0),
})

const schema = z.object({
  // customerId is required for standard/simplified; for rectifying it is set
  // programmatically from the original invoice and validated via the disabled
  // submit button guard (isRectifying && !originalInvoice).
  customerId:          z.string().optional(),
  seriesCode:          z.string().min(1, 'Obligatorio').max(10),
  category:            z.enum(['standard', 'simplified', 'rectifying']),
  rectifyType:         z.string().optional(),
  rectificationMethod: z.enum(['Substitution', 'Differences']).default('Substitution'),
  issueDate:           z.string().min(1, 'Obligatorio'),
  notes:               z.string().optional(),
  rectificationReason: z.string().optional(),
  lines:               z.array(lineSchema).min(1),
}).superRefine((data, ctx) => {
  // Customer required only for non-rectifying invoices
  if (data.category !== 'rectifying') {
    const valid = !!data.customerId && z.string().uuid().safeParse(data.customerId).success
    if (!valid) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Selecciona un cliente',
        path: ['customerId'],
      })
    }
  }
  if (data.category === 'rectifying' && !data.rectificationReason?.trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Indica el motivo de la rectificación',
      path: ['rectificationReason'],
    })
  }
})

type FormValues = z.infer<typeof schema>

const VAT_OPTIONS = [
  { value: 21, label: '21%' },
  { value: 10, label: '10%' },
  { value: 4,  label: '4%'  },
  { value: 0,  label: '0% (exento)' },
]

function categoryToInvoiceType(category: InvoiceCategory, rectifyType?: string): string {
  if (category === 'simplified') return 'F2'
  if (category === 'rectifying') return rectifyType ?? 'R1'
  return 'F1'
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function InvoiceCreatePage() {
  const navigate        = useNavigate()
  const [searchParams]  = useSearchParams()
  const rectifyId       = searchParams.get('rectify')    // invoice ID to rectify, if any
  const presetCustomerId = searchParams.get('customerId') // pre-select customer from client list
  const createInvoice   = useCreateInvoice()
  const issuerId        = useAuthStore((s) => s.user?.tenantId ?? '')
  const [createdId, setCreatedId] = useState<string | null>(null)

  // The full InvoiceSummary of the invoice being rectified
  const [originalInvoice, setOriginalInvoice] = useState<InvoiceSummary | null>(null)
  // Whether we're loading the original invoice detail (for line pre-fill)
  const [loadingOriginal, setLoadingOriginal] = useState(false)

  const [step, setStep] = useState<1 | 2>(1)

  const { register, control, handleSubmit, watch, setValue, trigger, formState: { errors } } =
    useForm<FormValues>({
      resolver: zodResolver(schema),
      defaultValues: {
        seriesCode:          rectifyId ? 'R' : 'F',
        category:            rectifyId ? 'rectifying' : 'standard',
        rectifyType:         'R1',
        rectificationMethod: 'Substitution',
        issueDate:           new Date().toISOString().split('T')[0],
        lines: [{ description: '', quantity: 1, unitPrice: 0, vatRate: 21, discountRate: 0 }],
      },
    })

  const { fields, append, remove } = useFieldArray({ control, name: 'lines' })
  const lines      = watch('lines')
  const seriesCode = watch('seriesCode')
  const category   = watch('category')
  const rectifyType = watch('rectifyType')
  const issueDate  = watch('issueDate')

  const issueDateWarning = useMemo(() => {
    if (!issueDate) return null
    const d = new Date(issueDate)
    if (isNaN(d.getTime())) return null
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const diffDays = Math.floor((today.getTime() - d.getTime()) / 86_400_000)
    if (diffDays > 30) return `La fecha es de hace ${diffDays} días. Comprueba que el período de facturación es correcto.`
    if (diffDays < 0)  return 'La fecha de emisión es posterior a hoy.'
    return null
  }, [issueDate])

  const isRectifying = category === 'rectifying'

  // Auto-load invoice when arriving from ?rectify=<id>
  useEffect(() => {
    if (!rectifyId) return
    invoicesApi.getById(rectifyId).then((detail) => {
      // Build a minimal InvoiceSummary from InvoiceDetail
      const summary: InvoiceSummary = {
        id:               detail.id,
        invoiceNumber:    detail.invoiceNumber,
        seriesCode:       detail.seriesCode,
        invoiceType:      detail.invoiceType,
        status:           detail.status,
        issueDate:        detail.issueDate,
        totalAmount:      detail.totalAmount,
        totalTaxableBase: detail.totalTaxableBase,
        totalTaxAmount:   detail.totalTaxAmount,
        currencyCode:     detail.currencyCode,
        createdAt:        detail.createdAt,
        customerName:     detail.customerName,
        customerTaxId:    detail.customerTaxId,
      }
      setOriginalInvoice(summary)
      setValue('customerId', detail.customerId)
      setValue('lines', detail.lines.map((l) => ({
        description:  l.description,
        quantity:     l.quantity,
        unitPrice:    l.unitPriceWithoutTax,
        vatRate:      l.taxRate,
        discountRate: l.discountRate,
      })))
    }).catch(() => { /* silently ignore — user can select manually */ })
  }, [rectifyId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Pre-select customer when arriving from /counterparties via ?customerId=<id>
  useEffect(() => {
    if (presetCustomerId && !rectifyId) setValue('customerId', presetCustomerId)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // When original invoice is selected: auto-fill customer + lines
  const handleOriginalInvoiceSelect = async (inv: InvoiceSummary | null) => {
    setOriginalInvoice(inv)
    if (!inv) return

    // Auto-fill customer
    setValue('customerId', inv.id) // placeholder until we fetch detail

    setLoadingOriginal(true)
    try {
      const detail = await invoicesApi.getById(inv.id)
      setValue('customerId', detail.customerId)
      setValue('lines', detail.lines.map((l) => ({
        description:  l.description,
        quantity:     l.quantity,
        unitPrice:    l.unitPriceWithoutTax,
        vatRate:      l.taxRate,
        discountRate: l.discountRate,
      })))
    } catch {
      // If detail fetch fails just keep the selector showing error state
    } finally {
      setLoadingOriginal(false)
    }
  }

  // When switching category, reset related state
  useEffect(() => {
    if (!isRectifying) {
      setOriginalInvoice(null)
      setValue('customerId', '')
      // Restore default series for normal invoices
      const current = watch('seriesCode')
      if (current.toUpperCase().startsWith('R')) setValue('seriesCode', 'F')
    } else {
      // Suggest 'R' as series prefix for rectifying invoices
      setValue('seriesCode', 'R')
    }
  }, [isRectifying]) // eslint-disable-line react-hooks/exhaustive-deps

  const advanceToStep2 = useCallback(async () => {
    const step1Fields: (keyof FormValues)[] = ['customerId', 'issueDate', 'seriesCode']
    if (isRectifying) step1Fields.push('rectificationReason')
    const ok = await trigger(step1Fields)
    if (isRectifying && !originalInvoice) return
    if (ok) setStep(2)
  }, [trigger, isRectifying, originalInvoice])

  const totals = (lines ?? []).reduce(
    (acc, l) => {
      const net = (l.quantity || 0) * (l.unitPrice || 0) * (1 - (l.discountRate || 0) / 100)
      const vat = net * ((l.vatRate ?? 21) / 100)
      return { net: acc.net + net, vat: acc.vat + vat, total: acc.total + net + vat }
    },
    { net: 0, vat: 0, total: 0 }
  )

  const onSubmit = async (values: FormValues) => {
    const invoiceType = categoryToInvoiceType(values.category, values.rectifyType)
    const result = await createInvoice.mutateAsync({
      issuerId,
      customerId:          values.customerId ?? '',
      seriesCode:          values.seriesCode.toUpperCase(),
      invoiceType,
      issueDate:           new Date(values.issueDate).toISOString(),
      notes:               values.notes || undefined,
      rectifiedInvoiceId:  isRectifying ? originalInvoice?.id : undefined,
      rectificationReason: isRectifying ? values.rectificationReason : undefined,
      rectificationMethod: isRectifying ? values.rectificationMethod : undefined,
      lines: values.lines.map((l) => ({
        description:         l.description,
        quantity:            l.quantity,
        unitPriceWithoutTax: l.unitPrice,
        taxType:             rateToTaxType(l.vatRate),
        taxRate:             l.vatRate,
        discountRate:        l.discountRate || 0,
      })),
    })
    setCreatedId(result.id)
  }

  // ── Success screen ───────────────────────────────────────────────────────────
  if (createdId) {
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        className="flex flex-col items-center justify-center min-h-[60vh] text-center"
      >
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ delay: 0.1, type: 'spring', stiffness: 200 }}
          className="h-20 w-20 rounded-full bg-primary-fixed flex items-center justify-center mb-6"
        >
          <CheckCircle2 className="h-10 w-10 text-primary" />
        </motion.div>
        <h1 className="text-[24px] font-semibold text-on-surface mb-2">
          {rectifyId ? 'Rectificativa creada' : 'Borrador creado'}
        </h1>
        <p className="text-[14px] text-on-surface-variant mb-6 max-w-xs">
          {rectifyId
            ? 'Paso 1 completado. Emite esta rectificativa y después crea la nueva factura correcta.'
            : 'La factura ha quedado guardada como borrador. Emítela para asignarle número oficial.'}
        </p>

        {/* Step 2 reminder when rectifying */}
        {rectifyId && (
          <div className="mb-6 max-w-sm w-full bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-left">
            <p className="text-[12px] font-semibold text-amber-800 uppercase tracking-wider mb-1.5">Paso 2 pendiente</p>
            <p className="text-[13px] text-amber-700 leading-relaxed mb-3">
              Crea ahora una nueva factura estándar dirigida al cliente correcto con los datos correctos.
            </p>
            <button
              onClick={() => navigate('/invoices/new')}
              className="flex items-center gap-1.5 text-[13px] font-semibold text-amber-800 hover:text-amber-900 transition-colors"
            >
              <Icon name="add" size={14} className="text-amber-700" />
              Crear factura correcta
            </button>
          </div>
        )}

        <div className="flex gap-3">
          <button
            onClick={() => navigate('/invoices')}
            className="px-5 py-2.5 rounded-xl border border-outline-variant/30 text-on-surface font-semibold text-sm hover:bg-surface-container-low transition-all"
          >
            Ver todas
          </button>
          <button
            onClick={() => navigate(`/invoices/${createdId}`)}
            className="flex items-center gap-2 bg-primary text-white font-semibold px-5 py-2.5 rounded-full text-sm hover:brightness-110 transition-all"
          >
            Abrir factura
            <Icon name="arrow_forward" size={16} className="text-white" />
          </button>
        </div>
      </motion.div>
    )
  }

  // ── Form ────────────────────────────────────────────────────────────────────
  return (
    <div className="max-w-2xl mx-auto pb-28">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <button
          onClick={() => step === 2 ? setStep(1) : navigate('/invoices')}
          className="h-9 w-9 rounded-xl flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-all"
        >
          <Icon name="arrow_back" size={20} />
        </button>
        <div className="flex-1">
          <h1 className="text-[2.75rem] font-semibold tracking-[-0.04em] leading-none text-on-surface">
            {rectifyId ? 'Rectificar factura' : 'Nueva factura'}
          </h1>
        </div>
      </div>

      {/* Step indicator */}
      <div className="flex items-center gap-3 mb-8">
        {(['Datos básicos', 'Líneas y notas'] as const).map((label, i) => {
          const s = i + 1
          const active = step === s
          const done = step > s
          return (
            <div key={s} className="flex items-center gap-2">
              {i > 0 && <div className={`h-px w-8 flex-shrink-0 ${done || active ? 'bg-primary' : 'bg-outline-variant/30'}`} />}
              <div className="flex items-center gap-2">
                <div className={`h-6 w-6 rounded-full flex items-center justify-center text-[11px] font-bold flex-shrink-0 transition-all ${
                  done ? 'bg-primary text-white' : active ? 'bg-primary text-white' : 'bg-surface-container text-on-surface-variant'
                }`}>
                  {done ? <Icon name="check" size={12} className="text-white" /> : s}
                </div>
                <span className={`text-[13px] font-medium ${active ? 'text-on-surface' : 'text-on-surface-variant'}`}>
                  {label}
                </span>
              </div>
            </div>
          )
        })}
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">

        {/* ══ STEP 1 ══════════════════════════════════════════════════════════ */}
        <AnimatePresence mode="wait">
        {step === 1 && (
          <motion.div key="step1" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }} transition={{ duration: 0.2 }} className="space-y-4">

        {/* ── Tipo de factura ──────────────────────────────────────────────── */}
        <div className="bg-surface-container-lowest rounded-xl p-8 border border-outline-variant/10">
          <div className="flex items-center gap-3 mb-5">
            <div className="w-1 h-6 bg-primary rounded-full" />
            <p className="text-[11px] font-bold uppercase tracking-widest text-on-surface-variant">
              Tipo de factura
            </p>
          </div>

          <Controller
            name="category"
            control={control}
            render={({ field }) => (
              <div className="grid grid-cols-3 gap-3">
                {CATEGORY_OPTIONS.map((opt) => {
                  const active = field.value === opt.value
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => field.onChange(opt.value)}
                      className={`
                        flex flex-col items-start p-4 rounded-xl border-2 transition-all text-left
                        ${active
                          ? opt.value === 'rectifying'
                            ? 'border-amber-400 bg-amber-50/60'
                            : 'border-primary bg-primary-fixed/20'
                          : 'border-outline-variant/20 hover:border-outline-variant/50 hover:bg-surface-container-low'
                        }
                      `}
                    >
                      <span className={`text-[13.5px] font-semibold mb-0.5 ${
                        active
                          ? opt.value === 'rectifying' ? 'text-amber-700' : 'text-primary'
                          : 'text-on-surface'
                      }`}>
                        {opt.label}
                      </span>
                      <span className="text-[11px] text-on-surface-variant leading-snug">
                        {opt.description}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          />
        </div>

        {/* ── Sección rectificativa ────────────────────────────────────────── */}
        <AnimatePresence>
          {isRectifying && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="bg-amber-50/70 rounded-xl p-8 border border-amber-200/60"
            >
              {/* 2-step process banner — shown when arriving from the Rectificar button */}
              {rectifyId && (
                <div className="mb-5 rounded-xl bg-white border border-amber-200 overflow-hidden">
                  <div className="px-4 py-3 bg-amber-100/60 border-b border-amber-200 flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-700 flex-shrink-0" />
                    <p className="text-[13px] font-semibold text-amber-900">
                      Proceso obligatorio en 2 pasos
                    </p>
                  </div>
                  <div className="px-4 py-3 space-y-2.5">
                    <div className="flex items-start gap-3">
                      <span className="h-5 w-5 rounded-full bg-amber-500 text-white text-[11px] font-bold flex items-center justify-center flex-shrink-0 mt-0.5">1</span>
                      <p className="text-[12.5px] text-gray-700 leading-relaxed">
                        <strong>Esta factura rectificativa</strong> va dirigida al mismo cliente que la original y la anula fiscalmente. Las líneas se han pre-cargado — modifícalas para reflejar la corrección (normalmente dejando los importes a 0).
                      </p>
                    </div>
                    <div className="flex items-start gap-3">
                      <span className="h-5 w-5 rounded-full bg-gray-400 text-white text-[11px] font-bold flex items-center justify-center flex-shrink-0 mt-0.5">2</span>
                      <p className="text-[12.5px] text-gray-500 leading-relaxed">
                        Tras guardar esta rectificativa, <strong>crea una nueva factura estándar</strong> con los datos correctos (p.ej. el cliente correcto).
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Warning header */}
              <div className="flex items-start gap-3 mb-6">
                <div className="h-8 w-8 rounded-lg bg-amber-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                </div>
                <div>
                  <p className="text-[14px] font-semibold text-amber-900">Factura rectificativa</p>
                  <p className="text-[12.5px] text-amber-700 mt-0.5 leading-relaxed">
                    Una factura rectificativa corrige errores en una factura ya emitida. Selecciona la factura original y explica el motivo.
                  </p>
                </div>
              </div>

              {/* Sub-type selector */}
              <div className="mb-5">
                <label className="text-[12px] font-semibold text-amber-800 uppercase tracking-wider mb-2 block">
                  Tipo de rectificación
                </label>
                <Controller
                  name="rectifyType"
                  control={control}
                  render={({ field }) => (
                    <div className="space-y-2">
                      {RECTIFY_TYPE_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => field.onChange(opt.value)}
                          className={`w-full flex items-start gap-3 p-3.5 rounded-xl border text-left transition-all ${
                            field.value === opt.value
                              ? 'border-amber-400 bg-white shadow-sm'
                              : 'border-amber-200/60 bg-white/50 hover:bg-white hover:border-amber-300'
                          }`}
                        >
                          <div className={`h-4 w-4 rounded-full border-2 flex-shrink-0 mt-0.5 flex items-center justify-center transition-all ${
                            field.value === opt.value ? 'border-amber-500' : 'border-amber-300'
                          }`}>
                            {field.value === opt.value && (
                              <div className="h-2 w-2 rounded-full bg-amber-500" />
                            )}
                          </div>
                          <div>
                            <p className="text-[13px] font-semibold text-gray-800">
                              {opt.label}
                            </p>
                            <p className="text-[11.5px] text-gray-500 mt-0.5">{opt.hint}</p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                />
              </div>

              {/* Invoice picker */}
              <div className="mb-5">
                <label className="text-[12px] font-semibold text-amber-800 uppercase tracking-wider mb-2 block">
                  Factura original a rectificar <span className="text-red-500">*</span>
                </label>

                {!originalInvoice ? (
                  <InvoiceReferenceSelector
                    value={originalInvoice}
                    onChange={handleOriginalInvoiceSelect}
                  />
                ) : (
                  /* Selected invoice summary card */
                  <div className="bg-white rounded-xl border border-amber-300/60 shadow-sm overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-lg bg-blue-50 flex items-center justify-center flex-shrink-0">
                          <FileText className="h-4 w-4 text-blue-600" />
                        </div>
                        <div>
                          <p className="text-[14px] font-semibold text-gray-900 font-mono">
                            {originalInvoice.invoiceNumber
                              ? `${originalInvoice.seriesCode}-${originalInvoice.invoiceNumber}`
                              : 'Borrador sin número'}
                          </p>
                          <p className="text-[12px] text-gray-500 mt-0.5">
                            {originalInvoice.customerName} · {formatDate(originalInvoice.issueDate)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <p className="text-[13px] font-semibold text-gray-800 tabular-nums">
                            {formatEuro(originalInvoice.totalAmount)}
                          </p>
                          <p className="text-[11px] text-gray-400 mt-0.5">importe original</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => { setOriginalInvoice(null); setValue('customerId', ''); }}
                          className="h-7 w-7 flex items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-colors"
                          title="Cambiar factura"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                    {loadingOriginal && (
                      <div className="px-4 pb-3 flex items-center gap-2 text-[12px] text-gray-400">
                        <div className="h-3 w-3 border border-blue-400 border-t-transparent rounded-full animate-spin" />
                        Cargando líneas de la factura original...
                      </div>
                    )}
                  </div>
                )}

                {isRectifying && !originalInvoice && (
                  <p className="mt-1.5 text-[12px] text-amber-700">
                    Debes seleccionar la factura que quieres rectificar.
                  </p>
                )}
              </div>

              {/* Reason */}
              <div>
                <label className="text-[12px] font-semibold text-amber-800 uppercase tracking-wider mb-2 block">
                  Motivo de la rectificación <span className="text-red-500">*</span>
                </label>
                <input
                  {...register('rectificationReason')}
                  placeholder="Ej: Error en el tipo de IVA aplicado a los servicios de consultoría"
                  className={`w-full h-12 px-4 rounded-xl border text-[13.5px] bg-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-amber-400/40 focus:border-amber-400 transition-all ${
                    errors.rectificationReason ? 'border-red-300' : 'border-amber-200/80'
                  }`}
                />
                {errors.rectificationReason && (
                  <p className="mt-1.5 text-[12px] text-red-600">
                    {errors.rectificationReason.message}
                  </p>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── Para quién es (solo facturas no rectificativas) ──────────────── */}
        {!isRectifying && (
          <div className="bg-surface-container-lowest rounded-xl p-8 border border-outline-variant/10">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-1 h-6 bg-primary rounded-full" />
              <p className="text-[11px] font-bold uppercase tracking-widest text-on-surface-variant">
                Para quién es
              </p>
            </div>

            <Controller
              name="customerId"
              control={control}
              render={({ field }) => (
                <div className="flex flex-col gap-1.5 mb-5">
                  <label className="text-[13px] font-medium text-on-surface-variant">
                    Cliente <span className="text-error">*</span>
                  </label>
                  <CounterpartySelector
                    value={field.value}
                    onChange={field.onChange}
                    error={errors.customerId?.message}
                  />
                </div>
              )}
            />

            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <Input
                  label="Fecha de emisión"
                  type="date"
                  required
                  error={errors.issueDate?.message}
                  {...register('issueDate')}
                />
                {issueDateWarning && (
                  <p className="text-[12px] text-amber-700 flex items-center gap-1">
                    <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />
                    {issueDateWarning}
                  </p>
                )}
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] font-medium text-on-surface-variant">Serie</span>
                <div className="grid grid-cols-[1fr_auto] gap-2 items-center">
                  <Input
                    required
                    placeholder="F"
                    error={errors.seriesCode?.message}
                    {...register('seriesCode')}
                  />
                  <div className="h-12 flex items-center px-3 rounded-xl border border-outline-variant/20 bg-surface-container text-[12px] text-on-surface-variant whitespace-nowrap select-none">
                    {seriesCode ? `${seriesCode.toUpperCase()}-XXXX` : 'F-XXXX'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── Fecha y serie (solo facturas rectificativas) ─────────────────── */}
        {isRectifying && (
          <div className="bg-surface-container-lowest rounded-xl p-8 border border-outline-variant/10">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-1 h-6 bg-primary rounded-full" />
              <p className="text-[11px] font-bold uppercase tracking-widest text-on-surface-variant">
                Numeración y fecha
              </p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <Input
                  label="Fecha de emisión"
                  type="date"
                  required
                  error={errors.issueDate?.message}
                  {...register('issueDate')}
                />
                {issueDateWarning && (
                  <p className="text-[12px] text-amber-700 flex items-center gap-1">
                    <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />
                    {issueDateWarning}
                  </p>
                )}
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] font-medium text-on-surface-variant">Serie</span>
                <div className="grid grid-cols-[1fr_auto] gap-2 items-center">
                  <Input
                    required
                    placeholder="R"
                    error={errors.seriesCode?.message}
                    {...register('seriesCode')}
                  />
                  <div className="h-12 flex items-center px-3 rounded-xl border border-outline-variant/20 bg-surface-container text-[12px] text-on-surface-variant whitespace-nowrap select-none">
                    {seriesCode ? `${seriesCode.toUpperCase()}-XXXX` : 'R-XXXX'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

          </motion.div>
        )}

        {/* ══ STEP 2 ══════════════════════════════════════════════════════════ */}
        {step === 2 && (
          <motion.div key="step2" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.2 }} className="space-y-4">

        {/* ── Líneas ──────────────────────────────────────────────────────── */}
        <div className="bg-surface-container-lowest rounded-xl p-8 border border-outline-variant/10">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <div className="w-1 h-6 bg-primary rounded-full" />
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest text-on-surface-variant">
                  {isRectifying ? 'Conceptos corregidos' : 'Qué incluye'}
                </p>
                {isRectifying && (
                  <p className="text-[11px] text-on-surface-variant/60 mt-0.5">
                    Modifica las líneas con los importes correctos
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => append({ description: '', quantity: 1, unitPrice: 0, vatRate: 21, discountRate: 0 })}
              className="flex items-center gap-1.5 text-[13px] text-primary font-semibold hover:text-primary/80 transition-colors"
            >
              <Icon name="add" size={16} className="text-primary" />
              Añadir línea
            </button>
          </div>

          <div className="grid grid-cols-[1fr_72px_96px_64px_32px] gap-2 mb-2 px-0.5">
            {['Descripción', 'Cant.', 'Precio', 'IVA', ''].map((h) => (
              <span key={h} className="text-[11px] text-on-surface-variant font-medium">{h}</span>
            ))}
          </div>

          <AnimatePresence>
            {fields.map((field, index) => (
              <motion.div
                key={field.id}
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.15 }}
                className="grid grid-cols-[1fr_72px_96px_64px_32px] gap-2 items-start mb-2"
              >
                <Controller
                  name={`lines.${index}.description`}
                  control={control}
                  render={({ field }) => (
                    <ProductCombobox
                      value={field.value}
                      onChange={field.onChange}
                      onProductSelect={(p) => {
                        setValue(`lines.${index}.description`, p.description ?? p.name)
                        setValue(`lines.${index}.unitPrice`,   p.unitPrice)
                        setValue(`lines.${index}.vatRate`,     p.taxRate)
                        setValue(`lines.${index}.discountRate`, p.discountRate)
                      }}
                      error={errors.lines?.[index]?.description?.message}
                    />
                  )}
                />
                <Input type="number" step="0.01" min="0" placeholder="1" {...register(`lines.${index}.quantity`)} />
                <Input type="number" step="0.01" min="0" placeholder="0,00" suffix="€" {...register(`lines.${index}.unitPrice`)} />
                <select
                  {...register(`lines.${index}.vatRate`)}
                  className="h-12 w-full rounded-xl border border-outline-variant/20 bg-surface-container-lowest px-2 text-[13px] text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                >
                  {VAT_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => fields.length > 1 && remove(index)}
                  disabled={fields.length === 1}
                  className="h-12 w-8 flex items-center justify-center rounded-xl text-on-surface-variant/30 hover:text-error hover:bg-error-container transition-colors disabled:opacity-20 disabled:cursor-not-allowed"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </motion.div>
            ))}
          </AnimatePresence>

          {/* Totals */}
          <div className="mt-6 pt-5 border-t border-outline-variant/10 space-y-2 text-[13.5px]">
            <div className="flex justify-between text-on-surface-variant">
              <span>Base imponible</span>
              <span className="font-medium text-on-surface tabular-nums">{formatEuro(totals.net)}</span>
            </div>
            <div className="flex justify-between text-on-surface-variant">
              <span>IVA</span>
              <span className="font-medium text-on-surface tabular-nums">{formatEuro(totals.vat)}</span>
            </div>
            <div className="flex justify-between text-[15px] font-semibold text-on-surface pt-3 border-t border-outline-variant/10">
              <span>Total</span>
              <span className="tabular-nums">{formatEuro(totals.total)}</span>
            </div>
          </div>
        </div>

        {/* ── Notas ───────────────────────────────────────────────────────── */}
        <div className="bg-surface-container-lowest rounded-xl p-8 border border-outline-variant/10">
          <div className="flex items-center gap-3 mb-5">
            <div className="w-1 h-6 bg-primary rounded-full" />
            <p className="text-[11px] font-bold uppercase tracking-widest text-on-surface-variant">
              Notas (opcional)
            </p>
          </div>
          <Input placeholder="Condiciones de pago, referencias, observaciones..." {...register('notes')} />
        </div>

        {createInvoice.error && (
          isPlanUpgradeError(createInvoice.error)
            ? <PlanUpgradeBanner message={planErrorMessage(createInvoice.error)} />
            : <p className="text-[13px] text-error bg-error-container rounded-xl px-3.5 py-2.5">
                Error al guardar la factura. Verifica que el servidor esté activo.
              </p>
        )}

          </motion.div>
        )}
        </AnimatePresence>
      </form>

      {/* Fixed footer */}
      <div className="fixed bottom-0 left-0 md:left-[200px] right-0 z-20 backdrop-blur-md bg-background/80 border-t border-outline-variant/10 px-4 md:px-8 py-4">
        <div className="max-w-2xl mx-auto flex justify-end gap-3">
          {step === 1 ? (
            <>
              <button
                type="button"
                onClick={() => navigate('/invoices')}
                className="px-5 py-2.5 rounded-xl border border-outline-variant/30 text-on-surface font-semibold text-sm hover:bg-surface-container-low transition-all"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={advanceToStep2}
                className="flex items-center gap-2 bg-primary text-white font-semibold px-6 py-2.5 rounded-full text-sm hover:brightness-110 transition-all"
              >
                Siguiente <Icon name="arrow_forward" size={16} className="text-white" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-5 py-2.5 rounded-xl border border-outline-variant/30 text-on-surface font-semibold text-sm hover:bg-surface-container-low transition-all"
              >
                Atrás
              </button>
              <button
                type="submit"
                onClick={handleSubmit(onSubmit)}
                disabled={createInvoice.isPending || (isRectifying && !originalInvoice)}
                className="flex items-center gap-2 bg-primary text-white font-semibold px-6 py-2.5 rounded-full text-sm hover:brightness-110 transition-all disabled:opacity-60"
              >
                {createInvoice.isPending
                  ? <><Loader2 className="h-4 w-4 animate-spin" /> Guardando...</>
                  : <>Guardar borrador <Icon name="arrow_forward" size={16} className="text-white" /></>
                }
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
