import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useForm, useFieldArray, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { motion, AnimatePresence } from 'framer-motion'
import { Trash2, CheckCircle2 } from 'lucide-react'
import { Icon } from '../../components/ui/Icon'
import { Input } from '../../components/ui/Input'
import { Button } from '../../components/ui/Button'
import { CounterpartySelector } from '../../components/counterparties/CounterpartySelector'
import { useCreateInvoice } from '../../hooks/useInvoices'
import { useAuthStore } from '../../store/authStore'
import { formatEuro } from '../../utils/formatters'
import type { TaxType } from '../../types/invoice.types'

// Map VAT rate to backend TaxType (IVA/IGIC/IPSI) — mainland Spain = IVA
function rateToTaxType(_rate: number): TaxType {
  return 'IVA'
}

const lineSchema = z.object({
  description:    z.string().min(1, 'Obligatorio'),
  quantity:       z.coerce.number().positive('Cantidad > 0'),
  unitPrice:      z.coerce.number().min(0),
  vatRate:        z.coerce.number().refine((v) => [0, 4, 10, 21].includes(v), 'IVA inválido'),
  discountRate:   z.coerce.number().min(0).max(100).default(0),
})

const schema = z.object({
  customerId:  z.string().uuid('Selecciona un cliente'),
  seriesCode:  z.string().min(1, 'Obligatorio').max(10),
  invoiceType: z.string().default('F1'),
  issueDate:   z.string().min(1, 'Obligatorio'),
  notes:       z.string().optional(),
  lines:       z.array(lineSchema).min(1),
})

type FormValues = z.infer<typeof schema>

const VAT_OPTIONS = [
  { value: 21, label: '21%' },
  { value: 10, label: '10%' },
  { value: 4,  label: '4%'  },
  { value: 0,  label: '0% (exento)' },
]

const INVOICE_TYPE_OPTIONS = [
  { value: 'F1', label: 'F1 — Factura completa' },
  { value: 'F2', label: 'F2 — Factura simplificada' },
  { value: 'R1', label: 'R1 — Rectificativa (error jurídico)' },
  { value: 'R2', label: 'R2 — Rectificativa (Art. 80.1)' },
  { value: 'R3', label: 'R3 — Rectificativa (Art. 80.2)' },
]

