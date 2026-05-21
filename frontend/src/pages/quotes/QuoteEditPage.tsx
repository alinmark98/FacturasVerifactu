import { useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useForm, useFieldArray, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Icon } from '../../components/ui/Icon'
import { Input } from '../../components/ui/Input'
import { CounterpartySelector } from '../../components/counterparties/CounterpartySelector'
import { LineItemsEditor } from '../../components/invoices/LineItemsEditor'
import { useQuote, useUpdateQuote } from '../../hooks/useQuotes'

const lineSchema = z.object({
  description:     z.string().min(1, 'Obligatorio'),
  quantity:        z.coerce.number().positive('Cantidad > 0'),
  unitPrice:       z.coerce.number().min(0),
  vatRate:         z.coerce.number().refine((v) => [0, 4, 10, 21].includes(v), 'IVA inválido'),
  discountRate:    z.coerce.number().min(0).max(100).default(0),
  withholdingRate: z.coerce.number().min(0).max(50).default(0),
})

const schema = z.object({
  customerId:  z.string().uuid('Selecciona un cliente'),
  seriesCode:  z.string().min(1, 'Obligatorio').max(10),
  quoteNumber: z.string().min(1, 'Obligatorio').max(50),
  issueDate:   z.string().min(1, 'Obligatorio'),
  expiryDate:  z.string().optional(),
  notes:       z.string().optional(),
  lines:       z.array(lineSchema).min(1),
}).refine(
  (d) => !d.expiryDate || !d.issueDate || d.expiryDate >= d.issueDate,
  { message: 'La fecha de vencimiento no puede ser anterior a la de emisión', path: ['expiryDate'] }
)

type FormValues = z.infer<typeof schema>

export default function QuoteEditPage() {
  const { id }      = useParams<{ id: string }>()
  const navigate    = useNavigate()
  const updateQuote = useUpdateQuote()

  const { data: quote, isLoading } = useQuote(id!)

  const { register, control, handleSubmit, watch, reset, setValue, formState: { errors } } =
    useForm<FormValues>({ resolver: zodResolver(schema) })

  const { fields, append, remove } = useFieldArray({ control, name: 'lines' })
  const lines = watch('lines') ?? []

  // Pre-fill form when quote data arrives
  useEffect(() => {
    if (!quote) return
    reset({
      customerId:  quote.customerId,
      seriesCode:  quote.seriesCode,
      quoteNumber: quote.quoteNumber,
      issueDate:   quote.issueDate.split('T')[0],
      expiryDate:  quote.expiryDate ? quote.expiryDate.split('T')[0] : '',
      notes:       quote.notes ?? '',
      lines: quote.lines.map((l) => ({
        description:     l.description,
        quantity:        l.quantity,
        unitPrice:       l.unitPriceWithoutTax,
        vatRate:         l.taxRate,
        discountRate:    l.discountRate,
        withholdingRate: 0,
      })),
    })
  }, [quote, reset])

  const onSubmit = async (values: FormValues) => {
    await updateQuote.mutateAsync({
      id: id!,
      payload: {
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
      },
    })
    navigate(`/quotes/${id}`)
  }

  if (isLoading) {
    return (
      <div className="max-w-2xl mx-auto animate-pulse space-y-4">
        <div className="h-8 bg-surface-container rounded-xl w-48" />
        <div className="h-64 bg-surface-container-lowest rounded-2xl" />
      </div>
    )
  }

  if (!quote) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh]">
        <p className="text-on-surface-variant">Presupuesto no encontrado.</p>
        <button onClick={() => navigate('/quotes')} className="mt-4 text-primary text-sm font-medium">
          Volver a Presupuestos
        </button>
      </div>
    )
  }

  return (
    <div className="max-w-2xl mx-auto pb-28">
      {/* Header */}
      <div className="flex items-center gap-3 mb-8">
        <button
          onClick={() => navigate(`/quotes/${id}`)}
          className="h-9 w-9 rounded-xl flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-all"
        >
          <Icon name="arrow_back" size={20} />
        </button>
        <div>
          <h1 className="text-2xl sm:text-[2.75rem] font-semibold tracking-[-0.04em] leading-none text-on-surface">
            Editar presupuesto
          </h1>
          <p className="text-[13px] text-on-surface-variant mt-1 font-mono">
            {quote.seriesCode}-{quote.quoteNumber}
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">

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
              error={errors.seriesCode?.message}
              {...register('seriesCode')}
            />
            <Input
              label="Número de presupuesto"
              required
              error={errors.quoteNumber?.message}
              {...register('quoteNumber')}
            />
          </div>
        </div>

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

        {updateQuote.error && (
          <p className="text-[13px] text-error bg-error-container rounded-xl px-3.5 py-2.5">
            Error al guardar los cambios. Verifica que el servidor esté activo.
          </p>
        )}
      </form>

      {/* Fixed footer */}
      <div
        className="fixed bottom-16 md:bottom-0 left-0 md:left-[200px] right-0 z-30 backdrop-blur-md bg-background/80 border-t border-outline-variant/10 px-4 md:px-8 py-3 md:py-4"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <div className="max-w-2xl mx-auto flex justify-end gap-3">
          <button
            type="button"
            onClick={() => navigate(`/quotes/${id}`)}
            className="px-5 py-2.5 rounded-xl border border-outline-variant/30 text-on-surface font-semibold text-sm hover:bg-surface-container-low transition-all"
          >
            Cancelar
          </button>
          <button
            type="submit"
            onClick={handleSubmit(onSubmit)}
            disabled={updateQuote.isPending}
            className="flex items-center gap-2 bg-primary text-white font-semibold px-6 py-2.5 rounded-full text-sm hover:brightness-110 transition-all disabled:opacity-60"
          >
            {updateQuote.isPending ? 'Guardando...' : 'Guardar cambios'}
            <Icon name="arrow_forward" size={16} className="text-white" />
          </button>
        </div>
      </div>
    </div>
  )
}
