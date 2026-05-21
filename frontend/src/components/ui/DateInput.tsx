import { forwardRef } from 'react'
import { clsx } from 'clsx'

interface DateInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string
  error?: string
  required?: boolean
}

export const DateInput = forwardRef<HTMLInputElement, DateInputProps>(
  ({ label, error, required, className, ...props }, ref) => {
    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label className="text-[13px] font-medium text-on-surface-variant">
            {label}
            {required && <span className="text-error ml-0.5">*</span>}
          </label>
        )}
        <input
          ref={ref}
          type="date"
          className={clsx(
            'h-12 w-full px-3 rounded-xl border bg-surface-container-lowest text-[13.5px] text-on-surface',
            'focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all',
            // Normalize date input appearance across browsers
            '[color-scheme:light]',
            error
              ? 'border-error/60 bg-error-container/10'
              : 'border-outline-variant/20 hover:border-outline-variant/40',
            className,
          )}
          {...props}
        />
        {error && (
          <p className="text-[12px] text-error">{error}</p>
        )}
      </div>
    )
  }
)

DateInput.displayName = 'DateInput'
