import { useState, useCallback } from 'react'
import { Controller } from 'react-hook-form'
import type { Control, UseFormRegister, UseFormSetValue, FieldArrayWithId, FieldValues } from 'react-hook-form'
import { motion, AnimatePresence } from 'framer-motion'
import { Trash2 } from 'lucide-react'
import { Icon } from '../ui/Icon'
import { Input } from '../ui/Input'
import { ProductCombobox } from '../products/ProductCombobox'
import { formatEuro } from '../../utils/formatters'

export const VAT_OPTIONS = [
  { value: 21, label: '21%' },
  { value: 10, label: '10%' },
  { value:  4, label: '4%'  },
  { value:  0, label: '0% (exento)' },
]

export interface LineFormValue {
  description:    string
  quantity:       number
  unitPrice:      number
  vatRate:        number
  discountRate:   number
  withholdingRate: number
}

interface Props<TValues extends FieldValues> {
  control:     Control<TValues>
  register:    UseFormRegister<TValues>
  setValue:    UseFormSetValue<TValues>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  fields:      FieldArrayWithId<TValues, any, 'id'>[]
  append:      (v: LineFormValue) => void
  remove:      (i: number) => void
  lines:       LineFormValue[]
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  errors?:     any
  sectionLabel?: string
  sectionHint?:  string
}

