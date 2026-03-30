import { useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { AlertTriangle, Trash2, X } from 'lucide-react'

type Variant = 'danger' | 'warning' | 'default'

interface ConfirmDialogProps {
  open: boolean
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  variant?: Variant
  loading?: boolean
  onConfirm: () => void
  onCancel: () => void
}

const variantConfig: Record<Variant, {
  icon: React.ReactNode
  iconBg: string
  confirmBg: string
  confirmHover: string
}> = {
  danger: {
    icon: <Trash2 className="h-5 w-5 text-red-600" />,
    iconBg: 'bg-red-50',
    confirmBg: 'bg-red-600 text-white',
    confirmHover: 'hover:bg-red-700',
  },
  warning: {
    icon: <AlertTriangle className="h-5 w-5 text-amber-600" />,
    iconBg: 'bg-amber-50',
    confirmBg: 'bg-amber-600 text-white',
    confirmHover: 'hover:bg-amber-700',
  },
  default: {
    icon: null,
    iconBg: '',
    confirmBg: 'bg-blue-600 text-white',
    confirmHover: 'hover:bg-blue-700',
  },
}

export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirmar',
  cancelLabel  = 'Cancelar',
  variant      = 'default',
  loading      = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const cfg = variantConfig[variant]

  // Close on Escape
  useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel() }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [open, onCancel])

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px]"
            onClick={onCancel}
          />

          {/* Dialog */}
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="relative bg-white rounded-2xl shadow-2xl border border-gray-100 w-full max-w-sm pointer-events-auto"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="confirm-dialog-title"
              aria-describedby="confirm-dialog-message"
            >
              {/* Close button */}
              <button
                onClick={onCancel}
                className="absolute top-3.5 right-3.5 h-7 w-7 flex items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>

              <div className="px-6 pt-6 pb-5">
                {/* Icon + Title */}
                <div className="flex items-start gap-4 mb-3">
                  {cfg.icon && (
                    <div className={`h-10 w-10 rounded-xl flex items-center justify-center flex-shrink-0 ${cfg.iconBg}`}>
                      {cfg.icon}
                    </div>
                  )}
                  <div className="flex-1 min-w-0 pt-0.5">
                    <h2
                      id="confirm-dialog-title"
                      className="text-[15px] font-semibold text-gray-900 leading-snug"
                    >
                      {title}
                    </h2>
                    <p
                      id="confirm-dialog-message"
                      className="text-[13.5px] text-gray-500 mt-1.5 leading-relaxed"
                    >
                      {message}
                    </p>
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="flex justify-end gap-2.5 px-6 pb-5">
                <button
                  onClick={onCancel}
                  disabled={loading}
                  className="h-9 px-4 rounded-xl border border-gray-200 text-[13px] font-medium text-gray-700 hover:bg-gray-50 transition-colors disabled:opacity-60"
                >
                  {cancelLabel}
                </button>
                <button
                  onClick={onConfirm}
                  disabled={loading}
                  className={`h-9 px-4 rounded-xl text-[13px] font-semibold transition-colors disabled:opacity-60 flex items-center gap-2 ${cfg.confirmBg} ${cfg.confirmHover}`}
                >
                  {loading && (
                    <svg className="h-3.5 w-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                    </svg>
                  )}
                  {confirmLabel}
                </button>
              </div>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  )
}
