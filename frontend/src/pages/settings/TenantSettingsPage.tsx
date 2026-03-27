import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { CheckCircle2, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { useAuthStore } from '../../store/authStore'

const schema = z.object({
  legalName: z.string().min(1, 'Obligatorio'),
  nif: z.string().min(9).max(9),
  email: z.string().email('Email no válido'),
  address: z.string().optional(),
  city: z.string().optional(),
  postalCode: z.string().optional(),
  invoiceSeries: z.string().min(1),
  invoiceNextNumber: z.coerce.number().int().positive(),
})

type FormValues = z.infer<typeof schema>

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="card overflow-hidden">
      <div className="px-6 py-4 border-b border-gray-50">
        <h2 className="text-[13px] font-semibold text-gray-900">{title}</h2>
      </div>
      <div className="p-6 space-y-4">{children}</div>
    </div>
  )
}

export default function TenantSettingsPage() {
  const user = useAuthStore((s) => s.user)
  const [saved, setSaved] = useState(false)

  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      legalName: user?.tenantName ?? '',
      nif: '',
      email: user?.email ?? '',
      invoiceSeries: 'F',
      invoiceNextNumber: 1,
    },
  })

  const onSubmit = async () => {
    await new Promise((r) => setTimeout(r, 400))
    setSaved(true)
    setTimeout(() => setSaved(false), 3000)
  }

  return (
    <div className="max-w-xl">
      <div className="mb-8">
        <h1 className="text-[28px] font-semibold tracking-tight text-gray-900">Ajustes</h1>
        <p className="text-[15px] text-gray-400 mt-1">Datos de tu empresa y preferencias</p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <Section title="Tu empresa">
          <div className="grid grid-cols-2 gap-4">
            <Input label="Razón social" required error={errors.legalName?.message} {...register('legalName')} />
            <Input label="NIF / CIF" required placeholder="B12345678" error={errors.nif?.message} {...register('nif')} />
          </div>
          <Input label="Email de contacto" type="email" required error={errors.email?.message} {...register('email')} />
          <Input label="Dirección fiscal" placeholder="Calle Mayor, 1" {...register('address')} />
          <div className="grid grid-cols-3 gap-4">
            <Input label="CP" placeholder="28001" {...register('postalCode')} />
            <Input label="Ciudad" placeholder="Madrid" {...register('city')} />
          </div>
        </Section>

        <Section title="Numeración">
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="Serie"
              required
              placeholder="F"
              hint="Ejemplo: F → F2025-001"
              error={errors.invoiceSeries?.message}
              {...register('invoiceSeries')}
            />
            <Input
              label="Próximo número"
              type="number"
              min="1"
              required
              error={errors.invoiceNextNumber?.message}
              {...register('invoiceNextNumber')}
            />
          </div>
        </Section>

        {/* VeriFactu badge */}
        <div className="flex items-start gap-3.5 p-4 rounded-2xl bg-blue-50 border border-blue-100/80">
          <ShieldCheck className="h-5 w-5 text-blue-600 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-[13px] font-semibold text-blue-900 mb-0.5">VeriFactu activo</p>
            <p className="text-[12.5px] text-blue-700 leading-relaxed">
              Tus facturas cumplen el Real Decreto 1007/2023. Cada una queda registrada en un libro inmutable con hash SHA-256 encadenado.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2 pb-4">
          {saved && (
            <div className="flex items-center gap-1.5 text-[13px] text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              Guardado
            </div>
          )}
          <Button type="submit" loading={isSubmitting}>Guardar cambios</Button>
        </div>
      </form>
    </div>
  )
}