export default function InvoiceCreatePage() {
  const navigate      = useNavigate()
  const createInvoice = useCreateInvoice()
  const issuerId      = useAuthStore((s) => s.user?.tenantId ?? '')
  const [createdId, setCreatedId] = useState<string | null>(null)

  const { register, control, handleSubmit, watch, formState: { errors } } =
    useForm<FormValues>({
      resolver: zodResolver(schema),
      defaultValues: {
        seriesCode:  'F',
        invoiceType: 'F1',
        issueDate:   new Date().toISOString().split('T')[0],
        lines: [{ description: '', quantity: 1, unitPrice: 0, vatRate: 21, discountRate: 0 }],
      },
    })

  const { fields, append, remove } = useFieldArray({ control, name: 'lines' })
  const lines      = watch('lines')
  const seriesCode = watch('seriesCode')

  const totals = lines.reduce(
    (acc, l) => {
      const net = (l.quantity || 0) * (l.unitPrice || 0) * (1 - (l.discountRate || 0) / 100)
      const vat = net * ((l.vatRate ?? 21) / 100)
      return { net: acc.net + net, vat: acc.vat + vat, total: acc.total + net + vat }
    },
    { net: 0, vat: 0, total: 0 }
  )

  const onSubmit = async (values: FormValues) => {
    const result = await createInvoice.mutateAsync({
      issuerId,
      customerId:  values.customerId,
      seriesCode:  values.seriesCode.toUpperCase(),
      invoiceType: values.invoiceType,
      issueDate:   new Date(values.issueDate).toISOString(),
      notes:       values.notes || undefined,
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
        <h1 className="text-[24px] font-semibold text-on-surface mb-2">Borrador creado</h1>
        <p className="text-[14px] text-on-surface-variant mb-8 max-w-xs">
          La factura ha quedado guardada como borrador. Emítela para registrarla en VeriFactu.
        </p>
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

  return (
    <div className="max-w-2xl mx-auto pb-28">
      {/* Header */}
      <div className="flex items-center gap-3 mb-8">
        <button
          onClick={() => navigate('/invoices')}
          className="h-9 w-9 rounded-xl flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-all"
        >
          <Icon name="arrow_back" size={20} />
        </button>
        <div>
          <h1 className="text-[2.75rem] font-semibold tracking-[-0.04em] leading-none text-on-surface">
            Nueva factura
          </h1>
          <p className="text-[13px] text-on-surface-variant mt-1">Rellena los datos y guarda el borrador</p>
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
            <div className="flex flex-col gap-1.5">
              <label className="text-[13px] font-medium text-on-surface-variant">
                Tipo de factura
              </label>
              <select
                {...register('invoiceType')}
                className="h-12 w-full rounded-xl border border-outline-variant/20 bg-surface-container-lowest px-3 text-[13px] text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
              >
                {INVOICE_TYPE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Numeración */}
        <div className="bg-surface-container-lowest rounded-xl p-8 border border-outline-variant/10">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-1 h-6 bg-primary rounded-full" />
            <p className="text-[11px] font-bold uppercase tracking-widest text-on-surface-variant">Numeración</p>
          </div>
          <div className="grid grid-cols-2 gap-4 items-end">
            <Input
              label="Serie"
              required
              placeholder="F"
              error={errors.seriesCode?.message}
              {...register('seriesCode')}
            />
            <div className="flex flex-col gap-1.5 pb-0.5">
              <span className="text-[13px] font-medium text-on-surface-variant">Número de factura</span>
              <div className="h-12 flex items-center px-4 rounded-xl border border-outline-variant/20 bg-surface-container text-[13px] text-on-surface-variant select-none">
                {seriesCode ? `${seriesCode.toUpperCase()}-XXXX` : 'Serie-XXXX'}
                <span className="ml-2 text-[11px] text-on-surface-variant/60">(asignado automáticamente)</span>
              </div>
            </div>
          </div>
        </div>

        {/* Line items */}
        <div className="bg-surface-container-lowest rounded-xl p-8 border border-outline-variant/10">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <div className="w-1 h-6 bg-primary rounded-full" />
              <p className="text-[11px] font-bold uppercase tracking-widest text-on-surface-variant">Qué incluye</p>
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
                <Input
                  placeholder="Descripción del servicio"
                  error={errors.lines?.[index]?.description?.message}
                  {...register(`lines.${index}.description`)}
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

        {/* Notes */}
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
          <p className="text-[13px] text-error bg-error-container rounded-xl px-3.5 py-2.5">
            Error al guardar la factura. Verifica que el servidor esté activo.
          </p>
        )}
      </form>

      {/* Fixed footer */}
      <div className="fixed bottom-0 left-[200px] right-0 z-20 backdrop-blur-md bg-background/80 border-t border-outline-variant/10 px-8 py-4">
        <div className="max-w-2xl mx-auto flex justify-end gap-3">
          <button
            type="button"
            onClick={() => navigate('/invoices')}
            className="px-5 py-2.5 rounded-xl border border-outline-variant/30 text-on-surface font-semibold text-sm hover:bg-surface-container-low transition-all"
          >
            Cancelar
          </button>
          <button
            type="submit"
            onClick={handleSubmit(onSubmit)}
            disabled={createInvoice.isPending}
            className="flex items-center gap-2 bg-primary text-white font-semibold px-6 py-2.5 rounded-full text-sm hover:brightness-110 transition-all disabled:opacity-60"
          >
            {createInvoice.isPending ? 'Guardando...' : 'Guardar borrador'}
            <Icon name="arrow_forward" size={16} className="text-white" />
          </button>
        </div>
      </div>
    </div>
  )
}
