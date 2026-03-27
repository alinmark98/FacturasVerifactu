import { forwardRef } from 'react'
import { clsx } from 'clsx'

export interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'prefix'> {
  label?: string
  hint?: string
  error?: string
  prefix?: React.ReactNode
  suffix?: React.ReactNode
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, hint, error, prefix, suffix, id, ...props }, ref) => {
    const inputId = id ?? label?.toLowerCase().replace(/\s+/g, '-')

    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label
            htmlFor={inputId}
            className="text-sm font-medium text-gray-700"
          >
            {label}
            {props.required && <span className="ml-1 text-red-500">*</span>}
          </label>
        )}

        <div className="relative flex items-center">
          {prefix && (
            <div className="absolute left-3 flex items-center pointer-events-none text-gray-400 text-sm">
              {prefix}
            </div>
          )}

          <input
            ref={ref}
            id={inputId}
            className={clsx(
              'w-full rounded-lg border bg-white text-sm text-gray-900',
              'placeholder:text-gray-400',
              'transition-all duration-150',
              'focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400',
              error
                ? 'border-red-300 focus:ring-red-500/20 focus:border-red-400'
                : 'border-gray-200 hover:border-gray-300',
              prefix ? 'pl-9' : 'pl-3.5',
              suffix ? 'pr-9' : 'pr-3.5',
              'py-2.5 h-10',
              'disabled:bg-gray-50 disabled:text-gray-500 disabled:cursor-not-allowed',
              className
            )}
            {...props}
          />

          {suffix && (
            <div className="absolute right-3 flex items-center pointer-events-none text-gray-400 text-sm">
              {suffix}
            </div>
          )}
        </div>

        {error ? (
          <p className="text-xs text-red-600">{error}</p>
        ) : hint ? (
          <p className="text-xs text-gray-500">{hint}</p>
        ) : null}
      </div>
    )
  }
)

Input.displayName = 'Input'