export function LineItemsEditor<TValues extends FieldValues>({
  control, register, setValue: setValueRHF, fields, append, remove, lines, errors,
  sectionLabel = 'Qué incluye',
  sectionHint,
}: Props<TValues>) {
  // Widen setValue once so path+value casts don't repeat throughout the component.
  // Runtime correctness is guaranteed — all paths are statically known strings.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const setValue = setValueRHF as (path: string, value: unknown, opts?: object) => void

  const [globalVat,         setGlobalVat]         = useState<number>(21)
  const [globalDiscount,    setGlobalDiscount]    = useState<number>(0)
  const [globalWithholding, setGlobalWithholding] = useState<number>(0)

  const applyGlobalVat = useCallback((rate: number) => {
    setGlobalVat(rate)
    fields.forEach((_, i) => setValue(`lines.${i}.vatRate`, rate, { shouldValidate: true }))
  }, [fields, setValue])

  const applyGlobalDiscount = useCallback((pct: number) => {
    const clamped = Math.min(100, Math.max(0, pct))
    setGlobalDiscount(clamped)
    fields.forEach((_, i) => setValue(`lines.${i}.discountRate`, clamped, { shouldValidate: true }))
  }, [fields, setValue])

  const applyGlobalWithholding = useCallback((pct: number) => {
    const clamped = Math.min(100, Math.max(0, pct))
    setGlobalWithholding(clamped)
    fields.forEach((_, i) => setValue(`lines.${i}.withholdingRate`, clamped, { shouldValidate: true }))
  }, [fields, setValue])

  const handleAppend = useCallback(() => {
    append({ description: '', quantity: 1, unitPrice: 0, vatRate: globalVat, discountRate: globalDiscount, withholdingRate: globalWithholding })
  }, [append, globalVat, globalDiscount, globalWithholding])

  // ── Live totals ───────────────────────────────────────────────────────────
  const gross       = lines.reduce((s, l) => s + (l.quantity || 0) * (l.unitPrice || 0), 0)
  const net         = lines.reduce((s, l) => {
    const g = (l.quantity || 0) * (l.unitPrice || 0)
    return s + g * (1 - (l.discountRate || 0) / 100)
  }, 0)
  const vat         = lines.reduce((s, l) => {
    const g = (l.quantity || 0) * (l.unitPrice || 0)
    const n = g * (1 - (l.discountRate || 0) / 100)
    return s + n * ((l.vatRate ?? 21) / 100)
  }, 0)
  const withholding = lines.reduce((s, l) => {
    const g = (l.quantity || 0) * (l.unitPrice || 0)
    const n = g * (1 - (l.discountRate || 0) / 100)
    return s + n * ((l.withholdingRate || 0) / 100)
  }, 0)
  const discountAmt    = gross - net
  const total          = net + vat - withholding
  const hasDiscount    = discountAmt > 0.005
  const hasWithholding = withholding > 0.005

  // Show "Descuento (X%)" only when all lines share the same rate
  const dRates           = lines.map(l => l.discountRate || 0)
  const allSameDiscount  = dRates.length > 0 && dRates.every(r => r === dRates[0])
  const discountLabel    = allSameDiscount ? `Descuento (${dRates[0]}%)` : 'Descuento'

  const wRates              = lines.map(l => l.withholdingRate || 0)
  const allSameWithholding  = wRates.length > 0 && wRates.every(r => r === wRates[0])
  const withholdingLabel    = allSameWithholding ? `IRPF (−${wRates[0]}%)` : 'IRPF'

  return (
    <div className="bg-surface-container-lowest rounded-xl p-8 border border-outline-variant/10">

      {/* ── Section header ────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-3">
          <div className="w-1 h-6 bg-primary rounded-full" />
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-on-surface-variant">
              {sectionLabel}
            </p>
            {sectionHint && (
              <p className="text-[11px] text-on-surface-variant/60 mt-0.5">{sectionHint}</p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={handleAppend}
          className="flex items-center gap-1.5 text-[13px] text-primary font-semibold hover:text-primary/80 transition-colors"
        >
          <Icon name="add" size={16} className="text-primary" />
          Añadir línea
        </button>
      </div>

      {/* ── Global helpers toolbar ────────────────────────────────────────── */}
      <div className="flex items-center gap-3 mb-5 px-3.5 py-2.5 bg-surface-container rounded-xl border border-outline-variant/10">
        {/* IVA global */}
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <span className="text-[12px] text-on-surface-variant whitespace-nowrap font-medium">
            IVA todas las líneas:
          </span>
          <select
            value={globalVat}
            onChange={(e) => applyGlobalVat(Number(e.target.value))}
            className="h-8 flex-1 min-w-0 rounded-lg border border-outline-variant/20 bg-surface-container-lowest px-2 text-[12.5px] text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all cursor-pointer"
          >
            {VAT_OPTIONS.map(o => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>

        <div className="h-4 w-px bg-outline-variant/20 flex-shrink-0" />

        {/* Descuento global */}
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <span className="text-[12px] text-on-surface-variant whitespace-nowrap font-medium">
            Descuento:
          </span>
          <div className="relative flex-1 min-w-0">
            <input
              type="number"
              min="0"
              max="100"
              step="0.5"
              value={globalDiscount === 0 ? '' : globalDiscount}
              placeholder="0"
              onChange={(e) => applyGlobalDiscount(Number(e.target.value) || 0)}
              className="h-8 w-full rounded-lg border border-outline-variant/20 bg-surface-container-lowest pl-3 pr-7 text-[12.5px] text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
            />
            <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[12px] text-on-surface-variant select-none">
              %
            </span>
          </div>
        </div>

        <div className="h-4 w-px bg-outline-variant/20 flex-shrink-0" />

        {/* IRPF / Retención global */}
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <span className="text-[12px] text-on-surface-variant whitespace-nowrap font-medium">
            IRPF:
          </span>
          <div className="relative flex-1 min-w-0">
            <input
              type="number"
              min="0"
              max="50"
              step="0.5"
              value={globalWithholding === 0 ? '' : globalWithholding}
              placeholder="0"
              onChange={(e) => applyGlobalWithholding(Number(e.target.value) || 0)}
              className="h-8 w-full rounded-lg border border-outline-variant/20 bg-surface-container-lowest pl-3 pr-7 text-[12.5px] text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
            />
            <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[12px] text-on-surface-variant select-none">
              %
            </span>
          </div>
        </div>
      </div>

      {/* ── Column headers ────────────────────────────────────────────────── */}
      <div className="grid grid-cols-[1fr_72px_96px_64px_32px] gap-2 mb-2 px-0.5">
        {['Descripción', 'Cant.', 'Precio', 'IVA', ''].map((h) => (
          <span key={h} className="text-[11px] text-on-surface-variant font-medium">{h}</span>
        ))}
      </div>

      {/* ── Line rows ─────────────────────────────────────────────────────── */}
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
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              name={`lines.${index}.description` as any}
              control={control}
              render={({ field: f }) => (
                <ProductCombobox
                  value={f.value}
                  onChange={f.onChange}
                  onProductSelect={(p) => {
                    setValue(`lines.${index}.description`,  p.description ?? p.name)
                    setValue(`lines.${index}.unitPrice`,    p.unitPrice)
                    setValue(`lines.${index}.vatRate`,      p.taxRate)
                    setValue(`lines.${index}.discountRate`, p.discountRate)
                  }}
                  error={errors?.lines?.[index]?.description?.message}
                />
              )}
            />
            <Input
              type="number" step="0.01" min="0" placeholder="1"
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              {...register(`lines.${index}.quantity` as any)}
            />
            <Input
              type="number" step="0.01" min="0" placeholder="0,00" suffix="€"
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              {...register(`lines.${index}.unitPrice` as any)}
            />
            <select
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              {...register(`lines.${index}.vatRate` as any)}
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

      {/* ── Totals ────────────────────────────────────────────────────────── */}
      <div className="mt-6 pt-5 border-t border-outline-variant/10 space-y-2 text-[13.5px]">
        {hasDiscount && (
          <>
            <div className="flex justify-between text-on-surface-variant">
              <span>Subtotal bruto</span>
              <span className="font-medium text-on-surface tabular-nums">{formatEuro(gross)}</span>
            </div>
            <div className="flex justify-between text-emerald-700">
              <span>{discountLabel}</span>
              <span className="font-medium tabular-nums">−{formatEuro(discountAmt)}</span>
            </div>
          </>
        )}
        <div className="flex justify-between text-on-surface-variant">
          <span>Base imponible</span>
          <span className="font-medium text-on-surface tabular-nums">{formatEuro(net)}</span>
        </div>
        <div className="flex justify-between text-on-surface-variant">
          <span>IVA</span>
          <span className="font-medium text-on-surface tabular-nums">{formatEuro(vat)}</span>
        </div>
        {hasWithholding && (
          <div className="flex justify-between text-amber-700">
            <span>{withholdingLabel}</span>
            <span className="font-medium tabular-nums">−{formatEuro(withholding)}</span>
          </div>
        )}
        <div className="flex justify-between text-[15px] font-semibold text-on-surface pt-3 border-t border-outline-variant/10">
          <span>Total a pagar</span>
          <span className="tabular-nums">{formatEuro(total)}</span>
        </div>
      </div>
    </div>
  )
}
