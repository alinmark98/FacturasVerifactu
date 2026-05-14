import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { UserPlus, MoreVertical, Mail, ShieldCheck, ShieldOff, UserX, UserCheck, RefreshCw, Briefcase, BookOpen, Eye } from 'lucide-react'
import { teamApi, ROLE_LABELS, type TeamMember, type InvitableRole } from '../../api/team'
import { useAuthStore } from '../../store/authStore'
import { Select, type SelectOption } from '../../components/ui/Select'

// ── Role badge ────────────────────────────────────────────────────────────────

const ROLE_COLORS: Record<string, string> = {
  Owner:      'bg-blue-100 text-blue-700',
  Manager:    'bg-emerald-100 text-emerald-700',
  Accountant: 'bg-violet-100 text-violet-700',
  Viewer:     'bg-gray-100 text-gray-600',
}

function RoleBadge({ role }: { role: string }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${ROLE_COLORS[role] ?? 'bg-gray-100 text-gray-600'}`}>
      {ROLE_LABELS[role] ?? role}
    </span>
  )
}

// ── Invite form ───────────────────────────────────────────────────────────────

const ROLE_OPTIONS: SelectOption[] = [
  {
    value:       'Manager',
    label:       'Gestor',
    description: 'Crea, emite y cancela facturas y presupuestos.',
    icon:        <Briefcase className="h-4 w-4 text-emerald-600" />,
  },
  {
    value:       'Accountant',
    label:       'Contable',
    description: 'Solo lectura y exportación (XML, QR, libro mayor).',
    icon:        <BookOpen className="h-4 w-4 text-violet-600" />,
  },
  {
    value:       'Viewer',
    label:       'Visor',
    description: 'Solo lectura, sin exportación.',
    icon:        <Eye className="h-4 w-4 text-gray-500" />,
  },
]

const inviteSchema = z.object({
  email: z.string().email('Email no válido'),
  role:  z.enum(['Manager', 'Accountant', 'Viewer'] as const),
})
type InviteValues = z.infer<typeof inviteSchema>

function InviteForm({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient()
  const [apiError, setApiError] = useState<string | null>(null)

  const { register, control, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<InviteValues>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { role: 'Accountant' },
  })

  const mutation = useMutation({
    mutationFn: ({ email, role }: InviteValues) => teamApi.invite(email, role as InvitableRole),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['team'] })
      reset()
      onDone()
    },
    onError: (err: any) => {
      setApiError(err?.response?.data?.detail ?? 'No se pudo enviar la invitación.')
    },
  })

  return (
    <form onSubmit={handleSubmit((v) => mutation.mutate(v))} className="bg-surface-container rounded-2xl p-5 border border-outline-variant/10 space-y-4">
      <p className="text-[11px] font-bold uppercase tracking-widest text-on-surface-variant">
        Invitar colaborador
      </p>

      <div className="grid grid-cols-[1fr_auto] gap-3 items-start">
        <div className="space-y-1">
          <input
            type="email"
            placeholder="gestor@ejemplo.com"
            autoFocus
            className="w-full px-4 py-2.5 bg-surface-container-lowest border border-outline-variant/30 rounded-xl text-sm text-on-surface placeholder:text-outline/50 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all"
            {...register('email')}
          />
          {errors.email && <p className="text-[11px] text-error px-1">{errors.email.message}</p>}
        </div>

        <Controller
          control={control}
          name="role"
          render={({ field }) => (
            <Select
              options={ROLE_OPTIONS}
              value={field.value}
              onChange={(v) => field.onChange(v)}
              triggerClass="h-[42px] px-3.5 pr-9 min-w-[140px]"
            />
          )}
        />
      </div>

      {apiError && (
        <p className="text-[12px] text-error bg-error-container px-3 py-2 rounded-xl">{apiError}</p>
      )}

      <div className="flex items-center gap-2 justify-end">
        <button type="button" onClick={onDone} className="px-4 py-2 text-sm text-on-surface-variant hover:text-on-surface transition-colors rounded-xl">
          Cancelar
        </button>
        <button
          type="submit"
          disabled={isSubmitting || mutation.isPending}
          className="flex items-center gap-2 px-5 py-2 bg-primary text-white text-sm font-semibold rounded-full hover:brightness-110 transition-all disabled:opacity-60"
        >
          <Mail className="h-3.5 w-3.5" />
          {mutation.isPending ? 'Enviando...' : 'Enviar invitación'}
        </button>
      </div>
    </form>
  )
}

// ── Member row actions ────────────────────────────────────────────────────────

function MemberActions({
  member,
  currentUserId,
  isOwner,
}: {
  member:        TeamMember
  currentUserId: string
  isOwner:       boolean
}) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)

  const isSelf = member.id === currentUserId

  const deactivate = useMutation({
    mutationFn: () => teamApi.deactivate(member.id),
    onSuccess:  () => { queryClient.invalidateQueries({ queryKey: ['team'] }); setOpen(false) },
  })
  const activate = useMutation({
    mutationFn: () => teamApi.activate(member.id),
    onSuccess:  () => { queryClient.invalidateQueries({ queryKey: ['team'] }); setOpen(false) },
  })

  if (!isOwner || isSelf) return null

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="p-1.5 rounded-lg text-on-surface-variant hover:bg-surface-container transition-colors"
        title="Acciones"
      >
        <MoreVertical className="h-4 w-4" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-8 z-20 w-48 bg-surface-container-lowest rounded-xl border border-outline-variant/10 shadow-lg overflow-hidden py-1">
            {member.isActive ? (
              <button
                onClick={() => deactivate.mutate()}
                disabled={deactivate.isPending}
                className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-on-surface hover:bg-surface-container transition-colors disabled:opacity-50"
              >
                <UserX className="h-4 w-4 text-red-500" />
                Desactivar acceso
              </button>
            ) : (
              <button
                onClick={() => activate.mutate()}
                disabled={activate.isPending}
                className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-on-surface hover:bg-surface-container transition-colors disabled:opacity-50"
              >
                <UserCheck className="h-4 w-4 text-emerald-600" />
                Reactivar acceso
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export default function TeamTab() {
  const user          = useAuthStore((s) => s.user)
  const currentUserId = user?.id ?? ''
  const isOwner       = user?.roles?.includes('Owner') ?? false

  const [showInvite, setShowInvite] = useState(false)

  const { data: members = [], isLoading, isError, refetch } = useQuery<TeamMember[]>({
    queryKey:  ['team'],
    queryFn:   teamApi.list,
    staleTime: 30_000,
  })

  return (
    <div className="space-y-4">
      {/* Header card */}
      <div className="bg-surface-container-lowest rounded-2xl p-6 border border-outline-variant/10">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-3">
            <div className="w-1 h-6 bg-primary rounded-full" />
            <p className="text-[11px] font-bold uppercase tracking-widest text-on-surface-variant">
              Miembros del equipo
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => refetch()}
              className="p-2 text-on-surface-variant hover:text-primary hover:bg-surface-container rounded-lg transition-colors"
              title="Actualizar"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            {isOwner && !showInvite && (
              <button
                onClick={() => setShowInvite(true)}
                className="flex items-center gap-2 px-4 py-2 bg-primary text-white text-sm font-semibold rounded-full hover:brightness-110 transition-all"
              >
                <UserPlus className="h-4 w-4" />
                Invitar
              </button>
            )}
          </div>
        </div>

        {/* Invite form */}
        {showInvite && <div className="mb-4"><InviteForm onDone={() => setShowInvite(false)} /></div>}

        {/* Member list */}
        {isLoading && (
          <div className="py-8 text-center text-sm text-on-surface-variant">Cargando equipo...</div>
        )}

        {isError && (
          <div className="py-8 text-center text-sm text-error">
            Error al cargar el equipo.{' '}
            <button onClick={() => refetch()} className="underline font-medium">Reintentar</button>
          </div>
        )}

        {!isLoading && !isError && members.length === 0 && (
          <div className="py-8 text-center text-sm text-on-surface-variant">
            Solo tú en el equipo. Invita a un colaborador para empezar.
          </div>
        )}

        {!isLoading && !isError && members.length > 0 && (
          <div className="divide-y divide-outline-variant/10">
            {members.map((m) => (
              <div key={m.id} className="flex items-center gap-3 py-3.5 first:pt-0 last:pb-0">
                {/* Avatar */}
                <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                  <span className="text-[13px] font-semibold text-primary">
                    {m.email[0].toUpperCase()}
                  </span>
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-on-surface truncate">{m.email}</p>
                  <div className="flex items-center gap-2 mt-0.5">
                    <RoleBadge role={m.role} />
                    {m.invitePending && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-amber-600 font-medium">
                        <Mail className="h-3 w-3" /> Invitación pendiente
                      </span>
                    )}
                    {!m.isActive && !m.invitePending && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-gray-400 font-medium">
                        <ShieldOff className="h-3 w-3" /> Desactivado
                      </span>
                    )}
                    {m.isActive && !m.invitePending && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 font-medium">
                        <ShieldCheck className="h-3 w-3" /> Activo
                      </span>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <MemberActions
                  member={m}
                  currentUserId={currentUserId}
                  isOwner={isOwner}
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Info box for non-owners */}
      {!isOwner && (
        <div className="rounded-xl bg-surface-container border border-outline-variant/10 p-4">
          <p className="text-[12.5px] text-on-surface-variant leading-relaxed">
            Solo los propietarios pueden invitar o gestionar miembros del equipo.
            Contacta con el propietario de tu cuenta para cambios.
          </p>
        </div>
      )}
    </div>
  )
}
