import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'

// ── Campo con etiqueta, ayuda y mensaje de error/aviso junto al control ───────
export interface FieldMsg { kind: 'error' | 'warning'; message: string }

export function Field({ label, hint, msg, optional, children, className = '', htmlFor }: {
  label: string; hint?: string; msg?: FieldMsg; optional?: boolean; children: (p: { id: string; describedBy?: string; invalid: boolean }) => ReactNode; className?: string; htmlFor?: string
}) {
  const auto = useId()
  const id = htmlFor ?? auto
  const msgId = msg ? `${id}-msg` : undefined
  const hintId = hint ? `${id}-hint` : undefined
  return (
    <div className={className}>
      <label htmlFor={id} className="label">
        {label}
        {optional && <span className="ml-1 font-normal text-stone-400">(opcional)</span>}
      </label>
      {children({ id, describedBy: [msgId, hintId].filter(Boolean).join(' ') || undefined, invalid: msg?.kind === 'error' })}
      {hint && !msg && <p id={hintId} className="mt-1 text-xs text-ink-mute">{hint}</p>}
      {msg && (
        <p id={msgId} role={msg.kind === 'error' ? 'alert' : undefined} className={`mt-1 text-xs ${msg.kind === 'error' ? 'text-red-600' : 'text-amber-700'}`}>
          {msg.message}
        </p>
      )}
    </div>
  )
}

export function TextField({ label, value, onChange, msg, hint, optional, placeholder, type = 'text', className, inputMode, name, autoComplete, disabled }: {
  label: string; value: string; onChange: (v: string) => void; msg?: FieldMsg; hint?: string; optional?: boolean; placeholder?: string
  type?: string; className?: string; inputMode?: 'decimal' | 'numeric' | 'email' | 'tel'; name?: string; autoComplete?: string; disabled?: boolean
}) {
  return (
    <Field label={label} msg={msg} hint={hint} optional={optional} className={className}>
      {({ id, describedBy, invalid }) => (
        <input id={id} name={name} type={type} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} inputMode={inputMode}
          autoComplete={autoComplete ?? 'off'} aria-describedby={describedBy} aria-invalid={invalid || undefined} disabled={disabled}
          className={`input ${invalid ? 'input-error' : ''}`} />
      )}
    </Field>
  )
}

