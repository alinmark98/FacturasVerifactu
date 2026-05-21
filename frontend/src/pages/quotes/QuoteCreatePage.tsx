import { useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useForm, useFieldArray, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { motion, AnimatePresence } from 'framer-motion'
import { CheckCircle2, Loader2 } from 'lucide-react'
import { Icon } from '../../components/ui/Icon'
import { Input } from '../../components/ui/Input'
import { CounterpartySelector } from '../../components/counterparties/CounterpartySelector'
import { LineItemsEditor } from '../../components/invoices/LineItemsEditor'
import { quotesApi } from '../../api/quotes'
import { useAuthStore } from '../../store/authStore'

const lineSchema = z.object({
  description:     z.string().min(1, 'Obligatorio'),
  quantity:        z.coerce.number().positive('Cantidad > 0'),
  unitPrice:       z.coerce.number().min(0),
  vatRate:         z.coerce.number().refine((v) => [0, 4, 10, 21].includes(v), 'IVA inválido'),
  discountRate:    z.coerce.number().min(0).max(100).default(0),
  withholdingRate: z.coerce.number().min(0).max(50).default(0),
})

const schema = z.object({
  customerId:   z.string().uuid('Selecciona un cliente'),
  seriesCode:   z.string().min(1, 'Obligatorio').max(10),
  quoteNumber:  z.string().min(1, 'Obligatorio').max(50),
  issueDate:    z.string().min(1, 'Obligatorio'),
  expiryDate:   z.string().optional(),
  notes:        z.string().optional(),
  lines:        z.array(lineSchema).min(1),
}).refine(
  (d) => !d.expiryDate || !d.issueDate || d.expiryDate >= d.issueDate,
  { message: 'La fecha de vencimiento no puede ser anterior a la de emisión', path: ['expiryDate'] }
)

type FormValues = z.infer<typeof schema>

function buildQuoteNumber(series: string): string {
  const year  = new Date().getFullYear()
  const stamp = Date.now().toString().slice(-5)
  return `${series.toUpperCase()}${year}-${stamp}`
}

export default function QuoteCreatePage() {
  const navigate     = useNavigate()
  const queryClient  = useQueryClient()
  const issuerId     = useAuthStore((s) => s.user?.tenantId ?? '')
  const [createdId, setCreatedId] = useState<string | null>(null)
  const [step, setStep]           = useState<1 | 2>(1)

  const createQuote = useMutation({
    mutationFn: quotesApi.create,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['quotes'] }),
  })

  const { register, control, handleSubmit, watch, setValue, trigger, formState: { errors }, getValues } =
    useForm<FormValues>({
      resolver: zodResolver(schema),
      defaultValues: {
        seriesCode:  'P',
        quoteNumber: buildQuoteNumber('P'),
        issueDate:   new Date().toISOString().split('T')[0],
        lines: [{ description: '', quantity: 1, unitPrice: 0, vatRate: 21, discountRate: 0, withholdingRate: 0 }],
      },
    })

  const { fields, append, remove } = useFieldArray({ control, name: 'lines' })
  const lines = watch('lines')

  const advanceToStep2 = useCallback(async () => {
    const ok = await trigger(['customerId', 'issueDate', 'seriesCode', 'quoteNumber'])
    if (ok) setStep(2)
  }, [trigger])

  const onSubmit = async (values: FormValues) => {
    const result = await createQuote.mutateAsync({
      issuerId,
      customerId:  values.customerId,
      seriesCode:  values.seriesCode.toUpperCase(),
      quoteNumber: values.quoteNumber,
      issueDate:   new Date(values.issueDate).toISOString(),
      expiryDate:  values.expiryDate ? new Date(values.expiryDate).toISOString() : undefined,
      notes:       values.notes || undefined,
      lines: values.lines.map((l) => ({
        description:         l.description,
        quantity:            l.quantity,
        unitPriceWithoutTax: l.unitPrice,
        taxType:             'IVA' as const,
        taxRate:             l.vatRate,
        discountRate:        l.discountRate || 0,
      })),
    })
    setCreatedId(result.id)
  }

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
        <h1 className="text-[24px] font-semibold text-on-surface mb-2">Presupuesto creado</h1>
        <p className="text-[14px] text-on-surface-variant mb-8 max-w-xs">
          El presupuesto ha quedado guardado como borrador.
        </p>
        <div className="flex gap-3">
          <button
            onClick={() => navigate('/quotes')}
            className="px-5 py-2.5 rounded-xl border border-outline-variant/30 text-on-surface font-semibold text-sm hover:bg-surface-container-low transition-all"
          >
            Ver todos
          </button>
          <button
            onClick={() => navigate(`/quotes/${createdId}`)}
            className="flex items-center gap-2 bg-primary text-white font-semibold px-5 py-2.5 rounded-full text-sm hover:brightness-110 transition-all"
          >
            Abrir presupuesto
            <Icon name="arrow_forward" size={16} className="text-white" />
          </button>
        </div>
      </motion.div>
    )
  }

  return (
    <div className="max-w-2xl mx-auto pb-28">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <button
          onClick={() => step === 2 ? setStep(1) : navigate('/quotes')}
          className="h-9 w-9 rounded-xl flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-all"
        >
          <Icon name="arrow_back" size={20} />
        </button>
        <h1 className="text-2xl sm:text-[2.75rem] font-semibold tracking-[-0.04em] leading-none text-on-surface">
          Nuevo presupuesto
        </h1>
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
        <AnimatePresence mode="wait">

        {/* ══ STEP 1 ══════════════════════════════════════════════════════════ */}
        {step === 1 && (
          <motion.div key="step1" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }} transition={{ duration: 0.2 }} className="space-y-4">

        {/* Client + Dates */}
        <div className="bg-surface-container-lowest rounded-xl p-8 border border-outline-variant/10">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-1 h-6 bg-primary rounded-full" />
            <p className="text-[11px] font-bold uppercase tracking-widest text-on-surface-variant">Para quién es</p>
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
            <Input
              label="Fecha de emisión"
              type="date"
              required
              error={errors.issueDate?.message}
              {...register('issueDate')}
            />
            <Input
              label="Fecha de vencimiento"
              type="date"
              hint="Opcional — fecha límite de validez"
              {...register('expiryDate')}
            />
          </div>
        </div>

        {/* Numeración */}
        <div className="bg-surface-container-lowest rounded-xl p-8 border border-outline-variant/10">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-1 h-6 bg-primary rounded-full" />
            <p className="text-[11px] font-bold uppercase tracking-widest text-on-surface-variant">Numeración</p>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="Serie"
              required
              placeholder="P"
              hint="Ej: P → P2025-XXXXX"
              error={errors.seriesCode?.message}
              {...register('seriesCode', {
                onChange: (e) => {
                  setValue('quoteNumber', buildQuoteNumber(e.target.value || 'P'))
                },
              })}
            />
            <Input
              label="Número de presupuesto"
              required
              error={errors.quoteNumber?.message}
              {...register('quoteNumber')}
            />
          </div>
        </div>

          </motion.div>
        )}

        {/* ══ STEP 2 ══════════════════════════════════════════════════════════ */}
        {step === 2 && (
          <motion.div key="step2" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.2 }} className="space-y-4">

        {/* Line items */}
        <LineItemsEditor
          control={control}
          register={register}
          setValue={setValue}
          fields={fields}
          append={append}
          remove={remove}
          lines={lines}
          errors={errors}
        />

        {/* Notes */}
        <div className="bg-surface-container-lowest rounded-xl p-8 border border-outline-variant/10">
          <div className="flex items-center gap-3 mb-5">
            <div className="w-1 h-6 bg-primary rounded-full" />
            <p className="text-[11px] font-bold uppercase tracking-widest text-on-surface-variant">
              Notas (opcional)
            </p>
          </div>
          <Input placeholder="Condiciones, plazo de entrega, observaciones..." {...register('notes')} />
        </div>

        {createQuote.error && (
          <p className="text-[13px] text-error bg-error-container rounded-xl px-3.5 py-2.5">
            Error al guardar el presupuesto. Verifica que el servidor esté activo.
          </p>
        )}

          </motion.div>
        )}
        </AnimatePresence>
      </form>

      {/* Fixed footer */}
      <div
        className="fixed bottom-16 md:bottom-0 left-0 md:left-[200px] right-0 z-30 backdrop-blur-md bg-background/80 border-t border-outline-variant/10 px-4 md:px-8 py-3 md:py-4"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <div className="max-w-2xl mx-auto flex justify-end gap-3">
          {step === 1 ? (
            <>
              <button
                type="button"
                onClick={() => navigate('/quotes')}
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
                disabled={createQuote.isPending}
                className="flex items-center gap-2 bg-primary text-white font-semibold px-6 py-2.5 rounded-full text-sm hover:brightness-110 transition-all disabled:opacity-60"
              >
                {createQuote.isPending
                  ? <><Loader2 className="h-4 w-4 animate-spin" /> Guardando...</>
                  : <>Guardar presupuesto <Icon name="arrow_forward" size={16} className="text-white" /></>
                }
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
