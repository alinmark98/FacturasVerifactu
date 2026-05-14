import { forwardRef, useEffect, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { clsx } from 'clsx'

// ── Types ─────────────────────────────────────────────────────────────────────

export interface SelectOption {
  value:        string | number
  label:        string
  description?: string
  icon?:        React.ReactNode
  badge?:       React.ReactNode
  disabled?:    boolean
}

export interface SelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'onChange' | 'size'> {
  options:      SelectOption[]
  onChange?:    (value: string) => void
  placeholder?: string
  error?:       string
  /** Extra class applied to the trigger button */
  triggerClass?: string
}

// ── Merge refs helper ─────────────────────────────────────────────────────────

function mergeRefs<T>(...refs: React.Ref<T>[]): React.RefCallback<T> {
  return (node) => {
    refs.forEach((ref) => {
      if (!ref) return
      if (typeof ref === 'function') ref(node)
      else (ref as React.MutableRefObject<T | null>).current = node
    })
  }
}

// ── Component ─────────────────────────────────────────────────────────────────

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  (
    {
      options,
      onChange,
      placeholder,
      error,
      className,
      triggerClass,
      disabled,
      value: controlledValue,
      defaultValue,
      ...rest
    },
    ref,
  ) => {
    const hiddenRef    = useRef<HTMLSelectElement>(null)
    const containerRef = useRef<HTMLDivElement>(null)

    const initialValue =
      (controlledValue as string | undefined) ??
      (defaultValue  as string | undefined) ??
      String(options[0]?.value ?? '')

    const [open,    setOpen]    = useState(false)
    const [current, setCurrent] = useState(initialValue)

    // Sync when controlled value changes
    useEffect(() => {
      if (controlledValue !== undefined) setCurrent(String(controlledValue))
    }, [controlledValue])

    // Close on outside click
    useEffect(() => {
      if (!open) return
      const handler = (e: MouseEvent) => {
        if (!containerRef.current?.contains(e.target as Node)) setOpen(false)
      }
      document.addEventListener('mousedown', handler)
      return () => document.removeEventListener('mousedown', handler)
    }, [open])

    // Close on Escape
    useEffect(() => {
      if (!open) return
      const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
      document.addEventListener('keydown', handler)
      return () => document.removeEventListener('keydown', handler)
    }, [open])

    const handleSelect = (value: string) => {
      if (disabled) return
      setCurrent(value)
      setOpen(false)

      // Fire native change on hidden select so react-hook-form registers() picks it up
      const el = hiddenRef.current
      if (el) {
        const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set
        setter?.call(el, value)
        el.dispatchEvent(new Event('change', { bubbles: true }))
      }

      // Also call direct onChange prop (used in controlled patterns)
      onChange?.(value)
    }

    const selectedOption = options.find((o) => String(o.value) === current)
    const hasDescriptions = options.some((o) => o.description)

    return (
      <div ref={containerRef} className={clsx('relative', className)}>
        {/* ── Hidden select (react-hook-form compatibility) ─────────────── */}
        <select
          ref={mergeRefs(ref, hiddenRef)}
          className="sr-only"
          aria-hidden
          tabIndex={-1}
          value={current}
          onChange={() => {}} // controlled by our handler
          {...rest}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>

        {/* ── Trigger button ─────────────────────────────────────────────── */}
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen((v) => !v)}
          aria-haspopup="listbox"
          aria-expanded={open}
          className={clsx(
            'relative w-full flex items-center gap-2 text-left',
            'rounded-xl border bg-surface-container-lowest text-sm transition-all duration-150',
            'focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary',
            'disabled:cursor-not-allowed disabled:opacity-50',
            open
              ? 'border-primary ring-2 ring-primary/20 shadow-[0_0_0_3px_rgba(0,74,198,0.06)]'
              : error
              ? 'border-red-400'
              : 'border-outline-variant/30 hover:border-outline-variant/60',
            triggerClass ?? 'h-10 px-3.5 pr-9',
          )}
        >
          {/* Selected option content */}
          <span className="flex items-center gap-2 flex-1 min-w-0 overflow-hidden">
            {selectedOption?.icon && (
              <span className="flex-shrink-0 text-on-surface-variant">{selectedOption.icon}</span>
            )}
            {selectedOption?.badge ? (
              selectedOption.badge
            ) : (
              <span className="truncate text-on-surface">
                {selectedOption?.label ?? placeholder ?? 'Seleccionar…'}
              </span>
            )}
          </span>

          {/* Chevron */}
          <ChevronDown
            className={clsx(
              'absolute right-3 h-4 w-4 text-on-surface-variant/60 flex-shrink-0 transition-transform duration-200',
              open && 'rotate-180',
            )}
          />
        </button>

        {/* ── Dropdown panel ─────────────────────────────────────────────── */}
        <div
          className={clsx(
            'absolute z-50 left-0 mt-1.5 overflow-hidden',
            hasDescriptions ? 'min-w-[260px]' : 'right-0',
            'bg-surface-container-lowest rounded-2xl border border-outline-variant/15',
            'shadow-[0_8px_30px_rgba(0,0,0,0.12)]',
            'transition-all duration-150 origin-top',
            open
              ? 'opacity-100 scale-100 translate-y-0 pointer-events-auto'
              : 'opacity-0 scale-95 -translate-y-1 pointer-events-none',
          )}
          role="listbox"
        >
          <div className={clsx('py-1', hasDescriptions ? 'divide-y divide-outline-variant/8' : '')}>
            {options.map((option) => {
              const isSelected = String(option.value) === current
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  disabled={option.disabled}
                  onClick={() => handleSelect(String(option.value))}
                  className={clsx(
                    'w-full flex items-start gap-3 text-left transition-colors duration-100',
                    'disabled:opacity-40 disabled:cursor-not-allowed',
                    hasDescriptions ? 'px-4 py-3' : 'px-3.5 py-2.5',
                    isSelected
                      ? 'bg-primary/5 text-primary'
                      : 'text-on-surface hover:bg-surface-container',
                  )}
                >
                  {/* Icon */}
                  {option.icon && (
                    <span className={clsx('mt-0.5 flex-shrink-0', isSelected ? 'text-primary' : 'text-on-surface-variant')}>
                      {option.icon}
                    </span>
                  )}

                  {/* Label + description */}
                  <span className="flex-1 min-w-0">
                    <span
                      className={clsx(
                        'block text-sm',
                        hasDescriptions ? 'font-semibold' : 'font-medium',
                        isSelected ? 'text-primary' : 'text-on-surface',
                      )}
                    >
                      {option.label}
                    </span>
                    {option.description && (
                      <span className="block text-[11.5px] text-on-surface-variant mt-0.5 leading-relaxed">
                        {option.description}
                      </span>
                    )}
                  </span>

                  {/* Checkmark */}
                  {isSelected && (
                    <Check className="h-4 w-4 text-primary flex-shrink-0 mt-0.5" />
                  )}
                </button>
              )
            })}
          </div>
        </div>

        {/* Error */}
        {error && <p className="mt-1 text-[12px] text-error px-1">{error}</p>}
      </div>
    )
  },
)

Select.displayName = 'Select'