// ── Autocompletado accesible (patrón combobox ARIA) ───────────────────────────
export function AutoInput<T>({ id, value, onChange, suggestions, onPick, renderItem, placeholder, invalid, describedBy, disabled, multiline, ariaLabel }: {
  id: string; value: string; onChange: (v: string) => void; suggestions: T[]; onPick: (item: T) => void; renderItem: (item: T) => ReactNode
  placeholder?: string; invalid?: boolean; describedBy?: string; disabled?: boolean; multiline?: boolean; ariaLabel?: string
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const boxRef = useRef<HTMLDivElement>(null)
  const listId = `${id}-list`
  const show = open && suggestions.length > 0 && !disabled

  useEffect(() => { setActive(0) }, [suggestions.length, value])
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!boxRef.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  const pick = (i: number) => { onPick(suggestions[i]); setOpen(false) }
  const onKey = (e: React.KeyboardEvent) => {
    if (!show) { if (e.key === 'ArrowDown' && suggestions.length) setOpen(true); return }
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (a + 1) % suggestions.length) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a - 1 + suggestions.length) % suggestions.length) }
    else if (e.key === 'Enter') { e.preventDefault(); pick(active) }
    else if (e.key === 'Escape') { e.preventDefault(); setOpen(false) }
  }
  const common = {
    id, value, placeholder, disabled, 'aria-label': ariaLabel, 'aria-describedby': describedBy, 'aria-invalid': invalid || undefined,
    role: 'combobox' as const, 'aria-expanded': show, 'aria-controls': listId, 'aria-autocomplete': 'list' as const,
    'aria-activedescendant': show ? `${id}-opt-${active}` : undefined, autoComplete: 'off',
    className: `input ${invalid ? 'input-error' : ''}`, onKeyDown: onKey, onFocus: () => setOpen(true),
  }
  return (
    <div ref={boxRef} className="relative">
      {multiline ? (
        <textarea {...common} rows={1} onChange={(e) => { onChange(e.target.value); setOpen(true) }}
          onInput={(e) => { const t = e.currentTarget; t.style.height = 'auto'; t.style.height = `${t.scrollHeight}px` }} className={`${common.className} resize-none overflow-hidden`} />
      ) : (
        <input {...common} onChange={(e) => { onChange(e.target.value); setOpen(true) }} />
      )}
      {show && (
        <ul id={listId} role="listbox" className="pop absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-line bg-white p-1 shadow-lg">
          {suggestions.map((s, i) => (
            <li key={i} id={`${id}-opt-${i}`} role="option" aria-selected={i === active}
              onMouseDown={(e) => { e.preventDefault(); pick(i) }} onMouseEnter={() => setActive(i)}
              className={`cursor-pointer rounded-lg px-3 py-2 text-sm ${i === active ? 'bg-brand-soft' : ''}`}>
              {renderItem(s)}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ── Toasts ────────────────────────────────────────────────────────────────────
type ToastKind = 'ok' | 'info' | 'error'
interface ToastItem { id: number; kind: ToastKind; text: string; action?: { label: string; run: () => void } }
const ToastCtx = createContext<(t: Omit<ToastItem, 'id'>) => void>(() => {})
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const seq = useRef(0)
  const push = useCallback((t: Omit<ToastItem, 'id'>) => {
    const id = ++seq.current
    setItems((x) => [...x, { ...t, id }])
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), t.action ? 10000 : t.kind === 'error' ? 7000 : 3500)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className="pop pointer-events-auto flex max-w-md items-center gap-3 rounded-xl bg-ink px-4 py-3 text-sm text-white shadow-xl">
            {t.kind === 'ok' ? <CheckCircle2 size={18} className="shrink-0 text-emerald-400" /> : t.kind === 'error' ? <AlertTriangle size={18} className="shrink-0 text-red-400" /> : <Info size={18} className="shrink-0 text-sky-300" />}
            <span>{t.text}</span>
            {t.action && <button className="font-semibold text-sky-300 hover:underline" onClick={() => { t.action!.run(); setItems((x) => x.filter((i) => i.id !== t.id)) }}>{t.action.label}</button>}
            <button aria-label="Cerrar aviso" className="ml-1 text-stone-400 hover:text-white" onClick={() => setItems((x) => x.filter((i) => i.id !== t.id))}><X size={14} /></button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

// ── Diálogo de confirmación ──────────────────────────────────────────────────
export interface ConfirmOpts { title: string; body: ReactNode; confirmLabel: string; danger?: boolean; cancelLabel?: string }
type Asker = (o: ConfirmOpts) => Promise<boolean>
const ConfirmCtx = createContext<Asker>(async () => false)
export const useConfirm = () => useContext(ConfirmCtx)

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null)
  const ask = useCallback<Asker>((o) => new Promise((resolve) => setState({ ...o, resolve })), [])
  const done = (v: boolean) => { state?.resolve(v); setState(null) }
  return (
    <ConfirmCtx.Provider value={ask}>
      {children}
      {state && <Modal title={state.title} onClose={() => done(false)}
        footer={<><button className="btn-secondary" onClick={() => done(false)}>{state.cancelLabel ?? 'Cancelar'}</button>
          <button className={state.danger ? 'btn-danger' : 'btn-primary'} onClick={() => done(true)} autoFocus>{state.confirmLabel}</button></>}>
        <div className="text-sm text-ink-soft">{state.body}</div>
      </Modal>}
    </ConfirmCtx.Provider>
  )
}

export function Modal({ title, children, footer, onClose, wide }: { title: string; children: ReactNode; footer?: ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const titleId = useId()
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'Tab' && ref.current) { // trampa de foco
        const f = ref.current.querySelectorAll<HTMLElement>('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')
        if (!f.length) return
        const first = f[0], last = f[f.length - 1]
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); prev?.focus?.() }
  }, [onClose])
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink/40 p-0 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} className={`pop max-h-[90vh] w-full overflow-auto rounded-t-2xl bg-white p-6 shadow-2xl sm:rounded-2xl ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'}`}>
        <h2 id={titleId} className="mb-3 text-lg font-semibold">{title}</h2>
        {children}
        {footer && <div className="mt-6 flex flex-wrap justify-end gap-2">{footer}</div>}
      </div>
    </div>
  )
}

export function StatusChip({ kind, status }: { kind: 'quote' | 'invoice'; status: 'draft' | 'generated' | 'issued' }) {
  const map = {
    draft: ['Borrador', 'bg-stone-100 text-stone-600'],
    generated: ['Generado', 'bg-sky-100 text-sky-800'],
    issued: [kind === 'invoice' ? 'Emitida' : 'Generado', 'bg-emerald-100 text-emerald-800'],
  } as const
  const [text, cls] = map[status]
  return <span className={`chip ${cls}`}>{text}</span>
}

