import { Zap } from 'lucide-react'

interface Props {
  message?: string
  className?: string
}

export default function PlanUpgradeBanner({ message, className = '' }: Props) {
  return (
    <div className={`rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 ${className}`}>
      <div className="flex items-start gap-3">
        <Zap className="h-5 w-5 text-amber-500 mt-0.5 shrink-0" />
        <div>
          <p className="text-[13px] font-semibold text-amber-900 mb-0.5">
            Actualiza tu plan para continuar
          </p>
          <p className="text-[12px] text-amber-800 leading-relaxed">
            {message ?? 'Esta función no está disponible en tu plan actual.'}
            {' '}
            Contacta con soporte o visita la página de planes para activar Starter o superior.
          </p>
        </div>
      </div>
    </div>
  )
}
