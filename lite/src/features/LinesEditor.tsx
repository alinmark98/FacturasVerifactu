import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Copy, History, Plus, Trash2, Undo2 } from 'lucide-react'
import { computeLine } from '../domain/calc'
import { newLine, uid } from '../domain/docs'
import { formatMoney, formatPrice } from '../domain/money'
import { VAT_OPTIONS, type Concept, type Line, type Settings, type VatCode } from '../domain/types'
import { norm, suggestConcepts } from '../intel/suggestions'
import { AutoInput, Field, useToast, type FieldMsg } from '../ui/kit'

const ago = (iso: string): string => {
  const d = Math.floor((Date.now() - Date.parse(iso)) / 86400000)
  return d <= 0 ? 'hoy' : d === 1 ? 'ayer' : d < 31 ? `hace ${d} días` : d < 365 ? `hace ${Math.round(d / 30)} meses` : 'hace más de un año'
}

export function LinesEditor({ lines, onChange, concepts, settings, issue, disabled }: {
  lines: Line[]; onChange: (l: Line[]) => void; concepts: Concept[]; settings: Settings; issue: (f: string) => FieldMsg | undefined; disabled?: boolean
}) {
  const toast = useToast()
  // Qué líneas se han rellenado desde el historial (para mostrarlo de forma transparente y poder deshacerlo).
  const [filled, setFilled] = useState<Record<string, { concept: Concept; before: Line }>>({})

  const patch = (i: number, p: Partial<Line>) => onChange(lines.map((l, k) => (k === i ? { ...l, ...p } : l)))
  const move = (i: number, d: -1 | 1) => {
    const j = i + d
    if (j < 0 || j >= lines.length) return
    const next = [...lines];
    [next[i], next[j]] = [next[j], next[i]]
    onChange(next)
  }
  const remove = (i: number) => {
    const removed = lines[i]
    const next = lines.filter((_, k) => k !== i)
    onChange(next.length ? next : [newLine(settings)])
    toast({ kind: 'info', text: 'Concepto eliminado.', action: { label: 'Deshacer', run: () => onChange(lines) } })
    void removed
  }
  const pick = (i: number, c: Concept) => {
    const before = lines[i]
    setFilled((f) => ({ ...f, [before.id]: { concept: c, before } }))
    patch(i, { description: c.description, unitPrice: c.unitPrice, quantity: c.quantity || '1', discount: c.discount, vat: c.vat })
  }
  const undoFill = (i: number) => {
    const f = filled[lines[i].id]
    if (!f) return
    patch(i, { unitPrice: f.before.unitPrice, quantity: f.before.quantity, discount: f.before.discount, vat: f.before.vat, description: f.before.description })
    setFilled(({ [lines[i].id]: _, ...rest }) => rest)
  }

  const results = useMemo(() => lines.map((l) => computeLine(l)), [lines])

  return (
    <div className="space-y-3" role="list" aria-label="Conceptos">
      {lines.map((l, i) => {
        const sugg = suggestConcepts(concepts, l.description).filter((c) => c.key !== norm(l.description) || c.description !== l.description)
        const exact = concepts.find((c) => c.key === norm(l.description))
        const fl = filled[l.id]
        const showLastPrice = exact && !l.unitPrice.trim() && !fl
        return (
          <div key={l.id} role="listitem" className="rounded-xl border border-line bg-stone-50/60 p-3">
            <Field label={`Concepto ${i + 1}`} msg={issue(`line.${i}.description`)}>
              {({ id, describedBy, invalid }) => (
                <AutoInput id={id} multiline value={l.description} onChange={(v) => patch(i, { description: v })} suggestions={disabled ? [] : sugg.slice(0, 5)}
                  onPick={(c) => pick(i, c)} placeholder="Describe el producto o servicio" invalid={invalid} describedBy={describedBy} disabled={disabled}
                  renderItem={(c) => (
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="truncate font-medium">{c.description}</span>
                      <span className="shrink-0 text-xs text-ink-mute">{formatPrice(c.unitPrice)} € · {c.vat === 'E' ? 'Exenta' : c.vat === 'NS' ? 'No sujeta' : c.vat + ' %'} · {ago(c.lastUsedAt)}</span>
                    </div>
                  )} />
              )}
            </Field>
            {fl && (
              <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-brand-dark">
                <History size={13} /> Rellenado con tu historial: {formatPrice(fl.concept.unitPrice)} € · {fl.concept.vat === 'E' ? 'Exenta' : fl.concept.vat === 'NS' ? 'No sujeta' : fl.concept.vat + ' % IVA'} (usado {fl.concept.uses} {fl.concept.uses === 1 ? 'vez' : 'veces'}, {ago(fl.concept.lastUsedAt)}). Puedes modificarlo.
                <button type="button" className="inline-flex items-center gap-1 font-semibold underline" onClick={() => undoFill(i)}><Undo2 size={12} />Deshacer</button>
              </p>
            )}
            {showLastPrice && (
              <p className="mt-1.5 text-xs text-ink-soft">
                Último precio usado: <b>{formatPrice(exact!.unitPrice)} €</b> ({exact!.vat === 'E' || exact!.vat === 'NS' ? 'sin IVA' : exact!.vat + ' % IVA'}).{' '}
                <button type="button" className="font-semibold text-brand underline" onClick={() => pick(i, exact!)}>Usar estos valores</button>
              </p>
            )}
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-[84px_1fr_84px_128px]">
              <Field label="Cantidad" msg={issue(`line.${i}.quantity`)}>
                {({ id, describedBy, invalid }) => <input id={id} inputMode="decimal" className={`input text-right ${invalid ? 'input-error' : ''}`} value={l.quantity} aria-describedby={describedBy} disabled={disabled} onChange={(e) => patch(i, { quantity: e.target.value })} />}
              </Field>
              <Field label="Precio unitario (sin IVA)" msg={issue(`line.${i}.unitPrice`)}>
                {({ id, describedBy, invalid }) => (
                  <div className="relative">
                    <input id={id} inputMode="decimal" placeholder="0,00" className={`input pr-7 text-right ${invalid ? 'input-error' : ''}`} value={l.unitPrice} aria-describedby={describedBy} disabled={disabled} onChange={(e) => patch(i, { unitPrice: e.target.value })} />
                    <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-sm text-stone-400">€</span>
                  </div>
                )}
              </Field>
              <Field label="Dto. %" optional={false} msg={issue(`line.${i}.discount`)}>
                {({ id, describedBy, invalid }) => <input id={id} inputMode="decimal" placeholder="0" className={`input text-right ${invalid ? 'input-error' : ''}`} value={l.discount} aria-describedby={describedBy} disabled={disabled} onChange={(e) => patch(i, { discount: e.target.value })} />}
              </Field>
              <Field label="IVA">
                {({ id }) => (
                  <select id={id} className="input" value={l.vat} disabled={disabled} onChange={(e) => patch(i, { vat: e.target.value as VatCode })}>
                    {VAT_OPTIONS.map((o) => <option key={o.code} value={o.code}>{o.label}</option>)}
                  </select>
                )}
              </Field>
            </div>
            <div className="mt-2 flex items-center justify-between">
              <div className="text-sm text-ink-soft" aria-live="polite">
                Importe: <b className="text-ink">{results[i].valid ? formatMoney(results[i].netCents) : '—'}</b>
                {results[i].valid && results[i].discountCents !== 0 && <span className="ml-1 text-xs text-ink-mute">(dto. {formatMoney(results[i].discountCents)})</span>}
              </div>
              {!disabled && (
                <div className="flex">
                  <button type="button" className="icon-btn" aria-label={`Subir concepto ${i + 1}`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={16} /></button>
                  <button type="button" className="icon-btn" aria-label={`Bajar concepto ${i + 1}`} disabled={i === lines.length - 1} onClick={() => move(i, 1)}><ArrowDown size={16} /></button>
                  <button type="button" className="icon-btn" aria-label={`Duplicar concepto ${i + 1}`} onClick={() => onChange([...lines.slice(0, i + 1), { ...l, id: uid() }, ...lines.slice(i + 1)])}><Copy size={16} /></button>
                  <button type="button" className="icon-btn hover:text-red-600" aria-label={`Eliminar concepto ${i + 1}`} onClick={() => remove(i)}><Trash2 size={16} /></button>
                </div>
              )}
            </div>
          </div>
        )
      })}
      {issue('lines') && <p className={`text-xs ${issue('lines')!.kind === 'error' ? 'text-red-600' : 'text-amber-700'}`} role={issue('lines')!.kind === 'error' ? 'alert' : undefined}>{issue('lines')!.message}</p>}
      {!disabled && <button type="button" className="btn-secondary w-full border-dashed" onClick={() => onChange([...lines, newLine(settings)])}><Plus size={16} /> Añadir concepto</button>}
    </div>
  )
}
